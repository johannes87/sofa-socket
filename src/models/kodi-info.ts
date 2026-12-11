import { Emitter } from "../emitter.ts";
import type { ApplicationProperties, JsonRpcVersion } from "../kodi-types.ts";

/**
 * Which Kodi we are connected to: name, version and JSON-RPC API version. App fills it in after
 * connecting. No DOM access. Events: "change" when it is known.
 */
export class KodiInfo extends Emitter<{ change: undefined }> {
  host = "";
  app: ApplicationProperties | null = null;
  api: JsonRpcVersion | null = null;

  set(host: string, app: ApplicationProperties, api: JsonRpcVersion): void {
    this.host = host;
    this.app = app;
    this.api = api;
    this.emit("change");
  }
}
