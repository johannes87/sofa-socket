"""UI tests: build the page, open dist/remote.html in headless Chromium against the simulated Kodi.

    npm ci && pip install websockets playwright && python3 -m playwright install chromium
    python3 tests/test_ui.py      (or: npm run test:ui)
"""
import asyncio
import subprocess
import sys
from pathlib import Path

from playwright.async_api import async_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_kodi import MockKodi  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PAGE = (ROOT / "dist" / "remote.html").as_uri()
SHOTS = ROOT / "tests" / "screenshots"
AXE = ROOT / "node_modules" / "axe-core" / "axe.min.js"

# axe-core rules that are known to fail and not fixed yet. They are reported but do not fail the
# test; remove a rule from here once it passes. Empty: every violation fails the test.
KNOWN_A11Y_VIOLATIONS = set()

failures = []


def check(name, cond, detail=""):
    print(("ok   " if cond else "FAIL ") + name + (f"  ({detail})" if detail and not cond else ""))
    if not cond:
        failures.append(name)


async def queue_rows(pg):
    await pg.wait_for_timeout(700)
    return await pg.eval_on_selector_all(
        "#queue li", "els => els.map(e => (e.getAttribute('aria-current') === 'true' ? '*' : '') + e.querySelector('[data-testid=title]').textContent)")


async def connect(pg, port="9090"):
    await pg.goto(PAGE)
    await pg.fill("#host", "127.0.0.1")
    await pg.fill("#port", port)
    await pg.press("#host", "Enter")
    await pg.wait_for_timeout(700)


async def test_connect_and_controls(browser):
    kodi = MockKodi()
    kodi.playlists[1].append(MockKodi.make_item("/m/Pilot.mkv", "Pilot", type="episode", showtitle="Some Show", season=1, episode=2))
    kodi.active = (1, 0)
    async with kodi.serve():
        pg = await browser.new_page(viewport={"width": 460, "height": 1300})
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await connect(pg)
        check("trademark notice is shown", "Kodi is a registered trademark" in await pg.text_content("#trademark"))
        check("status shows connection", "Connected to Kodi 21.3" in await pg.text_content("#statusText"))
        check("now playing title", await pg.text_content("#nowTitle") == "Pilot")
        check("episode subtitle", await pg.text_content("#nowSub") == "Some Show · S01E02")
        await pg.click("#ppBtn")
        await pg.keyboard.press("ArrowUp")
        await pg.keyboard.press("Enter")
        await pg.click("button[data-act=volup]")
        await pg.wait_for_timeout(500)
        check("controls send JSON-RPC", {"Player.PlayPause", "Input.Up", "Input.Select", "Application.SetVolume"} <= set(kodi.calls))
        check("volume notification updates UI", await pg.text_content("#volVal") == "45")
        SHOTS.mkdir(exist_ok=True)
        await pg.screenshot(path=str(SHOTS / "main.png"), full_page=True)

        # the progress bar is a slider: arrow keys seek and are not sent to Kodi as navigation
        calls_before = len(kodi.calls)
        await pg.focus("#progress")
        await pg.keyboard.press("ArrowRight")
        await pg.wait_for_timeout(400)
        new_calls = kodi.calls[calls_before:]
        check("arrow key on the progress bar seeks", "Player.Seek" in new_calls, str(new_calls))
        check("arrow key on the progress bar does not navigate Kodi", "Input.Right" not in new_calls, str(new_calls))
        check("progress bar reports its position",
              await pg.get_attribute("#progress", "aria-valuetext") == "1:00 of 2:00",
              await pg.get_attribute("#progress", "aria-valuetext"))
        check("no page errors", not errors, "; ".join(errors))
        await pg.close()


