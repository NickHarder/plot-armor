/**
 * The open shadow roots of a page's web components (docs/ARCHITECTURE.md, "Web components"). A
 * component's own text is not in the page's tree: the walk hands each custom element it passes
 * here, and a root found gets the blur's stylesheet, which does not reach into it from the page,
 * and is reported once, to be watched and walked. An element the page has not defined yet has no
 * root: it is looked at again a few times while the page loads. A closed root stays unread.
 */

/** The rules of content.css a shadow root needs; tests/unit/shadow-roots.test.ts holds them equal. */
export const shadowRootStyle = `.sg-pending {
  opacity: 0 !important;
  transition: none !important;
}

.sg-blur:not(#sg):not(#sg) {
  filter: blur(0.6em) !important;
  transition: none !important;
  cursor: pointer !important;
  user-select: none !important;
}

.sg-blur * {
  pointer-events: none !important;
}
`;

/** The waits before undefined elements are looked at again, in milliseconds: about ten seconds. */
const recheckWaits = [50, 100, 200, 400, 800, 1600, 3200, 3200];

/** Finds and remembers the open shadow roots of a page. */
export interface ShadowRootFinder {
  /** Looks at a custom element the walk passed. */
  notice(element: Element): void;
  /** The roots found that are still in the page. */
  openRoots(): ShadowRoot[];
  /** Forgets every root, so each is reported again when it is next noticed. */
  forgetAll(): void;
}

/** Creates a finder that reports each open root once. */
export function createShadowRootFinder(onRoot: (root: ShadowRoot) => void): ShadowRootFinder {
  // Held weakly: a site that replaces its components for hours must not keep the old ones alive.
  let foundRoots: WeakRef<ShadowRoot>[] = [];
  let knownRoots = new WeakSet<ShadowRoot>();
  const undefinedElements = new Set<Element>();
  let styleSheet: CSSStyleSheet | undefined; // shared by every root, made for the first
  let recheckTimer: ReturnType<typeof setTimeout> | undefined;
  let recheckCount = 0;

  /** Gives a root the blur's stylesheet, once; as an element where a shared sheet is refused. */
  function addStyle(root: ShadowRoot): void {
    try {
      if (styleSheet === undefined) {
        styleSheet = new CSSStyleSheet();
        styleSheet.replaceSync(shadowRootStyle);
      }
      if (!root.adoptedStyleSheets.includes(styleSheet)) root.adoptedStyleSheets.push(styleSheet);
    } catch {
      const styleElement = document.createElement("style");
      styleElement.textContent = shadowRootStyle;
      root.append(styleElement);
    }
  }

  /** Looks at the waiting elements again, and waits longer for those still undefined. */
  function recheck(): void {
    recheckTimer = undefined;
    const waitingElements = [...undefinedElements];
    undefinedElements.clear();
    for (const element of waitingElements) if (element.isConnected) finder.notice(element);
  }

  const finder: ShadowRootFinder = {
    notice(element: Element): void {
      const root = element.shadowRoot;
      if (root !== null) {
        if (knownRoots.has(root)) return;
        knownRoots.add(root);
        foundRoots.push(new WeakRef(root));
        addStyle(root);
        onRoot(root);
        return;
      }
      if (element.matches(":defined")) return; // a component without a root, or with a closed one
      undefinedElements.add(element);
      const wait = recheckWaits[recheckCount];
      if (recheckTimer !== undefined || wait === undefined) return;
      recheckCount += 1;
      recheckTimer = setTimeout(recheck, wait);
    },
    openRoots(): ShadowRoot[] {
      foundRoots = foundRoots.filter((reference) => reference.deref()?.isConnected === true);
      return foundRoots.flatMap((reference) => reference.deref() ?? []);
    },
    forgetAll(): void {
      foundRoots = [];
      knownRoots = new WeakSet();
      undefinedElements.clear();
      clearTimeout(recheckTimer);
      recheckTimer = undefined;
      recheckCount = 0;
    },
  };
  return finder;
}
