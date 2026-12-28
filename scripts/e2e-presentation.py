"""Frameless presentation check: generated portrait (and sample) sit without
the bordered box — glow + soft shadow instead; no horizontal overflow."""
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = "/home/user/test-output"
PHOTO = "/tmp/plain.png"
errors = []

def overflow(page):
    return page.evaluate("""() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    })""")

with sync_playwright() as p:
    browser = p.chromium.launch()

    # desktop: sample first, then a generated portrait (reduced motion = instant final)
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(BASE, wait_until="domcontentloaded")
    page.wait_for_selector("#studio canvas", timeout=180000)
    page.wait_for_selector("button[aria-label='Replay animation']", timeout=60000)
    page.wait_for_timeout(600)
    page.screenshot(path=f"{OUT}/130-presentation-sample.png")
    print("desktop sample overflow:", overflow(page))

    page.set_input_files("#photo-input", PHOTO)
    page.wait_for_selector("canvas[aria-label^='Crop your photo']", timeout=30000)
    page.wait_for_timeout(500)
    page.screenshot(path=f"{OUT}/131-presentation-crop.png")
    page.get_by_role("button", name="Use this photo").click()
    page.wait_for_selector("text=times over", timeout=180000)
    page.wait_for_selector("button[aria-label='Replay animation']", timeout=60000)
    page.wait_for_timeout(700)
    page.screenshot(path=f"{OUT}/132-presentation-user-desktop.png")
    print("desktop user overflow:", overflow(page))
    ctx.close()

    # mobile generated portrait
    ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True,
                               has_touch=True, reduced_motion="reduce")
    page2 = ctx2.new_page()
    page2.on("pageerror", lambda e: errors.append(str(e)))
    page2.goto(BASE, wait_until="domcontentloaded")
    page2.set_input_files("#photo-input", PHOTO)
    page2.wait_for_selector("canvas[aria-label^='Crop your photo']", timeout=30000)
    page2.get_by_role("button", name="Use this photo").click()
    page2.wait_for_selector("text=times over", timeout=180000)
    page2.wait_for_selector("button[aria-label='Replay animation']", timeout=60000)
    stage2 = page2.locator("div[role='img']").first
    stage2.scroll_into_view_if_needed()
    page2.wait_for_timeout(700)
    page2.screenshot(path=f"{OUT}/133-presentation-user-mobile.png")
    print("mobile user overflow:", overflow(page2))
    ctx2.close()
    browser.close()
print("JS errors:", errors[:5] if errors else "none")
