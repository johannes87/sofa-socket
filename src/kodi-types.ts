// Kodi's JSON-RPC data: only the parts this remote reads.

export type KodiTime = { hours: number; minutes: number; seconds: number; milliseconds?: number };

export type PlayerType = "video" | "audio" | "picture";

/**
 * An item from Player.GetItem or Playlist.GetItems. Which fields are set depends on the
 * requested properties and on the kind of item.
 */
export interface KodiItem {
  label?: string;
  type?: string;        // "episode" | "movie" | "song" | "channel" | "unknown" | …
  title?: string;
  file?: string;
  artist?: string[];
  album?: string;
  showtitle?: string;
  season?: number;
  episode?: number;
  year?: number;
  channel?: string;
  duration?: number;    // seconds
  runtime?: number;     // seconds
}

export type JsonRpcVersion = { major: number; minor: number; patch: number };

/** JSONRPC.Version */
export type VersionResult = { version: JsonRpcVersion };

/** Application.GetProperties with ["name", "version", "volume", "muted"] */
export interface ApplicationProperties {
  name?: string;
  version?: { major: number; minor: number; revision?: string; tag?: string };
  volume?: number;
  muted?: boolean;
}

/** One entry of Player.GetActivePlayers */
export type ActivePlayer = { playerid: number; playertype?: string; type: PlayerType };

/** Player.GetItem */
export type PlayerItemResult = { item: KodiItem };

/** Player.GetProperties; only the requested properties are set. */
export interface PlayerProperties {
  time?: KodiTime;
  totaltime?: KodiTime;
  percentage?: number;    // 0…100
  speed?: number;         // 0 while paused
  playlistid?: number;    // -1 if the item is not from a queue
  position?: number;
}

/** Playlist.GetItems */
export type PlaylistItemsResult = { items?: KodiItem[]; limits: { start: number; end: number; total: number } };

/**
 * Result types of the methods whose answers the remote reads; KodiConnection.call() returns them.
 * Other methods (commands) resolve with unknown, usually "OK".
 */
export type KodiResults = {
  "JSONRPC.Version": VersionResult;
  "Application.GetProperties": ApplicationProperties;
  "Player.GetActivePlayers": ActivePlayer[];
  "Player.GetItem": PlayerItemResult;
  "Player.GetProperties": PlayerProperties;
  "Playlist.GetItems": PlaylistItemsResult;
};

/**
 * A message Kodi sends on its own, e.g. Player.OnPlay. The fields of data depend on the method,
 * e.g. { volume, muted } for Application.OnVolumeChanged; check their types before using them.
 */
export type KodiNotification = { method: string; params: { data?: Record<string, unknown>; sender?: string } };

/** Anything Kodi sends over the socket: a response (id, result or error) or a notification. */
export interface KodiMessage {
  id?: number;
  result?: unknown;
  error?: { code: number; message: string; data?: { message?: string } };
  method?: string;
  params?: KodiNotification["params"];
}