async def test_typing_does_not_use_partial_address(browser):
    kodi = MockKodi()
    async with kodi.serve():
        pg = await browser.new_page()
        urls = []
        pg.on("websocket", lambda w: urls.append(w.url))
        await connect(pg, port="9091")        # nothing listens there -> retry loop
        await pg.fill("#port", "9090")
        await pg.click("#host", click_count=3)
        await pg.keyboard.press("Backspace")
        for ch in "127.0.0.1":                # type slowly across a retry
            await pg.keyboard.type(ch)
            await pg.wait_for_timeout(700)
        await pg.keyboard.press("Enter")
        await pg.wait_for_timeout(700)
        check("no connection attempt with a half-typed address",
              all("127.0.0.1:909" in u for u in urls), str(urls))
        check("connects after Enter", "Connected" in await pg.text_content("#statusText"))
        await pg.close()


async def test_queue(browser):
    kodi = MockKodi()
    kodi.playlists[1].append(MockKodi.make_item("/media/Film A.mkv", "Film A", type="movie", runtime=5400))
    async with kodi.serve():
        pg = await browser.new_page(viewport={"width": 460, "height": 1300})
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await connect(pg)
        check("queue shown while idle", await queue_rows(pg) == ["Film A"])
        await pg.click("#ppBtn")
        await pg.wait_for_timeout(300)
        check("play/pause while idle explains why nothing happens", await pg.text_content("#toast") == "Nothing is playing")

        await pg.fill("#urlIn", "https://www.youtube.com/watch?v=dQw4w9WgXcQ")
        await pg.click("#urlQueueBtn")
        check("queue while idle starts playback, resolved title shown",
              await queue_rows(pg) == ["Film A", "*Resolved YouTube title"], str(await queue_rows(pg)))

        await pg.fill("#urlIn", "https://youtu.be/aaaaaaaaaaa")
        await pg.press("#urlIn", "Shift+Enter")
        check("play next inserts after current, no 'play' label",
              await queue_rows(pg) == ["Film A", "*Resolved YouTube title", "YouTube video aaaaaaaaaaa"], str(await queue_rows(pg)))

        await pg.fill("#urlIn", "https://example.com/c.mkv")
        await pg.press("#urlIn", "Enter")
        rows = await queue_rows(pg)
        check("play now inserts after current and jumps there", rows[2] == "*c.mkv", str(rows))

        await pg.click("#queue li:nth-child(1)")
        check("click plays item", (await queue_rows(pg))[0] == "*Film A")

        # keyboard: from the Clear button, Tab reaches the first row's play button (its move and remove
        # buttons are disabled while it plays), then the second row's; Enter plays that row
        calls_before = len(kodi.calls)
        await pg.focus("#qClear")
        await pg.keyboard.press("Tab")
        await pg.keyboard.press("Tab")
        check("Tab reaches the second row's play button",
              await pg.evaluate("() => document.activeElement.closest('li') === document.querySelector('#queue li:nth-child(2)')"))
        await pg.keyboard.press("Enter")
        new_calls = kodi.calls[calls_before:]
        check("Enter on a focused row plays it", (await queue_rows(pg))[1].startswith("*"), str(await queue_rows(pg)))
        check("Enter on a focused button is not also sent to Kodi", "Input.Select" not in new_calls, str(new_calls))
        await pg.click("#queue li:nth-child(1)")   # back to the state the next steps expect
        check("click plays the first item again", (await queue_rows(pg))[0] == "*Film A")

        await pg.hover("#queue li:last-child")
        await pg.click("#queue li:last-child button[title=Remove]")
        check("remove item", len(await queue_rows(pg)) == 3)

        await pg.hover("#queue li:nth-child(3)")
        await pg.click("#queue li:nth-child(3) button[title='Move up']")
        rows = await queue_rows(pg)
        check("move item up", rows[1:] == ["c.mkv", "Resolved YouTube title"] or rows[1:] == ["c.mkv", "YouTube video dQw4w9WgXcQ"], str(rows))

        await pg.fill("#urlIn", "https://example.com/song.flac")
        await pg.click("#urlQueueBtn")
        check("audio goes to the music queue and stays visible", await queue_rows(pg) == ["song.flac"])
        check("music tab selected", await pg.text_content("#qSeg [aria-pressed=true]") == "Music")

        await pg.click("#qSeg button[data-pl='1']")
        await pg.fill("#urlIn", "plugin://plugin.video.ardmediathek/play/?id=1")
        await pg.click("#urlQueueBtn")
        check("other add-on gets a readable name", (await queue_rows(pg))[-1] == "ardmediathek (add-on item)")

        await pg.click("#qClear")
        check("clear empties the queue", await queue_rows(pg) == [])
        SHOTS.mkdir(exist_ok=True)
        await pg.screenshot(path=str(SHOTS / "queue.png"), full_page=True)
        check("no page errors", not errors, "; ".join(errors))
        await pg.close()


