"""Click-to-zoom (reference style): plain click toggles persistent 3x zoom
at the clicked word with dark pill label; click again resets. Press-and-hold
is now 3x with a dark language pill. Mobile tap highlight regression."""
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = "/home/user/test-output"
errors = []

def stage_text(page):
    st = page.locator("div[role='img']").first
    return " ".join(st.evaluate("el => el.textContent").split())

with sync_playwright() as p:
    browser = p.chromium.launch()

    # ---------- desktop (reduced-motion sample: final portrait at once) ----------
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(BASE, wait_until="domcontentloaded")
    page.wait_for_selector("#studio canvas", timeout=180000)
    page.wait_for_selector("button[aria-label='Replay animation']", timeout=60000)
    stage = page.locator("div[role='img']").first
    stage.scroll_into_view_if_needed()
    page.wait_for_timeout(600)
    box = stage.bounding_box()
    cx, cy = box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.45
    print("box:", box)

    # hover first (dark chip + pill)
    page.mouse.move(cx, cy, steps=16)
    page.wait_for_timeout(600)
    print("hover:", stage_text(page)[:200])
    stage.screenshot(path=f"{OUT}/110-hover-darkchip.png")

    # plain click -> persistent 3x zoom at that word
    page.mouse.click(cx, cy)
    page.wait_for_timeout(1000)
    print("after click:", stage_text(page)[:200])
    stage.screenshot(path=f"{OUT}/111-click-zoom.png")

    # click again (same screen point) -> reset to 1x
    page.mouse.click(cx, cy)
    page.wait_for_timeout(1000)
    print("after 2nd click:", stage_text(page)[:200])
    stage.screenshot(path=f"{OUT}/112-click-reset.png")

    # press-and-hold -> 3x + dark language pill, release -> back to 1x + hover chip
    page.mouse.move(cx, cy)
    page.mouse.down()
    page.wait_for_timeout(1300)
    print("holding:", stage_text(page)[:200])
    stage.screenshot(path=f"{OUT}/113-hold-3x.png")
    page.mouse.up()
    page.wait_for_timeout(900)
    print("after release:", stage_text(page)[:200])
    ctx.close()

    # ---------- mobile tap regression ----------
    ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True,
                               has_touch=True, reduced_motion="reduce")
    page2 = ctx2.new_page()
    page2.on("pageerror", lambda e: errors.append(str(e)))
    page2.goto(BASE, wait_until="domcontentloaded")
    page2.wait_for_selector("#studio canvas", timeout=180000)
    page2.wait_for_selector("button[aria-label='Replay animation']", timeout=60000)
    stage2 = page2.locator("div[role='img']").first
    stage2.scroll_into_view_if_needed()
    page2.wait_for_timeout(600)
    box2 = stage2.bounding_box()
    page2.touchscreen.tap(box2["x"] + box2["width"] * 0.5, box2["y"] + box2["height"] * 0.45)
    page2.wait_for_timeout(800)
    print("mobile tap:", stage_text(page2)[:200])
    stage2.screenshot(path=f"{OUT}/114-mobile-tap-darkchip.png")
    ctx2.close()
    browser.close()
print("JS errors:", errors[:5] if errors else "none")
