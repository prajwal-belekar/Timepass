"""Verify: (1) colour arrives WITH alignment during the fill beat (top rows already
photo-coloured while lower rows still shrinking in), (2) brighter final portrait."""
import os
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = "/home/user/test-output"
PHOTO = "/tmp/plain.png"
assert os.path.exists(PHOTO)
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE, wait_until="domcontentloaded")
    page.set_input_files("#photo-input", PHOTO)
    page.wait_for_selector("canvas[aria-label^='Crop your photo']", timeout=30000)
    page.get_by_role("button", name="Use this photo").click()
    page.wait_for_selector("text=times over", timeout=180000)
    stage = page.locator("div[role='img']").first

    page.wait_for_selector("text=[CAPTION 1]", timeout=25000)  # fill beat starts ~6s
    page.wait_for_timeout(1800)  # ~7.8s: top rows settled+coloured, bottom still filling
    stage.scroll_into_view_if_needed(); page.wait_for_timeout(300)
    page.screenshot(path=f"{OUT}/70-simultaneous-fill.png")
    print("mid-fill screenshot (colour WITH alignment) taken")

    page.wait_for_selector("text=[CAPTION 2]", timeout=25000)  # from 9s
    page.wait_for_timeout(1600)
    stage.scroll_into_view_if_needed(); page.wait_for_timeout(300)
    page.screenshot(path=f"{OUT}/71-simultaneous-fill2.png")
    print("later-fill screenshot taken")

    page.wait_for_selector("text=phrases • Touch and hold the photo", timeout=25000)  # complete ~12s
    stage.scroll_into_view_if_needed(); page.wait_for_timeout(400)
    page.screenshot(path=f"{OUT}/72-final-brighter.png")
    print("final pill:", page.locator("text=phrases • Touch and hold the photo").first.inner_text()[:50])
    ctx.close()

    # reduced-motion sample final (visibility of the brighter ivory render)
    ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                               reduced_motion="reduce")
    page2 = ctx2.new_page()
    page2.on("pageerror", lambda e: errors.append(str(e)))
    page2.goto(BASE, wait_until="domcontentloaded")
    page2.wait_for_selector("#studio canvas", timeout=180000)
    page2.wait_for_selector("text=Touch and hold the photo", timeout=30000)
    stage2 = page2.locator("div[role='img']").first
    stage2.scroll_into_view_if_needed(); page2.wait_for_timeout(500)
    page2.screenshot(path=f"{OUT}/73-reduced-brighter.png")
    print("reduced final screenshot taken")
    ctx2.close()
    browser.close()
print("JS errors:", errors[:5] if errors else "none")