async def test_queue_background_refresh(browser):
    """Changes Kodi does not announce (no notification) show up via the regular refresh."""
    kodi = MockKodi()
    for name in ("One", "Two", "Three"):
        kodi.playlists[1].append(MockKodi.make_item(f"/m/{name}.mkv", name))
    async with kodi.serve():
        pg = await browser.new_page(viewport={"width": 460, "height": 1300})
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await connect(pg)
        check("initial queue", await queue_rows(pg) == ["One", "Two", "Three"])

        # mark the first row so we can tell whether the list was rebuilt
        await pg.eval_on_selector("#queue li", "e => e.dataset.marker = 'x'")
        await pg.wait_for_timeout(5500)
        check("unchanged queue is not rebuilt by the background refresh",
              await pg.eval_on_selector("#queue li", "e => e.dataset.marker") == "x")

        # another device reorders the queue; Kodi sends no notification for that
        items = kodi.playlists[1]
        items[0], items[2] = items[2], items[0]
        await pg.wait_for_timeout(5500)
        check("silent change appears within a few seconds", await queue_rows(pg) == ["Three", "Two", "One"],
              str(await queue_rows(pg)))

        items.append(MockKodi.make_item("/m/Four.mkv", "Four"))
        await pg.click("#qRefresh")
        check("refresh button updates at once", (await queue_rows(pg))[-1] == "Four")
        check("no page errors", not errors, "; ".join(errors))
        await pg.close()


async def test_disconnect_and_reconnect(browser):
    kodi = MockKodi()
    kodi.playlists[1].append(MockKodi.make_item("/m/Pilot.mkv", "Pilot"))
    kodi.active = (1, 0)
    async with kodi.serve():
        pg = await browser.new_page(viewport={"width": 460, "height": 1300})
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await connect(pg)
        check("playing before disconnect", await pg.text_content("#nowTitle") == "Pilot")
        await pg.click("#connectBtn")
        await pg.wait_for_timeout(500)
        check("status says disconnected", await pg.text_content("#statusText") == "Disconnected")
        check("button offers to connect", await pg.text_content("#connectBtn") == "Connect")
        check("controls disabled", await pg.eval_on_selector("#controls", "e => e.disabled"))
        check("buttons in the controls cannot be used or focused", await pg.is_disabled("#ppBtn"))
        check("now playing cleared", await pg.text_content("#nowTitle") == "Nothing playing")
        check("queue cleared", await queue_rows(pg) == [])
        await pg.click("#connectBtn")
        await pg.wait_for_timeout(800)
        check("reconnect shows playing item again", await pg.text_content("#nowTitle") == "Pilot")
        check("reconnect shows the queue again", await queue_rows(pg) == ["*Pilot"])
        check("no page errors", not errors, "; ".join(errors))
        await pg.close()


async def a11y_violations(pg):
    """Runs axe-core on the page; returns {rule id: description of the failing elements}."""
    await pg.add_script_tag(path=str(AXE))
    result = await pg.evaluate("() => axe.run(document, { resultTypes: ['violations'] })")
    return {v["id"]: f"{v['help']}: " + ", ".join(" ".join(n["target"]) for n in v["nodes"])
            for v in result["violations"]}


