"""Hover test: plain mouse-move (nothing pressed) over the finished portrait
must highlight the word under the cursor — glowing pill in canvas + readable
phrase/language chip — follow to a new word, and clear on leave/release.
Also re-checks press-and-hold still works afterwards."""
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = "/home/user/test-output"
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, has_touch=False,
                              reduced_motion="reduce")
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(BASE, wait_until="domcontentloaded")
    page.wait_for_selector("#studio canvas", timeout=180000)
    page.wait_for_selector("text=Touch and hold the photo", timeout=30000)
    stage = page.locator("div[role='img']").first
    stage.scroll_into_view_if_needed()
    page.wait_for_timeout(600)
    box = stage.bounding_box()
    print("stage box:", box)
    assert box and box["width"] > 100

    # 1) hover (no button) over centre
    page.mouse.move(box["x"] + box["width"] * 0.50, box["y"] + box["height"] * 0.42)
    page.wait_for_timeout(700)
    t1 = " ".join(stage.evaluate("el => el.textContent").split())
    print("hover1 text:", t1[:220])
    page.screenshot(path=f"{OUT}/80-hover-centre.png")
    stage_shot = stage.screenshot(path=f"{OUT}/80-hover-centre-stage.png")

    # 2) move a bit — a different word should highlight (chip text changes or stays a valid chip)
    page.mouse.move(box["x"] + box["width"] * 0.30, box["y"] + box["height"] * 0.62)
    page.wait_for_timeout(700)
    t2 = " ".join(stage.evaluate("el => el.textContent").split())
    print("hover2 text:", t2[:220])
    page.screenshot(path=f"{OUT}/81-hover-second.png")
    stage.screenshot(path=f"{OUT}/81-hover-second-stage.png")

    # 3) move near top — chip should flip below the cell instead of clipping
    page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.05)
    page.wait_for_timeout(700)
    t3 = " ".join(stage.evaluate("el => el.textContent").split())
    print("hover-top text:", t3[:220])
    stage.screenshot(path=f"{OUT}/82-hover-top-stage.png")

    # 4) leave the stage — highlight chip should disappear
    page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] - 60)
    page.wait_for_timeout(700)
    t4 = " ".join(stage.evaluate("el => el.textContent").split())
    print("after-leave text:", t4[:220])
    stage.screenshot(path=f"{OUT}/83-hover-cleared-stage.png")

    # 5) press-and-hold regression: zoom label + 2x, hover chip must NOT show
    stage.scroll_into_view_if_needed()
    page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.45)
    page.wait_for_timeout(400)
    page.mouse.down()
    page.wait_for_timeout(1000)
    t5 = " ".join(stage.evaluate("el => el.textContent").split())
    print("holding text:", t5[:220])
    stage.screenshot(path=f"{OUT}/84-hold-after-hover-stage.png")
    page.mouse.up()
    page.wait_for_timeout(900)

    # 6) hover again after release works
    page.mouse.move(box["x"] + box["width"] * 0.55, box["y"] + box["height"] * 0.5)
    page.wait_for_timeout(600)
    t6 = " ".join(stage.evaluate("el => el.textContent").split())
    print("hover-after-hold text:", t6[:220])

    ctx.close()
    browser.close()
print("JS errors:", errors[:5] if errors else "none")
