"""Fallback check: launch Chromium with WebGL DISABLED -> the Canvas-2D twin
renderer must still form readable particle text. Also checks the studio
entry button exists on the home page."""
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = "/home/user/test-output"
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch(args=["--disable-webgl", "--disable-webgl2"])
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    # studio entry button present on home
    page.goto(BASE, wait_until="domcontentloaded")
    btn = page.get_by_role("link", name="Watch cinematic particle text")
    print("studio entry button count:", btn.count())
    if btn.count():
        btn.first.click()
    else:
        page.goto(f"{BASE}/cinematic", wait_until="domcontentloaded")

    page.wait_for_selector("canvas", timeout=60000)
    probe = page.evaluate("""() => {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    }""")
    print("webgl available in this browser:", probe)
    page.wait_for_selector("text=Stable — readable", timeout=40000)
    page.wait_for_timeout(600)
    page.screenshot(path=f"{OUT}/125-cinematic-fallback-stable.png")
    print("fallback stable ok")
    page.wait_for_selector("text=Disintegrating", timeout=30000)
    page.wait_for_timeout(1600)
    page.screenshot(path=f"{OUT}/126-cinematic-fallback-dis.png")
    print("fallback disintegrating ok")
    ctx.close()
    browser.close()
print("JS errors:", errors[:6] if errors else "none")
