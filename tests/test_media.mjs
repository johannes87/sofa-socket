// Unit tests for the pure helpers (Media) in src/Kodi-Remote.html. No browser needed:
//     node --test tests/test_media.mjs
// The code between the "// <media>" and "// </media>" marker lines is loaded and run in Node.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../src/Kodi-Remote.html", import.meta.url), "utf8");
const code = html.match(/\/\/ <media>\n([\s\S]*?)\n\s*\/\/ <\/media>/)?.[1];
assert.ok(code, "media markers not found in src/Kodi-Remote.html");
const Media = new Function(`${code}\nreturn Media;`)();

test("fmtTime", () => {
  assert.equal(Media.fmtTime(null), "0:00");
  assert.equal(Media.fmtTime({ hours: 0, minutes: 2, seconds: 5 }), "2:05");
  assert.equal(Media.fmtTime({ hours: 1, minutes: 2, seconds: 3 }), "1:02:03");
});

test("fmtSeconds", () => {
  assert.equal(Media.fmtSeconds(0), "");
  assert.equal(Media.fmtSeconds(undefined), "");
  assert.equal(Media.fmtSeconds(125), "2:05");
  assert.equal(Media.fmtSeconds(5400), "1:30:00");
});

test("fileLabel", () => {
  assert.equal(Media.fileLabel(""), "Unknown");
  assert.equal(Media.fileLabel("plugin://plugin.video.youtube/play/?video_id=dQw4w9WgXcQ"), "YouTube video dQw4w9WgXcQ");
  assert.equal(Media.fileLabel("plugin://plugin.video.ardmediathek/play/?id=1"), "ardmediathek (add-on item)");
  assert.equal(Media.fileLabel("https://example.com/videos/My%20Film.mkv?x=1"), "My Film.mkv");
  assert.equal(Media.fileLabel("/media/Movies/Film A.mkv"), "Film A.mkv");
});

test("describe: titles", () => {
  assert.equal(Media.describe({ title: "Pilot", label: "x" }).title, "Pilot");
  assert.equal(Media.describe({ label: "Nice Label", file: "/a/b.mkv" }).title, "Nice Label");
  // Kodi's path-derived label "play" for add-on URLs is ignored
  assert.equal(
    Media.describe({ label: "play", file: "plugin://plugin.video.youtube/play/?video_id=dQw4w9WgXcQ" }).title,
    "YouTube video dQw4w9WgXcQ");
  // a label that is just the file falls back to the file name
  assert.equal(Media.describe({ label: "/a/b.mkv", file: "/a/b.mkv" }).title, "b.mkv");
});

test("describe: subtitles", () => {
  assert.equal(Media.describe({ title: "Pilot", type: "episode", showtitle: "Show", season: 1, episode: 2 }).sub, "Show · S01E02");
  assert.equal(Media.describe({ title: "Song", type: "song", artist: ["A", "B"], album: "LP" }).sub, "A, B – LP");
  assert.equal(Media.describe({ title: "Film", type: "movie", year: 1999 }).sub, "1999");
  assert.equal(Media.describe({ title: "News", type: "channel", channel: "Das Erste" }).sub, "Das Erste");
  assert.equal(Media.describe({ title: "Clip", type: "unknown" }, "video").sub, "");
});

test("toKodiFile", () => {
  const yt = "plugin://plugin.video.youtube/play/?video_id=dQw4w9WgXcQ";
  for (const url of [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/watch?list=PL1&v=dQw4w9WgXcQ",
    "https://youtu.be/dQw4w9WgXcQ",
    "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
  ]) assert.equal(Media.toKodiFile(url), yt, url);
  assert.equal(Media.toKodiFile("https://example.com/a.mp4"), "https://example.com/a.mp4");
});

test("playlistFor", () => {
  assert.equal(Media.playlistFor("https://example.com/song.flac"), Media.MUSIC);
  assert.equal(Media.playlistFor("https://example.com/song.MP3?token=1"), Media.MUSIC);
  assert.equal(Media.playlistFor("https://example.com/a.mkv"), Media.VIDEO);
  assert.equal(Media.playlistFor("plugin://plugin.video.youtube/play/?video_id=dQw4w9WgXcQ"), Media.VIDEO);
});
