// Media: pure helpers (no state, no DOM). Unit-tested in Node by tests/test_media.mjs.
import type { KodiItem, KodiTime, PlayerType } from "./kodi-types.ts";

/** Title and subtitle line of an item. */
export type Description = { title: string; sub: string };

export const Media = {
  MUSIC: 0, // Kodi playlist ids
  VIDEO: 1,
  AUDIO_EXT: /\.(mp3|flac|m4a|aac|ogg|oga|opus|wav|wma|alac|aiff?|ape|mka)$/i,

  /** Kodi time object {hours, minutes, seconds} → "1:02:03" / "2:03". */
  fmtTime(t: KodiTime | null | undefined): string {
    if (!t) return "0:00";
    const s = String(t.seconds).padStart(2, "0");
    return t.hours > 0
      ? `${t.hours}:${String(t.minutes).padStart(2, "0")}:${s}`
      : `${t.minutes}:${s}`;
  },

  /** Seconds → "1:02:03" / "2:03"; empty string for 0 or unknown. */
  fmtSeconds(sec: number | undefined): string {
    if (!sec) return "";
    const h = Math.floor(sec / 3600),
      m = Math.floor((sec % 3600) / 60),
      s = String(sec % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
  },

  /** Readable name for an item without a title, built from its file/URL. */
  fileLabel(file: string | undefined): string {
    if (!file) return "Unknown";
    const yt = file.match(
      /plugin\.video\.youtube\/play\/\?video_id=([\w-]{11})/,
    );
    if (yt) return `YouTube video ${yt[1]}`;
    const addon = file.match(/^plugin:\/\/plugin\.(?:video|audio)\.([^/?#]+)/);
    if (addon) return `${addon[1]} (add-on item)`;
    try {
      return decodeURIComponent(
        file
          .replace(/[?#].*$/, "")
          .split("/")
          .filter(Boolean)
          .pop() || file,
      );
    } catch {
      return file;
    }
  },

  /** Title and subtitle line for a Kodi item. type: type of the player or queue the item belongs to. */
  describe(it: KodiItem, type?: PlayerType): Description {
    // Without a real title Kodi derives the label from the URL path. For add-on URLs
    // (plugin://…/play/?video_id=…) that is meaningless ("play"), so build our own name.
    const isAddonUrl =
      typeof it.file === "string" && it.file.startsWith("plugin://");
    const useLabel = it.label && it.label !== it.file && !isAddonUrl;
    const title =
      it.title || (useLabel ? it.label : "") || Media.fileLabel(it.file);
    let sub = "";
    if (it.type === "episode" && it.showtitle) {
      const se =
        it.season >= 0 && it.episode >= 0
          ? `S${String(it.season).padStart(2, "0")}E${String(it.episode).padStart(2, "0")}`
          : "";
      sub = [it.showtitle, se].filter(Boolean).join(" · ");
    } else if (it.type === "song" || type === "audio") {
      sub = [(it.artist || []).join(", "), it.album]
        .filter(Boolean)
        .join(" – ");
    } else if (it.type === "movie" && it.year) {
      sub = String(it.year);
    } else if (it.type === "channel" || it.channel) {
      sub = it.channel || "Live TV";
    }
    return { title, sub };
  },

  /** What to hand to Kodi for a link: YouTube links become YouTube add-on URLs. */
  toKodiFile(url: string): string {
    const yt = url.match(
      /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/,
    );
    if (yt) return `plugin://plugin.video.youtube/play/?video_id=${yt[1]}`;
    return url;
  },

  /** Which Kodi queue a file belongs to: audio files → Media.MUSIC, everything else → Media.VIDEO. */
  playlistFor(file: string): number {
    return Media.AUDIO_EXT.test(file.replace(/[?#].*$/, ""))
      ? Media.MUSIC
      : Media.VIDEO;
  },
};
