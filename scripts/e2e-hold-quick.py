"""Quick retest: press-and-hold on a reduced-motion (already final) sample,
with the stage scrolled into view. Checks 2x zoom + colour circle + language label."""
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                              reduced_motion="reduce")
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto("http://localhost:3000", wait_until="domcontentloaded")
    page.wait_for_selector("#studio canvas", timeout=180000)
    page.wait_for_selector("text=Touch and hold the photo", timeout=30000)
    stage = page.locator("div[role='img']").first
    stage.scroll_into_view_if_needed()
    page.wait_for_timeout(600)
    page.screenshot(path="/home/user/test-output/55-final-inview.png")
    box = stage.bounding_box()
    print("stage box:", box)
    page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.45)
    page.mouse.down()
    page.wait_for_timeout(1200)
    page.screenshot(path="/home/user/test-output/56-hold-zoom-label.png")
    text = stage.evaluate("el => el.textContent")
    print("stage textContent while holding:", " ".join(text.split())[:160])
    page.mouse.move(box["x"] + box["width"] * 0.35, box["y"] + box["height"] * 0.4)
    page.wait_for_timeout(700)
    page.screenshot(path="/home/user/test-output/57-hold-follow.png")
    text2 = stage.evaluate("el => el.textContent")
    print("after follow:", " ".join(text2.split())[:160])
    page.mouse.up()
    page.wait_for_timeout(1200)
    page.screenshot(path="/home/user/test-output/58-hold-released.png")
    print("errors:", errs[:4] if errs else "none")
    browser.close()
