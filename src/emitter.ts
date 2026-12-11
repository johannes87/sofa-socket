/**
 * EventTarget with typed events: base class of KodiConnection and the models. Events maps each
 * event name to the type of its event.detail (undefined for events without data); on() and
 * emit() check both.
 */
export class Emitter<Events extends object> extends EventTarget {
  on<K extends keyof Events & string>(type: K, listener: (event: CustomEvent<Events[K]>) => void): void {
    this.addEventListener(type, listener as EventListener);
  }

  protected emit<K extends keyof Events & string>(type: K, detail?: Events[K]): void {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}
