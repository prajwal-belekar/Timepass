"""Rotation + PNG test: a sideways EXIF photo must land upright in the cropper; PNG must open too."""
import os
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = "/home/user/test-output"

def portrait(w=1000, h=1333):
    img = Image.new("RGB", (w, h), (233, 180, 76))
    d = ImageDraw.Draw(img)
    d.ellipse([170, 100, 830, 760], fill=(194, 65, 12))
    d.ellipse([290, 220, 710, 740], fill=(185, 119, 71))
    d.pieslice([280, 170, 720, 520], 180, 360, fill=(34, 22, 16))
    d.ellipse([390, 430, 435, 485], fill=(20, 12, 8))
    d.ellipse([565, 430, 610, 485], fill=(20, 12, 8))
    d.arc([430, 520, 570, 640], 10, 170, fill=(124, 45, 62), width=14)
    d.polygon([(150, h), (260, 860), (740, 860), (850, h)], fill=(29, 107, 90))
    return img

upright = portrait()
# Stored sideways (scene rotated 90° CCW in pixels) + EXIF Orientation=6 (rotate 90° CW to display)
sideways = upright.rotate(90, expand=True)  # PIL rotate() positive = counter-clockwise
exif = sideways.getexif()
exif[274] = 6  # Orientation
sideways.save("/tmp/exif-rotated.jpg", exif=exif, quality=90)
upright.save("/tmp/plain.png")
print("wrote /tmp/exif-rotated.jpg (stored", sideways.size, ") and /tmp/plain.png")

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(BASE, wait_until="domcontentloaded")
    page.locator("#maker").scroll_into_view_if_needed()

    page.set_input_files("#photo-input", "/tmp/exif-rotated.jpg")
    page.wait_for_timeout(1800)
    page.screenshot(path=f"{OUT}/10-exif-crop.png")
    print("cropper after EXIF photo: visible =", page.locator("canvas[aria-label^='Crop your photo']").count())
    page.get_by_role("button", name="Cancel").click()
    page.wait_for_timeout(600)

    page.set_input_files("#photo-input", "/tmp/plain.png")
    page.wait_for_timeout(1800)
    page.screenshot(path=f"{OUT}/11-png-crop.png")
    print("cropper after PNG photo: visible =", page.locator("canvas[aria-label^='Crop your photo']").count())
    print("JS errors:", errs[:4] if errs else "none")
    browser.close()
