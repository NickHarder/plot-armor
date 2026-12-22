/**
 * The hover card (docs/ARCHITECTURE.md, data flow step 14): over a blurred block it names the term
 * and pack that blurred it, with "Show" and "Not a spoiler". It is one host element with a closed
 * shadow root, which exists only while hovered, so the page's scripts cannot read the reason
 * (SEC-01). Text is written with textContent only.
 */
import { blurClassName } from "./blur.ts";

/** What the card needs from the content script. */
export interface HoverCardActions {
  /** Why a blurred container is blurred, or undefined when it is not known. */
  readonly reasonFor: (container: Element) => string | undefined;
  readonly onShow: (container: Element) => void;
  readonly onNotASpoiler: (container: Element) => void;
  /** The class that marks a blurred element; Plot Armor's own unless the image add-on names its. */
  readonly blurredClassName?: string;
  /** A third button the image add-on offers ("Ask AI"), whose answer replaces the reason line. */
  readonly extraAction?: HoverCardExtraAction;
}

/** The installed card. */
export interface HoverCard {
  /** Removes the card, if one is shown. */
  hide(): void;
}

/** A third button on the card, offered only where it can act. */
export interface HoverCardExtraAction {
  readonly label: string;
  /** The line shown while the action runs. */
  readonly pendingLine: string;
  readonly isOffered: (container: Element) => boolean;
  /** Runs the action and returns the line that takes the reason's place. */
  readonly run: (container: Element) => Promise<string>;
}

/** The host's tag: a custom element name with no attribute and no light-DOM text of its own. */
export const hoverCardTag = "sg-hover-card";
const cardWidthPixels = 260;
const cardHeightPixels = 64;

const cardStyle = `
  :host { all: initial; }
  .card { box-sizing: border-box; width: ${cardWidthPixels}px; height: ${cardHeightPixels}px;
    font: 13px/1.3 system-ui, -apple-system, "Segoe UI", sans-serif; background: #1d2a44;
    color: #f5f1e8; border: 1px solid #1d2a44; border-radius: 8px;
    box-shadow: 0 6px 18px rgba(16, 24, 40, 0.28); overflow: hidden; }
  .reason, .buttons { box-sizing: border-box; }
  .reason { height: 28px; padding: 6px 10px; white-space: nowrap; overflow: hidden;
    text-overflow: ellipsis; font-weight: 600; }
  .buttons { display: flex; height: 34px; border-top: 1px solid rgba(245, 241, 232, 0.16); }
  button { flex: 1; font: inherit; font-weight: 600; border: 0; background: transparent;
    color: #f5f1e8; cursor: pointer; }
  button:first-child { color: #e6a54a; }
  button:hover { background: rgba(245, 241, 232, 0.08); }
  button:focus-visible { outline: 2px solid #e6a54a; outline-offset: -2px; }
  button + button { border-left: 1px solid rgba(245, 241, 232, 0.16); }
`;

/** Installs the card's listeners on the window; it appears over a blurred block on hover. */
export function installHoverCard(actions: HoverCardActions): HoverCard {
  const cardState: { host: HTMLElement | undefined; container: Element | undefined } = {
    host: undefined,
    container: undefined,
  };

  /** Removes the card, if one is shown. */
  const hideCard = (): void => {
    cardState.host?.remove();
    cardState.host = undefined;
    cardState.container = undefined;
  };

  /** Shows the card over a blurred container. */
  const showCard = (container: Element, reason: string): void => {
    hideCard();
    const containerBox = container.getBoundingClientRect();
    // Over the block's corner, but always inside the window: a long block's corner can be above it,
    // and a narrow block at the right edge would push the card out.
    const cardLeft = Math.min(
      Math.max(containerBox.left, 0),
      Math.max(document.documentElement.clientWidth - cardWidthPixels, 0),
    );
    const cardTop = Math.min(
      Math.max(containerBox.top, 0),
      Math.max(window.innerHeight - cardHeightPixels, 0),
    );
    const host = document.createElement(hoverCardTag);
    host.style.cssText = `position: fixed; z-index: 2147483647; left: ${cardLeft}px; top: ${cardTop}px; width: ${cardWidthPixels}px; height: ${cardHeightPixels}px;`;
    const shadowRoot = host.attachShadow({ mode: "closed" });
    const styleElement = document.createElement("style");
    styleElement.textContent = cardStyle;
    const cardElement = document.createElement("div");
    cardElement.className = "card";
    const reasonElement = document.createElement("div");
    reasonElement.className = "reason";
    reasonElement.textContent = reason;
    const buttonsElement = document.createElement("div");
    buttonsElement.className = "buttons";
    const showButton = document.createElement("button");
    showButton.type = "button";
    showButton.textContent = "Show";
    const notASpoilerButton = document.createElement("button");
    notASpoilerButton.type = "button";
    notASpoilerButton.textContent = "Not a spoiler";
    showButton.addEventListener("click", (clickEvent) => {
      clickEvent.stopPropagation();
      if (!clickEvent.isTrusted) return;
      actions.onShow(container);
      hideCard();
    });
    notASpoilerButton.addEventListener("click", (clickEvent) => {
      clickEvent.stopPropagation();
      if (!clickEvent.isTrusted) return;
      actions.onNotASpoiler(container);
      hideCard();
    });
    buttonsElement.append(showButton, notASpoilerButton);
    const extraAction = actions.extraAction;
    if (extraAction?.isOffered(container)) {
      const extraButton = document.createElement("button");
      extraButton.type = "button";
      extraButton.textContent = extraAction.label;
      extraButton.addEventListener("click", (clickEvent) => {
        clickEvent.stopPropagation();
        extraButton.disabled = true;
        reasonElement.textContent = extraAction.pendingLine;
        void extraAction.run(container).then(
          (answerLine) => {
            reasonElement.textContent = answerLine;
          },
          () => {
            reasonElement.textContent = reason;
          },
        );
      });
      buttonsElement.append(extraButton);
    }
    cardElement.append(reasonElement, buttonsElement);
    shadowRoot.append(styleElement, cardElement);
    document.documentElement.append(host);
    cardState.host = host;
    cardState.container = container;
  };

  window.addEventListener(
    "pointerover",
    (pointerEvent) => {
      if (!(pointerEvent.target instanceof Element) || pointerEvent.target === cardState.host)
        return;
      const blurredContainer = pointerEvent.target.closest(
        `.${actions.blurredClassName ?? blurClassName}`,
      );
      if (blurredContainer === null || blurredContainer === cardState.container) return;
      const reason = actions.reasonFor(blurredContainer);
      if (reason !== undefined) showCard(blurredContainer, reason);
    },
    { capture: true },
  );

  window.addEventListener(
    "pointermove",
    (pointerEvent) => {
      const { host, container } = cardState;
      if (host === undefined || container === undefined) return;
      const eventPath = pointerEvent.composedPath();
      const isOverCardOrBlock = eventPath.includes(host) || eventPath.includes(container);
      if (!isOverCardOrBlock) hideCard();
    },
    { capture: true },
  );

  // The card is fixed to the window: once the page scrolls under it, it points at nothing.
  window.addEventListener("scroll", hideCard, { capture: true, passive: true });

  return { hide: hideCard };
}
