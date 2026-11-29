import { hasOwn } from "../engine/has-own.ts";

/**
 * Lightweight runtime shims for older Android System WebViews (Chrome 70–109).
 * Must be imported before UI modules in src/main.ts.
 */
export function installLegacyWebViewCompat() {
  // Chrome < 93: Object.hasOwn
  if (typeof Object.hasOwn !== "function") {
    Object.defineProperty(Object, "hasOwn", {
      value: hasOwn,
      writable: true,
      configurable: true,
    });
  }

  // Chrome < 92: Array.prototype.at
  if (typeof Array.prototype.at !== "function") {
    Object.defineProperty(Array.prototype, "at", {
      value<T>(this: readonly T[], index: number): T | undefined {
        const len = this.length;
        const n = Math.trunc(index) || 0;
        const k = n < 0 ? len + n : n;
        return k >= 0 && k < len ? this[k] : undefined;
      },
      writable: true,
      configurable: true,
    });
  }

  // Chrome < 110: Array.prototype.toReversed
  if (typeof Array.prototype.toReversed !== "function") {
    Object.defineProperty(Array.prototype, "toReversed", {
      value<T>(this: readonly T[]): T[] {
        return Array.from(this).reverse();
      },
      writable: true,
      configurable: true,
    });
  }

  // Chrome < 86: Element/DocumentFragment.prototype.replaceChildren
  const replaceChildrenImpl = function (this: ParentNode, ...nodes: (Node | string)[]) {
    while (this.firstChild) this.removeChild(this.firstChild);
    if (nodes.length) this.append(...nodes);
  };
  if (typeof Element !== "undefined" && typeof Element.prototype.replaceChildren !== "function") {
    Object.defineProperty(Element.prototype, "replaceChildren", {
      value: replaceChildrenImpl,
      writable: true,
      configurable: true,
    });
  }
  if (
    typeof DocumentFragment !== "undefined" &&
    typeof DocumentFragment.prototype.replaceChildren !== "function"
  ) {
    Object.defineProperty(DocumentFragment.prototype, "replaceChildren", {
      value: replaceChildrenImpl,
      writable: true,
      configurable: true,
    });
  }
}

export function supportsCss(property: string, value: string): boolean {
  try {
    return typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports(property, value);
  } catch {
    return false;
  }
}

export function matchesFocusVisible(element: Element): boolean {
  try {
    return element.matches(":focus-visible");
  } catch {
    return document.activeElement === element;
  }
}
