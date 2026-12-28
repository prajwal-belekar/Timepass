"""Repro: hover on a USER-GENERATED portrait (A: desktop mouse after full
animation; B: mobile finger tap + drag)."""
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = "/home/user/test-output"
PHOTO = "/tmp/plain.png"
errors = []

def stage_text(page):
    st = page.locator("div[role='img']").first
    return " ".join(st.evaluate("el => el.textContent").split())

with sync_playwright() as p:
    browser = p.chromium.launch()

    # ---------- A: desktop mouse hover on generated portrait, full animation ----------
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE, wait_until="domcontentloaded")
    page.set_input_files("#photo-input", PHOTO)
    page.wait_for_selector("canvas[aria-label^='Crop your photo']", timeout=30000)
    page.get_by_role("button", name="Use this photo").click()
    page.wait_for_selector("text=times over", timeout=180000)  # preview + animation starts
    # wait for animation to COMPLETE (Replay button appears at completion)
    page.wait_for_selector("button[aria-label='Replay animation']", timeout=60000)
    page.wait_for_timeout(3600)  # ensure settle past 15s total
    stage = page.locator("div[role='img']").first
    stage.scroll_into_view_if_needed()
    page.wait_for_timeout(500)
    box = stage.bounding_box()
    print("A stage box:", box)
    # real cursor travel in steps
    page.mouse.move(box["x"] + 40, box["y"] + 40)
    page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.45, steps=20)
    page.wait_for_timeout(800)
    print("A hover text:", stage_text(page)[:240])
    stage.screenshot(path=f"{OUT}/90-user-hover-desktop.png")
    page.mouse.move(box["x"] + box["width"] * 0.35, box["y"] + box["height"] * 0.65, steps=20)
    page.wait_for_timeout(800)
    print("A hover2 text:", stage_text(page)[:240])
    stage.screenshot(path=f"{OUT}/90-user-hover-desktop2.png")
    ctx.close()

    # ---------- B: mobile finger tap + drag (reduced-motion for speed; same final stage) ----------
    ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True,
                               has_touch=True, reduced_motion="reduce")
    page2 = ctx2.new_page()
    page2.on("pageerror", lambda e: errors.append(str(e)))
    page2.goto(BASE, wait_until="domcontentloaded")
    page2.set_input_files("#photo-input", PHOTO)
    page2.wait_for_selector("canvas[aria-label^='Crop your photo']", timeout=30000)
    page2.get_by_role("button", name="Use this photo").click()
    page2.wait_for_selector("text=times over", timeout=180000)
    stage2 = page2.locator("div[role='img']").first
    stage2.scroll_into_view_if_needed()
    page2.wait_for_timeout(600)
    box2 = stage2.bounding_box()
    print("B stage box:", box2)
    tx, ty = box2["x"] + box2["width"] * 0.5, box2["y"] + box2["height"] * 0.45
    # tap (short touch)
    page2.touchscreen.tap(tx, ty)
    page2.wait_for_timeout(900)
    print("B after-tap text:", stage_text(page2)[:240])
    stage2.screenshot(path=f"{OUT}/91-user-tap-mobile.png")
    # touch drag via CDP: start, move slowly, screenshot WHILE finger down, then end
    cdp = ctx2.new_cdp_session(page2)
    def touch(typ, x, y):
        pts = [] if typ == "touchEnd" else [{"x": x, "y": y, "id": 1}]
        cdp.send("Input.dispatchTouchEvent", {"type": typ, "touchPoints": pts})
    touch("touchStart", tx, ty)
    page2.wait_for_timeout(500)
    touch("touchMove", tx - 40, ty + 50)
    page2.wait_for_timeout(700)
    print("B while-dragging text:", stage_text(page2)[:240])
    stage2.screenshot(path=f"{OUT}/92-user-drag-mobile.png")
    touch("touchEnd", tx - 40, ty + 50)
    page2.wait_for_timeout(900)
    print("B after-drag text:", stage_text(page2)[:240])
    stage2.screenshot(path=f"{OUT}/93-user-afterdrag-mobile.png")
    ctx2.close()
    browser.close()
print("JS errors:", errors[:5] if errors else "none")
