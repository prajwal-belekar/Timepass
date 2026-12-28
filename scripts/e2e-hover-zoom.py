"""Hover highlight + zoom functions:
A desktop (reduced-motion sample for speed): mouse hover -> clean highlight pill; wheel zoom toward cursor (badge); + button; double-click
toggle/reset; 1x reset button; page still scrollable at 1x wheel-out.
B mobile tap: highlight persists (same flow as before)."""
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = "/home/user/test-output"
errors = []

def stage_text(page):
    st = page.locator("div[role='img']").first
    return " ".join(st.evaluate("el => el.textContent").split())

with sync_playwright() as p:
    browser = p.chromium.launch()

    # ---------- A desktop ----------
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(BASE, wait_until="domcontentloaded")
    page.wait_for_selector("#studio canvas", timeout=180000)
    page.wait_for_selector("text=Touch and hold the photo", timeout=30000)
    page.wait_for_selector("button[aria-label='Replay animation']", timeout=60000)
    stage = page.locator("div[role='img']").first
    stage.scroll_into_view_if_needed()
    page.wait_for_timeout(4000)  # animate fully (no reduced motion here)
    stage.scroll_into_view_if_needed()
    page.wait_for_timeout(500)
    box = stage.bounding_box()
    print("A box:", box)
    cx, cy = box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.45

    # hover: clean highlight pill around the word
    page.mouse.move(box["x"] + 30, box["y"] + 30)
    page.mouse.move(cx, cy, steps=24)
    page.wait_for_timeout(1100)
    print("A hover text:", stage_text(page)[:200])
    stage.screenshot(path=f"{OUT}/95-hover-clean.png")

    # wheel zoom in toward cursor
    page.mouse.move(cx, cy)
    page.mouse.wheel(0, -700)
    page.wait_for_timeout(900)
    print("A wheel-in text:", stage_text(page)[:200])
    stage.screenshot(path=f"{OUT}/96-wheel-zoom.png")

    # wheel zoom back out fully -> badge should disappear
    page.mouse.wheel(0, 1400)
    page.wait_for_timeout(900)
    print("A wheel-out text:", stage_text(page)[:200])
    stage.screenshot(path=f"{OUT}/97-wheel-out.png")

    # + button (click) then screenshot w/ badge; then dblclick resets (zoom>1.15 -> 1x)
    page.get_by_role("button", name="Zoom in").first.click()
    page.wait_for_timeout(800)
    print("A plus-btn text:", stage_text(page)[:200])
    stage.screenshot(path=f"{OUT}/98-plus-button.png")
    page.mouse.move(cx, cy)
    # double-click via locator
    stage.dblclick(position={"x": box["width"] * 0.5, "y": box["height"] * 0.45}, timeout=8000)
    page.wait_for_timeout(900)
    print("A dblclick-reset text:", stage_text(page)[:200])
    stage.screenshot(path=f"{OUT}/99-dblclick-reset.png")

    # double-click again -> zoom 2.2x at point, then 1x reset button appears; click it
    stage.dblclick(position={"x": box["width"] * 0.5, "y": box["height"] * 0.45}, timeout=8000)
    page.wait_for_timeout(900)
    print("A dblclick-zoom text:", stage_text(page)[:200])
    stage.screenshot(path=f"{OUT}/100-dblclick-zoom.png")
    rst = page.get_by_role("button", name="Reset zoom")
    print("A reset button count:", rst.count())
    if rst.count():
        rst.first.click()
        page.wait_for_timeout(800)
        print("A after-reset text:", stage_text(page)[:200])
    ctx.close()

    # ---------- B mobile tap (reduced for speed) ----------
    ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True,
                               has_touch=True, reduced_motion="reduce")
    page2 = ctx2.new_page()
    page2.on("pageerror", lambda e: errors.append(str(e)))
    page2.goto(BASE, wait_until="domcontentloaded")
    page2.wait_for_selector("#studio canvas", timeout=180000)
    page2.wait_for_selector("text=Touch and hold the photo", timeout=30000)
    stage2 = page2.locator("div[role='img']").first
    stage2.scroll_into_view_if_needed()
    page2.wait_for_timeout(600)
    box2 = stage2.bounding_box()
    page2.touchscreen.tap(box2["x"] + box2["width"] * 0.5, box2["y"] + box2["height"] * 0.45)
    page2.wait_for_timeout(800)
    print("B tap text:", stage_text(page2)[:200])
    stage2.screenshot(path=f"{OUT}/101-tap-mobile.png")
    # zoom buttons visible on mobile at stageUi 3
    zin = page2.get_by_role("button", name="Zoom in")
    print("B zoom-in button count:", zin.count())
    if zin.count():
        zin.first.click()
        page2.wait_for_timeout(700)
        print("B after + tap text:", stage_text(page2)[:200])
        stage2.screenshot(path=f"{OUT}/102-mobile-plus.png")
    ctx2.close()
    browser.close()
print("JS errors:", errors[:5] if errors else "none")
