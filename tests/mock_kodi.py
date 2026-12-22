"""A small simulated Kodi that speaks JSON-RPC over WebSocket (ws://127.0.0.1:9090/jsonrpc).

It covers the methods Kodi Remote uses: player, volume, input and playlists (queues),
and it sends the notifications the app listens for. Like Kodi, items without a title
get a label derived from the last part of their URL path (e.g. "play" for YouTube add-on URLs).

Run it on its own to try the app without a real Kodi:
    python3 tests/mock_kodi.py              (--verbose prints every request)
"""
import argparse
import asyncio
import json
import re

import websockets


class MockKodi:
    def __init__(self, verbose=False):
        self.verbose = verbose                # print every request
        self.playlists = {0: [], 1: []}       # 0 = music, 1 = video
        self.active = None                    # (playlistid, position) of the playing item
        self.speed = 1
        self.volume = 40
        self.muted = False
        self.calls = []                       # method names, for assertions in tests
        self.clients = set()

    @staticmethod
    def make_item(file, title=None, **extra):
        label = re.sub(r"[?#].*$", "", file).rstrip("/").split("/")[-1]
        item = {"file": file, "label": title or label, "type": extra.pop("type", "unknown")}
        if title:
            item["title"] = title
        item.update(extra)
        return item

    async def notify(self, method, data=None):
        msg = json.dumps({"jsonrpc": "2.0", "method": method, "params": {"data": data or {}, "sender": "xbmc"}})
        for ws in list(self.clients):
            await ws.send(msg)

    def current_item(self):
        pl, pos = self.active
        item = dict(self.playlists[pl][pos])
        if "youtube" in item["file"] and "title" not in item:   # the add-on resolves the title on play
            item["title"] = item["label"] = "Resolved YouTube title"
        return item

    def handle(self, method, p):
        """Returns (result, notification or None)."""
        self.calls.append(method)
        if self.verbose:
            print(method, json.dumps(p, ensure_ascii=False) if p else "", flush=True)
        pls = self.playlists
        if method == "JSONRPC.Version":
            return {"version": {"major": 13, "minor": 5, "patch": 0}}, None
        if method == "Application.GetProperties":
            return {"name": "Kodi", "version": {"major": 21, "minor": 3}, "volume": self.volume, "muted": self.muted}, None
        if method == "Application.SetVolume":
            v = p["volume"]
            self.volume = max(0, min(100, self.volume + (5 if v == "increment" else -5 if v == "decrement" else 0))) if isinstance(v, str) else v
            return self.volume, ("Application.OnVolumeChanged", {"volume": self.volume, "muted": self.muted})
        if method == "Application.SetMute":
            self.muted = not self.muted
            return self.muted, ("Application.OnVolumeChanged", {"volume": self.volume, "muted": self.muted})
        if method == "Player.GetActivePlayers":
            return ([{"playerid": 1, "type": "video" if self.active[0] == 1 else "audio"}] if self.active else []), None
        if method == "Player.GetItem":
            return {"item": self.current_item()}, None
        if method == "Player.GetProperties":
            pl, pos = self.active or (-1, -1)
            return {"time": {"hours": 0, "minutes": 1, "seconds": 0, "milliseconds": 0},
                    "totaltime": {"hours": 0, "minutes": 2, "seconds": 0, "milliseconds": 0},
                    "percentage": 50, "speed": self.speed, "playlistid": pl, "position": pos}, None
        if method == "Player.PlayPause":
            self.speed = 0 if self.speed else 1
            return {"speed": self.speed}, ("Player.OnPause" if self.speed == 0 else "Player.OnResume", {})
        if method == "Player.Stop":
            self.active = None
            return "OK", ("Player.OnStop", {})
        if method == "Player.Open":
            self.active = (p["item"]["playlistid"], p["item"]["position"])
            return "OK", ("Player.OnPlay", {})
        if method == "Player.GoTo":
            pl, pos = self.active
            to = p["to"]
            pos = pos + 1 if to == "next" else pos - 1 if to == "previous" else to
            self.active = (pl, max(0, min(pos, len(pls[pl]) - 1)))
            return "OK", ("Player.OnPlay", {})
        if method == "Playlist.GetItems":
            items = pls[p["playlistid"]]
            return {"items": items, "limits": {"start": 0, "end": len(items), "total": len(items)}}, None
        if method == "Playlist.Add":
            pls[p["playlistid"]].append(self.make_item(p["item"]["file"]))
            return "OK", ("Playlist.OnAdd", {})
        if method == "Playlist.Insert":
            pl, pos = p["playlistid"], p["position"]
            pls[pl].insert(pos, self.make_item(p["item"]["file"]))
            if self.active and self.active[0] == pl and pos <= self.active[1]:
                self.active = (pl, self.active[1] + 1)
            return "OK", ("Playlist.OnAdd", {})
        if method == "Playlist.Remove":
            pl, pos = p["playlistid"], p["position"]
            if self.active == (pl, pos):
                raise ValueError("Cannot remove the playing item")
            pls[pl].pop(pos)
            if self.active and self.active[0] == pl and pos < self.active[1]:
                self.active = (pl, self.active[1] - 1)
            return "OK", ("Playlist.OnRemove", {})
        if method == "Playlist.Swap":
            items = pls[p["playlistid"]]
            a, b = p["position1"], p["position2"]
            items[a], items[b] = items[b], items[a]
            return "OK", None
        if method == "Playlist.Clear":
            pls[p["playlistid"]] = []
            if self.active and self.active[0] == p["playlistid"]:
                self.active = None
            return "OK", ("Playlist.OnClear", {})
        # Input.*, Player.Seek, GUI.SetFullscreen, ... are accepted without state
        return "OK", None

    async def serve_client(self, ws):
        self.clients.add(ws)
        try:
            async for raw in ws:
                msg = json.loads(raw)
                try:
                    result, event = self.handle(msg["method"], msg.get("params", {}))
                    await ws.send(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "result": result}))
                    if event:
                        await self.notify(*event)
                except Exception as e:  # report like Kodi does
                    await ws.send(json.dumps({"jsonrpc": "2.0", "id": msg["id"],
                                              "error": {"code": -32100, "message": str(e)}}))
        finally:
            self.clients.discard(ws)

    def serve(self, host="127.0.0.1", port=9090):
        return websockets.serve(self.serve_client, host, port)


async def _main(verbose):
    kodi = MockKodi(verbose)
    kodi.playlists[1].append(MockKodi.make_item("/media/Example Movie.mkv", "Example Movie", type="movie", runtime=5400))
    async with kodi.serve():
        print("Mock Kodi listening on ws://127.0.0.1:9090/jsonrpc (Ctrl+C to stop)")
        await asyncio.Future()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Simulated Kodi on ws://127.0.0.1:9090/jsonrpc")
    parser.add_argument("-v", "--verbose", action="store_true", help="print every request the remote sends")
    args = parser.parse_args()
    try:
        asyncio.run(_main(args.verbose))
    except KeyboardInterrupt:
        pass
