const hasOwnProperty = Object.prototype.hasOwnProperty;

/** ES2022 Object.hasOwn replacement compatible with Android WebView Chrome < 93. */
export function hasOwn(target: object, key: PropertyKey): boolean {
  return hasOwnProperty.call(target, key);
}
