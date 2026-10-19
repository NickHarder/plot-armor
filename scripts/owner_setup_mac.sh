#!/usr/bin/env bash
# Plot Armor: the one-time owner setup, run on your Mac.
#
# Clones the three repositories into ~/plot-armor-work, then:
#   1. makes the daily signing key: the private half goes straight into the secret
#      PLOT_ARMOR_SIGNING_KEY (never shown on screen), the public half is committed on a branch
#      and opened as a pull request;
#   2. makes the site's deploy key: the public half becomes a write deploy key of
#      plot-armor-site, the private half the secret PLOT_ARMOR_SITE_DEPLOY_KEY; both files are
#      then deleted;
#   3. turns on GitHub Pages for plot-armor-site (main, /);
#   4. asks you to paste a read-only token for plot-armor and stores it in plot-armor-packs as
#      PLOT_ARMOR_READ_TOKEN (the only step that needs the browser);
#   5. protects plot-armor-packs' main (a pull request with one approval and the "check" job);
#   6. starts the packs check and the Trending workflow once.
#
# Needs: git, Node.js 22 or later, and the GitHub CLI signed in (`gh auth login`). It installs
# nothing; if a tool is missing it stops and says which.
#
#     bash scripts/owner_setup_mac.sh   (or a copy anywhere; it clones what it needs)
#
# Safe to run again: each step checks what is already there.
set -euo pipefail

OWNER="NickHarder"
WORK_DIRECTORY="$HOME/plot-armor-work"

say() { printf '\n\033[1m==> %s\033[0m\n' "$1"; }
fail() { printf '\n\033[31mStopped: %s\033[0m\n' "$1" >&2; exit 1; }

say "Checking the tools"
command -v git >/dev/null || fail "git is missing (xcode-select --install)."
command -v node >/dev/null || fail "Node.js is missing (brew install node)."
node_major_version="$(node -p 'process.versions.node.split(".")[0]')"
[ "$node_major_version" -ge 22 ] || fail "Node.js 22 or later is needed; this is $(node --version)."
command -v gh >/dev/null || fail "The GitHub CLI is missing (brew install gh, then gh auth login)."
gh auth status >/dev/null 2>&1 || fail "The GitHub CLI is not signed in (gh auth login)."

say "Cloning the repositories into $WORK_DIRECTORY"
mkdir -p "$WORK_DIRECTORY"
cd "$WORK_DIRECTORY"
for repository in plot-armor plot-armor-site plot-armor-packs; do
  if [ -d "$repository/.git" ]; then
    echo "$repository: already here, pulling"
    git -C "$repository" pull --quiet --ff-only
  else
    gh repo clone "$OWNER/$repository" "$repository" -- --quiet
  fi
done

say "1. The daily signing key"
cd "$WORK_DIRECTORY/plot-armor"
if grep -q '"kty"' src/worker/keys/daily-signing-public-key.json 2>/dev/null; then
  echo "A production public key is already committed; skipping (delete it first to make a new pair)."
elif git ls-remote --exit-code --heads origin feat/daily-signing-key >/dev/null 2>&1; then
  echo "The signing key was made on an earlier run; its pull request waits to merge. Skipping."
else
  # The script prints the private key as JSON on its last line; it goes straight into the secret.
  signing_private_key="$(node scripts/make_signing_key.ts | tail -n 1)"
  case "$signing_private_key" in
    "{"*'"d":'*) ;;
    *) fail "make_signing_key.ts did not print a private key." ;;
  esac
  printf '%s' "$signing_private_key" | gh secret set PLOT_ARMOR_SIGNING_KEY --repo "$OWNER/plot-armor"
  unset signing_private_key
  echo "Secret PLOT_ARMOR_SIGNING_KEY set."
  git switch --quiet -c feat/daily-signing-key
  git add src/worker/keys/daily-signing-public-key.json
  git commit --quiet -m "feat: the daily signing key's public half"
  git push --quiet -u origin feat/daily-signing-key
  gh pr create --repo "$OWNER/plot-armor" --base main --head feat/daily-signing-key \
    --title "feat: the daily signing key's public half" \
    --body "The public half of the production signing key, made by scripts/make_signing_key.ts; its private half is the Actions secret PLOT_ARMOR_SIGNING_KEY."
  git switch --quiet main
