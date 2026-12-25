/** Require a control of the expected type in this page's template. */
export function get(selector: string): HTMLElement;
export function get<T extends HTMLElement>(selector: string, type: new () => T): T;
export function get(selector: string, type: typeof HTMLElement = HTMLElement): HTMLElement {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) throw new TypeError(`Missing ${selector}`);
  return element;
}
