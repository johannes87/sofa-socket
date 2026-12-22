import { useSyncExternalStore } from "react";
import type { Emitter } from "../../emitter.ts";

/**
 * Renders the component again after every event of the model, e.g.
 *     const { player } = useModels(); useModel(player);
 * and then read player.nowPlaying etc. while rendering. Returns the model.
 */
export function useModel<M extends Emitter<object>>(model: M): M {
  useSyncExternalStore(model.subscribe, () => model.revision);
  return model;
}
