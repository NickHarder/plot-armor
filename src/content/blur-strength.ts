/**
 * Makes sure a blur hides what is behind it (GP-29). The stylesheets blur by the container's own
 * text size, which is enough for a paragraph; a headline inside a block with small text, or a large
 * picture, could still be made out through it. Before the frame that first shows a blur is drawn,
 * the largest text and picture in the container are measured, and a stronger blur is written on it
 * when they need one. A container the page gives no box, or whose own style turns filters off, is
 * put right there too. Shared with the image add-on (src/addon/content.ts).
 */

/** The blur's radius for a text, as a part of its font size: the stylesheets' 0.6em. */
const radiusPerFontSize = 0.6;
/** The blur's radius for a picture, as a part of its shorter side. */
const radiusPerPictureSide = 0.08;
/** A larger radius hides nothing more, and costs more to draw. */
const largestRadius = 48;
/** The most elements measured in one container: enough for a card, a bound for a page. */
const mostElementsMeasured = 400;
/** A radius the stylesheet gives within this many pixels of what is needed is left alone. */
const radiusTolerance = 1;

const pictureTags: ReadonlySet<string> = new Set(["IMG", "VIDEO", "CANVAS", "PICTURE"]);

/** Returns whether an element holds words of its own, not only elements that do. */
function holdsOwnText(element: Element): boolean {
  for (let child = element.firstChild; child !== null; child = child.nextSibling) {
    if (child.nodeType === Node.TEXT_NODE && (child.nodeValue ?? "").trim() !== "") return true;
  }
  return false;
}

/** Returns the blur radius, in pixels, that hides the largest text and picture in a container. */
function radiusFor(container: Element): number {
  let radius = 0;
  let measuredCount = 0;
  const measure = (element: Element): void => {
    const style = getComputedStyle(element);
    if (holdsOwnText(element)) {
      radius = Math.max(radius, Number.parseFloat(style.fontSize) * radiusPerFontSize);
    }
    if (pictureTags.has(element.tagName) || style.backgroundImage.includes("url(")) {
      const { width, height } = element.getBoundingClientRect();
      radius = Math.max(radius, Math.min(width, height) * radiusPerPictureSide);
    }
  };
  measure(container);
  for (const element of container.querySelectorAll("*")) {
    if (measuredCount >= mostElementsMeasured) break;
    measuredCount += 1;
    measure(element);
  }
  return Math.min(Math.ceil(radius), largestRadius);
}

/** What a container needs written on it for its blur to hide it. */
interface NeededStyle {
  readonly container: Element;
  readonly needsBox: boolean;
  /** The radius to write, or undefined when the stylesheet's is enough. */
  readonly radius: number | undefined;
}

/** Reads what a blurred container needs. */
function neededStyleOf(container: Element): NeededStyle {
  const { display, filter } = getComputedStyle(container);
  const shownRadius = Number.parseFloat(/blur\(([\d.]+)px\)/.exec(filter)?.[1] ?? "0");
  const radius = radiusFor(container);
  return {
    container,
    needsBox: display === "contents",
    radius: shownRadius + radiusTolerance >= radius && shownRadius > 0 ? undefined : radius,
  };
}

/** Keeps blurs strong enough, and gives back the styles it wrote over. */
export interface BlurStrength {
  /** Has a container that was just blurred, or read again, measured before the next frame. */
  ensure(container: Element): void;
  /** Gives a container back its own styles, once its blur ends. */
  restore(container: Element): void;
}

/** Creates the keeper of a page's blurs; it asks whether a container is still blurred. */
export function createBlurStrength(isBlurred: (container: Element) => boolean): BlurStrength {
  /** The site's own value and priority of each property written over. */
  const ownStyles = new WeakMap<Element, Map<string, readonly [string, string]>>();
  const waitingContainers = new Set<Element>();
  let isListeningForPictures = false;

  /** Writes one style over whatever the site set, and remembers what that was. */
  function forceStyle(container: Element, property: string, value: string): void {
    const { style } = container as HTMLElement | SVGElement;
    const ownValues = ownStyles.get(container) ?? new Map<string, readonly [string, string]>();
    if (!ownValues.has(property)) {
      const ownValue = style.getPropertyValue(property);
      ownValues.set(property, [ownValue, style.getPropertyPriority(property)]);
    }
    ownStyles.set(container, ownValues);
    style.setProperty(property, value, "important");
  }

  /** Measures every waiting container, then writes: the page is laid out once, as for any frame. */
  function strengthenWaiting(): void {
    const neededStyles = [...waitingContainers].filter(isBlurred).map(neededStyleOf);
    waitingContainers.clear();
    for (const { container, needsBox, radius } of neededStyles) {
      if (needsBox) forceStyle(container, "display", "block");
      if (radius !== undefined) forceStyle(container, "filter", `blur(${Math.max(radius, 6)}px)`);
    }
  }

  /** A picture has no size until it loads: its container is measured again then. */
  function measureOnLoad(loadEvent: Event): void {
    const picture = loadEvent.target;
    if (!(picture instanceof Element) || !pictureTags.has(picture.tagName)) return;
    for (let ancestor: Element | null = picture; ancestor; ancestor = ancestor.parentElement) {
      if (isBlurred(ancestor)) keeper.ensure(ancestor);
    }
  }

  const keeper: BlurStrength = {
    ensure(container: Element): void {
      if (!isListeningForPictures) {
        isListeningForPictures = true;
        document.addEventListener("load", measureOnLoad, { capture: true });
      }
      if (waitingContainers.size === 0) requestAnimationFrame(strengthenWaiting);
      waitingContainers.add(container);
    },
    restore(container: Element): void {
      const ownValues = ownStyles.get(container);
      if (ownValues === undefined) return;
      ownStyles.delete(container);
      const { style } = container as HTMLElement | SVGElement;
      for (const [property, [value, priority]] of ownValues) {
        if (value === "") style.removeProperty(property);
        else style.setProperty(property, value, priority);
      }
      if (style.length === 0) container.removeAttribute("style");
    },
  };
  return keeper;
}
