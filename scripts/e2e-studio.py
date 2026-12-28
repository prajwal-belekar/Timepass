"""Studio spec test: dark layout (mobile + desktop), sample typing, crop screen,
15s animation beats + captions, touch-hold 2x zoom with language label,
ending-caption edit, Warm ivory/Full colour switch, download, play again,
choose another, reduced motion. Screenshots in test-output/40…"""
import os, re
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = "/home/user/test-output"
PHOTO = "/tmp/plain.png"
os.makedirs(OUT, exist_ok=True)
errors = []
LANG_NAMES = ["English", "Hindi", "Marathi", "Tamil", "Telugu", "Bengali", "Malayalam", "Kannada",
              "Gujarati", "Punjabi", "Urdu", "Arabic", "Chinese", "Japanese", "Korean", "Spanish",
              "French", "German", "Italian", "Russian", "Thai", "Swahili", "Zulu", "Amharic", "Persian"]

def ensure_photo():
    if os.path.exists(PHOTO):
        return
    from PIL import Image, ImageDraw
    img = Image.new("RGB", (1000, 1333), (233, 180, 76))
    d = ImageDraw.Draw(img)
    d.ellipse([170, 100, 830, 760], fill=(194, 65, 12))
    d.ellipse([290, 220, 710, 740], fill=(185, 119, 71))
    d.pieslice([280, 170, 720, 520], 180, 360, fill=(34, 22, 16))
    d.ellipse([390, 430, 435, 485], fill=(20, 12, 8))
    d.ellipse([565, 430, 610, 485], fill=(20, 12, 8))
    d.arc([430, 520, 570, 640], 10, 170, fill=(124, 45, 62), width=14)
    d.polygon([(150, 1333), (260, 860), (740, 860), (850, 1333)], fill=(29, 107, 90))
    img.save(PHOTO)

def watch(page):
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("console", lambda m: errors.append(f"console.error: {m.text}") if m.type == "error" else None)

ensure_photo()
with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                              user_agent="Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36")
    page = ctx.new_page(); watch(page)
    page.goto(BASE, wait_until="domcontentloaded")
    page.wait_for_selector("#studio canvas", timeout=180000)
    page.wait_for_timeout(900)
    page.screenshot(path=f"{OUT}/40-typing-sample.png")
    body = page.locator("body").inner_text()
    print("headline ok:", "sixty languages deep" in body, "| choose btn:", "Choose a photo" in body)

    # desktop layout from the same live sample animation
    page.set_viewport_size({"width": 1280, "height": 800})
    page.wait_for_timeout(700)
    page.screenshot(path=f"{OUT}/41-desktop-layout.png")
    print("desktop layout screenshot taken")
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(500)

    # ----- crop screen -----
    page.set_input_files("#photo-input", PHOTO)
    page.wait_for_selector("canvas[aria-label^='Crop your photo']", timeout=30000)
    page.wait_for_timeout(600)
    page.screenshot(path=f"{OUT}/42-crop.png")
    print("crop: Use this photo =", page.get_by_role("button", name="Use this photo").count(),
          "| Cancel =", page.get_by_role("button", name="Cancel").count(),
          "| slider =", page.locator("input[type=range]").count())

    # ----- user portrait animation -----
    page.get_by_role("button", name="Use this photo").click()
    page.wait_for_selector("text=times over", timeout=180000)
    heading = page.locator("text=times over").first.inner_text()
    print("preview heading:", heading.replace("\n", " "))
    page.wait_for_timeout(1000)
    page.screenshot(path=f"{OUT}/43-typing.png")
    page.wait_for_selector("text=[CAPTION 1]", timeout=25000)
    page.wait_for_timeout(1500)
    page.screenshot(path=f"{OUT}/44-wall-caption1.png")
    print("caption1 shown (wall beat)")
    page.wait_for_selector("text=[CAPTION 2]", timeout=25000)
    page.wait_for_timeout(1500)
    page.screenshot(path=f"{OUT}/45-emerge-caption2.png")
    print("caption2 shown (emerge beat); hint present:", "Touch and hold the photo" in page.locator("body").inner_text())
    page.wait_for_selector("text=phrases • Touch and hold the photo", timeout=25000)
    page.wait_for_timeout(400)
    page.screenshot(path=f"{OUT}/46-final.png")
    print("final hint+count:", page.locator("text=phrases • Touch and hold the photo").first.inner_text()[:60])

    # ----- press & hold: 2x zoom + colour circle + language label -----
    stage = page.locator("div[role='img']").first
    box = stage.bounding_box()
    page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.45)
    page.mouse.down()
    page.wait_for_timeout(1100)
    page.screenshot(path=f"{OUT}/47-zoom2x.png")
    stage_text = stage.inner_text()
    found = [n for n in LANG_NAMES if n in stage_text]
    print("language label during hold:", found[:3])
    page.mouse.move(box["x"] + box["width"] * 0.35, box["y"] + box["height"] * 0.4)
    page.wait_for_timeout(600)
    page.screenshot(path=f"{OUT}/48-zoom-follow.png")
    page.mouse.up()
    page.wait_for_timeout(1100)
    page.screenshot(path=f"{OUT}/49-zoom-out.png")

    # ----- ending caption edit -----
    page.fill("#ending-caption", "Forever, in sixty languages")
    page.wait_for_timeout(500)
    page.screenshot(path=f"{OUT}/50-caption-edited.png")
    print("edited caption visible:", page.locator("text=Forever, in sixty languages").count() > 0)

    # ----- look switch (same layout/count, animation replays) -----
    page.get_by_role("button", name="Full colour").click()
    page.wait_for_function("() => document.querySelector('button[aria-pressed=\"true\"]')?.textContent.includes('Full colour')")
    page.wait_for_timeout(2800)
    page.screenshot(path=f"{OUT}/51-fullcolour.png")
    heading2 = page.locator("text=times over").first.inner_text()
    print("count unchanged after look switch:", heading == heading2, "|", heading2.replace("\n", " "))

    # ----- download -----
    with page.expect_download(timeout=30000) as dl:
        page.get_by_role("button", name="Download image").click()
    download = dl.value
    print("download:", download.suggested_filename)
    path = download.path()
    print("download size KB:", round(os.path.getsize(path) / 1024) if path else "no path")

    # ----- play again -----
    page.get_by_role("button", name=re.compile(r"Play again")).click()
    page.wait_for_timeout(1000)
    page.screenshot(path=f"{OUT}/52-playagain.png")

    # ----- choose another photo -> crop screen again -----
    with page.expect_file_chooser(timeout=15000) as fc:
        page.get_by_role("button", name="Choose another photo").click()
    chooser = fc.value
    chooser.set_files(PHOTO)
    page.wait_for_selector("canvas[aria-label^='Crop your photo']", timeout=30000)
    page.wait_for_timeout(500)
    page.screenshot(path=f"{OUT}/53-choose-another.png")
    print("choose another -> crop screen ok")
    ctx.close()

    # ----- reduced motion: finished portrait directly -----
    ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                               reduced_motion="reduce")
    page2 = ctx2.new_page(); watch(page2)
    page2.goto(BASE, wait_until="domcontentloaded")
    page2.wait_for_selector("#studio canvas", timeout=180000)
    page2.wait_for_timeout(1200)
    page2.screenshot(path=f"{OUT}/54-reduced-motion.png")
    print("reduced-motion final hint visible:", page2.locator("text=Touch and hold the photo").count() > 0)
    ctx2.close()
    browser.close()

print("JS errors:", errors[:8] if errors else "none")
