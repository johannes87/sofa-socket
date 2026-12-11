// Views are the only code that touches the DOM. Each view reads its model,
// listens to the model's events and turns clicks and keys into model calls.

/**
 * The element with this id. Throws if there is none or if it is not a `type`, so a wrong id
 * fails right away instead of as a null error later. Pass a type to get the specific element
 * type, e.g. $("host", HTMLInputElement).
 */
export function $(id: string): HTMLElement;
export function $<T extends HTMLElement>(id: string, type: new () => T): T;
export function $(id: string, type: new () => HTMLElement = HTMLElement): HTMLElement {
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`No ${type.name} with id "${id}"`);
  return el;
}
