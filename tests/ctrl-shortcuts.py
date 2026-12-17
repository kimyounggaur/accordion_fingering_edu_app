"""Regression checks for low-note keyboard shortcuts.

Build with `npm run build`, serve `dist` on localhost, then run e.g.:
  CHROMIUM=/path/to/chromium python3 tests/ctrl-shortcuts.py http://127.0.0.1:8791/

Playwright uses browser automation to deliver keyboard events to the page. These
checks exercise JavaScript event cancellation and app behavior, but cannot prove
that physical browser/OS shortcuts will be forwarded to a web page.
"""
import os
import sys
from playwright.sync_api import sync_playwright


base = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8791/"
chromium = os.environ.get("CHROMIUM") or None
args = [
    "--no-sandbox", "--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader", "--disable-dev-shm-usage",
]

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=chromium, headless=True, args=args)
    page = browser.new_page(viewport={"width": 1280, "height": 820})
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.goto(base, wait_until="domcontentloaded")
    # Use the same SVG switch provided by the production page so the keyboard
    # test remains independent of WebGL availability.
    page.locator('#r3-mode [data-id="svg"]').click()
    page.evaluate("""() => {
      window.keyboardEvents = [];
      window.addEventListener('keydown', e => window.keyboardEvents.push({
        code: e.code, key: e.key, ctrl: e.ctrlKey, shift: e.shiftKey,
        alt: e.altKey, repeat: e.repeat, cancelable: e.cancelable, prevented: e.defaultPrevented
      }));
    }""")

    def press(combo, code):
        page.evaluate("window.keyboardEvents = []")
        page.keyboard.press(combo)
        event = page.evaluate(
            "code => window.keyboardEvents.findLast(event => event.code === code)", code
        )
        assert event, (combo, "no keydown delivered")
        return event

    # Automatic 8'/16' mode translates low pitches through one-octave-higher
    # physical keys and 16' register. Natural notes retain their spelling.
    for n, note in enumerate(["C", "D", "E", "F", "G", "A", "B"], 1):
        event = press("Control+Digit" + str(n), "Digit" + str(n))
        assert event["cancelable"] and event["prevented"], event
        assert page.locator("#pitch").inner_text() == note + "3"
        assert note + "4" in page.locator("#physical").inner_text()
        assert "16′" in page.locator("#physical").inner_text()
    print("Ctrl+1–7: C3–B3, correct physical keys, canceled keydown")

    # A held key produces repeated keydown events. They must remain canceled
    # without starting the note again. A newly started note rebuilds #digits;
    # repeated events should therefore leave its child list untouched.
    page.keyboard.down("Control")
    page.keyboard.down("Digit1")
    page.wait_for_timeout(80)
    page.evaluate("""() => {
      window.keyboardEvents = [];
      window.digitObserver = new MutationObserver(() => {});
      window.digitObserver.observe(document.querySelector('#digits'), {childList: true, subtree: true});
    }""")
    page.keyboard.down("Digit1")
    check = page.evaluate("""() => ({
      event: window.keyboardEvents.find(e => e.code === 'Digit1'),
      digitUpdates: window.digitObserver.takeRecords().length
    })""")
    assert check["event"]["repeat"] and check["event"]["prevented"], check
    assert check["digitUpdates"] == 0, check
    page.keyboard.up("Digit1")
    page.keyboard.up("Control")
    page.evaluate("window.digitObserver.disconnect()")
    print("Held-key repeat: canceled without retriggering")

    # Shift+number is the existing high-note mode; plain numbers continue to
    # use the selected octave. Do not consume unrelated Ctrl shortcuts.
    event = press("Shift+Digit1", "Digit1")
    assert event["prevented"] and page.locator("#pitch").inner_text() == "C5", event
    page.locator('#oct [data-id="4"]').click()
    event = press("Digit2", "Digit2")
    assert event["prevented"] and page.locator("#pitch").inner_text() == "D4", event
    event = press("Control+Digit8", "Digit8")
    assert event["ctrl"] and not event["prevented"], event
    print("High note, plain note and unrelated Ctrl+8 behavior preserved")

    # App shortcuts are intentionally disabled during editing and while a
    # dialog is open, so normal text editing and dialog behavior are preserved.
    page.evaluate("""() => {
       const el = document.createElement('input'); el.id = 'test-input';
       el.type = 'text'; document.body.append(el); el.focus();
    }""")
    before = page.locator("#pitch").inner_text()
    event = press("Control+Digit1", "Digit1")
    assert event["ctrl"] and not event["prevented"], event
    assert page.locator("#pitch").inner_text() == before
    page.locator("#test-input").evaluate("el => el.remove()")
    page.locator("#settings").click()
    event = press("Control+Digit2", "Digit2")
    assert event["ctrl"] and not event["prevented"], event
    assert page.locator("#pitch").inner_text() == before
    page.locator("#options form button").click()

    # A lesson may reject a note other than its current target, but the handled
    # shortcut should still cancel the corresponding browser default action.
    page.locator("#lesson").select_option("P-C")
    event = press("Control+Digit2", "Digit2")
    assert event["ctrl"] and event["prevented"], event
    assert page.locator("#pitch").inner_text() == "C4"
    assert "다음 목표" in page.locator("#hint").inner_text()
    assert not errors, errors
    print("Text editing, open dialog and lesson behavior preserved")
    browser.close()