async def test_accessibility(browser):
    """axe-core finds no accessibility problems beyond the known ones, disconnected and connected."""
    kodi = MockKodi()
    for name in ("One", "Two", "Three"):
        kodi.playlists[1].append(MockKodi.make_item(f"/m/{name}.mkv", name))
    kodi.active = (1, 1)
    async with kodi.serve():
        pg = await browser.new_page(viewport={"width": 460, "height": 1300})
        for state in ("disconnected", "connected"):
            if state == "connected":
                await connect(pg)
            else:
                await pg.goto(PAGE)
            found = await a11y_violations(pg)
            for rule in sorted(found.keys() & KNOWN_A11Y_VIOLATIONS):
                print(f"     known ({state}): {rule}: {found[rule]}")
            new = {rule: text for rule, text in found.items() if rule not in KNOWN_A11Y_VIOLATIONS}
            check(f"no new accessibility violations ({state})", not new, "; ".join(f"{r}: {t}" for r, t in new.items()))
        await pg.close()


async def test_phone(browser):
    """A touch screen without a mouse: everything is visible, large enough to tap and clear of the system bars."""
    kodi = MockKodi()
    kodi.playlists[1].append(MockKodi.make_item(
        "/m/1.mkv", "A rather long film title that does not fit into one line on a phone", type="movie", runtime=5400))
    for name in ("Two", "Three", "Four"):
        kodi.playlists[1].append(MockKodi.make_item(f"/m/{name}.mkv", name, type="movie", runtime=5400))
    kodi.active = (1, 0)
    insets = {"top": 48, "bottom": 34, "left": 20, "right": 20}
    async with kodi.serve():
        context = await browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        pg = await context.new_page()
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await connect(pg)
        await queue_rows(pg)
        check("on-screen keyboard closes after connecting", await pg.evaluate("() => document.activeElement === document.body"))
        check("phone emulation has no hover", await pg.evaluate("() => matchMedia('(hover: none)').matches"))

        # size, opacity and what a tap on the middle would hit, for each enabled move/remove button
        buttons = await pg.eval_on_selector_all(
            "#queue li button:not([data-testid=play]):not(:disabled)", """els => els.map(e => {
                e.scrollIntoView({ block: "center" });
                const r = e.getBoundingClientRect();
                return { title: e.title, width: r.width, height: r.height, opacity: getComputedStyle(e).opacity,
                         hit: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e };
            })""")
        # "Two" cannot move above the playing item, "Four" cannot move down
        check("move and remove buttons are there", len(buttons) == 7, str(buttons))
        check("move and remove buttons are visible without hover",
              all(b["opacity"] == "1" and b["hit"] for b in buttons), str(buttons))
        check("move and remove buttons are at least 44 px",
              all(b["width"] >= 44 and b["height"] >= 44 for b in buttons), str(buttons))
        titles = await pg.eval_on_selector_all("#queue [data-testid=title]", "els => els.map(e => e.clientWidth)")
        check("titles keep a readable width", min(titles) >= 80, str(titles))

        small = await pg.eval_on_selector_all("button", """els => els.filter(e => e.checkVisibility())
            .map(e => [e.id || e.title || e.textContent, e.offsetWidth, e.offsetHeight]).filter(b => b[1] < 44 || b[2] < 44)""")
        check("all buttons are at least 44 px", not small, str(small))
        check("no horizontal scrolling", await pg.evaluate(
            "() => document.documentElement.scrollWidth <= document.documentElement.clientWidth"))

        await pg.tap("#queue li:nth-child(3) button[title='Move down']")
        check("tap moves an item", (await queue_rows(pg))[2:] == ["Four", "Three"], str(await queue_rows(pg)))
        await pg.tap("#queue li:nth-child(4) button[title=Remove]")
        check("tap removes an item", (await queue_rows(pg))[2:] == ["Four"], str(await queue_rows(pg)))
        calls_before = len(kodi.calls)
        await pg.locator("#progress").scroll_into_view_if_needed()
        box = await pg.locator("#progress").bounding_box()
        await pg.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] - 12)
        await pg.wait_for_timeout(300)
        check("a tap just above the thin progress bar seeks", "Player.Seek" in kodi.calls[calls_before:])

        # Notch and system bars: nothing lies under them at either end of the page
        cdp = await context.new_cdp_session(pg)
        await cdp.send("Emulation.setSafeAreaInsetsOverride", {"insets": insets})
        await pg.wait_for_timeout(200)
        await pg.evaluate("() => scrollTo(0, 0)")
        top = await pg.evaluate("() => document.querySelector('#root').firstElementChild.getBoundingClientRect().toJSON()")
        check("content starts below the status bar", top["top"] >= insets["top"], str(top))
        check("content stays clear of the sides",
              top["left"] >= insets["left"] and top["right"] <= 390 - insets["right"], str(top))
        SHOTS.mkdir(exist_ok=True)
        await pg.screenshot(path=str(SHOTS / "phone.png"), full_page=True)
        await pg.evaluate("() => scrollTo(0, document.documentElement.scrollHeight)")
        bottom, height = await pg.evaluate(
            "() => [document.querySelector('#root').lastElementChild.getBoundingClientRect().bottom, innerHeight]")
        check("content ends above the navigation bar", bottom <= height - insets["bottom"], f"{bottom} of {height}")
        found = await a11y_violations(pg)
        check("no accessibility violations on a phone", not (found.keys() - KNOWN_A11Y_VIOLATIONS), str(found))
        check("no page errors", not errors, "; ".join(errors))
        await context.close()


