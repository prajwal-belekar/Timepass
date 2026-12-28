"""Cinematic particle text: capture forming / stable / disintegrating phases,
custom phrase replay, and a mobile viewport."""
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = "/home/user/test-output"
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch()

    # ---------- desktop ----------
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(f"{BASE}/cinematic", wait_until="domcontentloaded")
    page.wait_for_selector("canvas", timeout=60000)
    page.wait_for_timeout(1900)
    page.screenshot(path=f"{OUT}/120-cinematic-forming.png")
    print("phase@forming:", page.locator("text=Particles converging").count())

    page.wait_for_selector("text=Stable — readable", timeout=30000)
    page.wait_for_timeout(500)
    page.screenshot(path=f"{OUT}/121-cinematic-stable.png")
    print("stable ok")

    page.wait_for_selector("text=Disintegrating", timeout=30000)
    page.wait_for_timeout(1500)
    page.screenshot(path=f"{OUT}/122-cinematic-disintegrate.png")
    print("disintegrating ok")

    # custom phrase
    page.wait_for_selector("text=Almost invisible", timeout=30000)
    page.fill("input[aria-label='Text to project as particles']", "HELLO WORLD")
    page.get_by_role("button", name="Replay").click()
    page.wait_for_selector("text=Stable — readable", timeout=30000)
    page.wait_for_timeout(600)
    page.screenshot(path=f"{OUT}/123-cinematic-custom.png")
    print("custom ok")
    ctx.close()

    # ---------- mobile ----------
    ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    page2 = ctx2.new_page()
    page2.on("pageerror", lambda e: errors.append(str(e)))
    page2.goto(f"{BASE}/cinematic", wait_until="domcontentloaded")
    page2.wait_for_selector("canvas", timeout=60000)
    page2.wait_for_selector("text=Stable — readable", timeout=30000)
    page2.wait_for_timeout(500)
    page2.screenshot(path=f"{OUT}/124-cinematic-mobile.png")
    print("mobile ok")
    ctx2.close()
    browser.close()
print("JS errors:", errors[:6] if errors else "none")