fi

say "2. The site's deploy key"
if gh repo deploy-key list --repo "$OWNER/plot-armor-site" | grep -q plot-armor-trending; then
  echo "plot-armor-site already has the plot-armor-trending deploy key; skipping."
else
  key_directory="$(mktemp -d)"
  chmod 700 "$key_directory"
  ssh-keygen -q -t ed25519 -N "" -C plot-armor-trending -f "$key_directory/plot-armor-site-key"
  gh repo deploy-key add "$key_directory/plot-armor-site-key.pub" --repo "$OWNER/plot-armor-site" \
    --allow-write --title plot-armor-trending
  gh secret set PLOT_ARMOR_SITE_DEPLOY_KEY --repo "$OWNER/plot-armor" < "$key_directory/plot-armor-site-key"
  rm -rf "$key_directory"
  echo "Deploy key added and secret PLOT_ARMOR_SITE_DEPLOY_KEY set; the key files are deleted."
fi

say "3. GitHub Pages for plot-armor-site"
if gh api "repos/$OWNER/plot-armor-site/pages" >/dev/null 2>&1; then
  echo "Pages is already on."
else
  gh api -X POST "repos/$OWNER/plot-armor-site/pages" \
    -f "source[branch]=main" -f "source[path]=/" >/dev/null
  echo "Pages turned on: https://nickharder.github.io/plot-armor-site/"
fi

say "4. The read-only token for the packs check"
if gh secret list --repo "$OWNER/plot-armor-packs" | grep -q PLOT_ARMOR_READ_TOKEN; then
  echo "plot-armor-packs already has PLOT_ARMOR_READ_TOKEN; skipping."
else
  cat <<'STEPS'
In the browser page that opens:
  - Token name: plot-armor-packs-check;  Expiration: 1 year (set a reminder to renew it)
  - Repository access: Only select repositories -> NickHarder/plot-armor
  - Permissions -> Repository permissions -> Contents: Read-only (nothing else)
  - Generate token, copy it, and paste it here (it is not shown as you paste).
STEPS
  open "https://github.com/settings/personal-access-tokens/new" 2>/dev/null || true
  read -r -s -p "Token: " read_token
  echo
  [ -n "$read_token" ] || fail "No token pasted."
  printf '%s' "$read_token" | gh secret set PLOT_ARMOR_READ_TOKEN --repo "$OWNER/plot-armor-packs"
  unset read_token
  echo "Secret PLOT_ARMOR_READ_TOKEN set in plot-armor-packs."
fi

say "5. Protecting plot-armor-packs' main"
gh api -X PUT "repos/$OWNER/plot-armor-packs/branches/main/protection" --input - >/dev/null <<'JSON'
{
  "required_status_checks": { "strict": false, "contexts": ["check"] },
  "enforce_admins": false,
  "required_pull_request_reviews": { "required_approving_review_count": 1 },
  "restrictions": null
}
JSON
echo "main now needs a pull request with one approval and a passing check."

say "6. First runs"
gh workflow run check.yml --repo "$OWNER/plot-armor-packs" && echo "Check packs started."
gh workflow run trending.yml --repo "$OWNER/plot-armor" && echo "Trending started."

say "Done"
cat <<'NEXT'
Watch the runs:   gh run list --repo NickHarder/plot-armor --workflow trending.yml
When Trending is green, the daily file is at
  https://nickharder.github.io/plot-armor-site/daily.json
Tell Claude it ran; it will check the published file and merge the signing-key pull request.
NEXT
