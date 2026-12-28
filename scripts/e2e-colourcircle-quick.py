"""Verify the touch colour-circle: hold over the teal clothing in Warm ivory mode;
inside the circle the words should turn teal (original colour), outside stay sepia."""
import os
from playwright.sync_api import sync_playwright

PHOTO = "/tmp/plain.png"
assert os.path.exists(PHOTO), "run e2e-studio.py first to create the test photo"
with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                              reduced_motion="reduce")
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto("http://localhost:3000", wait_until="domcontentloaded")
    page.set_input_files("#photo-input", PHOTO)
    page.wait_for_selector("canvas[aria-label^='Crop your photo']", timeout=30000)
    page.get_by_role("button", name="Use this photo").click()
    page.wait_for_selector("text=times over", timeout=180000)
    page.wait_for_selector("text=Touch and hold the photo", timeout=30000)
    stage = page.locator("div[role='img']").first
    stage.scroll_into_view_if_needed()
    page.wait_for_timeout(600)
    page.screenshot(path="/home/user/test-output/60-colourcircle-before.png")
    box = stage.bounding_box()
    # clothing area: centre-low in the crop
    page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.78)
    page.mouse.down()
    page.wait_for_timeout(1200)
    page.screenshot(path="/home/user/test-output/61-colourcircle-hold.png")
    print("stage text while holding:", " ".join(stage.evaluate("el => el.textContent").split())[:120])
    page.mouse.up()
    page.wait_for_timeout(800)
    print("errors:", errs[:4] if errs else "none")
    browser.close()