async def test_android_bridge(browser):
    """The page's side of the bridge to the Android app, with a stand-in for the object the app injects."""
    kodi = MockKodi()
    context = await browser.new_context()
    await context.add_init_script(
        "window.kodiAndroid = { sent: [], onmessage: null, postMessage(m) { this.sent.push(JSON.parse(m)); } }")
    pg = await context.new_page()
    sent = "() => kodiAndroid.sent.at(-1)"
    press = "key => kodiAndroid.onmessage({ data: key })"
    async with kodi.serve():
        await pg.goto(PAGE)
        check("reports not connected at the start", await pg.evaluate(sent) == {"type": "status", "connected": False})
        await connect(pg)
        check("reports the connection", await pg.evaluate(sent) == {"type": "status", "connected": True})
        await pg.evaluate(press, "volumeUp")
        await pg.wait_for_timeout(200)
        check("volume up key", kodi.volume == 45, str(kodi.volume))
        await pg.evaluate(press, "volumeDown")
        await pg.wait_for_timeout(200)
        check("volume down key", kodi.volume == 40, str(kodi.volume))
        await pg.evaluate(press, "somethingElse")
        await pg.wait_for_timeout(200)
        check("other messages are ignored", kodi.calls.count("Application.SetVolume") == 2)
        await pg.click("#connectBtn")
        await pg.wait_for_timeout(300)
        check("reports the disconnect", await pg.evaluate(sent) == {"type": "status", "connected": False})
    await context.close()


async def test_reconnects_when_shown_again(browser):
    """Coming back to the page while it waits for the next retry connects at once."""
    kodi = MockKodi()
    pg = await browser.new_page()
    async with kodi.serve():
        await connect(pg)
    await pg.wait_for_timeout(300)
    check("lost connection is noticed", "Retrying" in await pg.text_content("#statusText"))
    async with kodi.serve():
        await pg.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
        await pg.wait_for_timeout(700)      # the automatic retry would take 5 s
        check("reconnects at once", "Connected" in await pg.text_content("#statusText"))
        await pg.close()


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for test in (test_connect_and_controls, test_typing_does_not_use_partial_address, test_queue,
                     test_queue_background_refresh, test_disconnect_and_reconnect, test_accessibility,
                     test_phone, test_android_bridge, test_reconnects_when_shown_again):
            print(f"\n{test.__name__}")
            await test(browser)
        await browser.close()
    print(f"\n{'FAILED: ' + ', '.join(failures) if failures else 'All checks passed.'}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    # Always test the current sources, not an old build
    subprocess.run(["npm", "run", "--silent", "build"], cwd=ROOT, check=True)
    asyncio.run(main())
