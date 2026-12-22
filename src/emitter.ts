/**
 * EventTarget with typed events: base class of KodiConnection and the models. Events maps each
 * event name to the type of its event.detail (undefined for events without data); on() and
 * emit() check both.
 *
 * For React (see react/hooks/use-model.ts): revision counts the events sent so far, and subscribe()
 * calls back after every event, whatever its name.
 */
export class Emitter<Events extends object> extends EventTarget {
  #revision = 0;
  readonly #subscribers = new Set<() => void>();

  get revision(): number {
    return this.#revision;
  }

  /** Listens to one event; returns a function that stops listening. */
  on<K extends keyof Events & string>(
    type: K,
    listener: (event: CustomEvent<Events[K]>) => void,
  ): () => void {
    const l = listener as EventListener;
    this.addEventListener(type, l);
    return () => this.removeEventListener(type, l);
  }

  /** Calls back after every event; returns a function that stops it. */
  subscribe = (callback: () => void): (() => void) => {
    this.#subscribers.add(callback);
    return () => {
      this.#subscribers.delete(callback);
    };
  };

  protected emit<K extends keyof Events & string>(
    type: K,
    detail?: Events[K],
  ): void {
    this.#revision++;
    this.dispatchEvent(new CustomEvent(type, { detail }));
    for (const callback of this.#subscribers) callback();
  }
}
