"""
CogniTara Studio 2.7: Pure Monochrome NSIS wizard bitmap & icon generator.

Generates:
  * sidebar.bmp  164x314  - MUI2 Welcome/Finish page panel (pure monochrome obsidian)
  * header.bmp   150x57   - MUI2 inner-page header image (white, matches header bg)
  * Pure black & white monochrome PNG + multi-resolution ICO app icons (when --icons is passed)

All bitmaps are rendered 3x supersampled and downscaled with Lanczos for crisp edges.
"""

from __future__ import annotations

import math
import os
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent
OUT_DIR = HERE / "assets"
PREVIEW_DIR = HERE / "previews"
FONT_DIR = REPO_ROOT / "desktop" / "src" / "renderer" / "fonts"

# Pure monochrome palette
OBSIDIAN = (14, 14, 16)       # #0E0E10
OBSIDIAN_2 = (28, 28, 32)     # #1C1C20
CHARCOAL = (44, 44, 48)       # #2C2C30
STONE = (150, 147, 141)       # #96938D
SILVER = (208, 206, 201)      # #D0CEC9
INK = (23, 22, 20)            # #171614
WHITE = (255, 255, 255)

SS = 3  # supersampling factor


def font(size: int, weight: int = 400) -> ImageFont.FreeTypeFont:
    var = FONT_DIR / "PlusJakartaSans-Variable.woff2"
    if var.is_file():
        try:
            f = ImageFont.truetype(str(var), size)
            f.set_variation_by_axes([weight])
            return f
        except Exception:
            pass
    for path in (
        "C:/Windows/Fonts/segoeuib.ttf" if weight >= 600 else "C:/Windows/Fonts/segoeui.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if weight >= 600 else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        if os.path.isfile(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def radial_glow(size: tuple[int, int], center: tuple[float, float], radius: float, color: tuple, alpha: float) -> Image.Image:
    w, h = size
    layer = Image.new("RGBA", size, color + (0,))
    mask = Image.new("L", size, 0)
    px = mask.load()
    cx, cy = center
    for y in range(h):
        for x in range(w):
            d = math.hypot(x - cx, y - cy) / radius
            if d < 1:
                px[x, y] = int(255 * alpha * (1 - d) ** 2.2)
    layer.putalpha(mask)
    return layer


def vertical_gradient(size: tuple[int, int], top: tuple, bottom: tuple) -> Image.Image:
    w, h = size
    img = Image.new("RGB", size, top)
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(1, h - 1)
        d.line([(0, y), (w, y)], fill=tuple(int(top[i] * (1 - t) + bottom[i] * t) for i in range(3)))
    return img


def symbol(size: int, star_color=WHITE, c_color=WHITE) -> Image.Image:
    """Render the CogniTara 'C + star' symbol in pure monochrome (viewBox 22..178)."""
    s = size * 4
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    k = s / 156.0

    def P(x, y):
        return ((x - 22) * k, (y - 22) * k)

    cx, cy = P(100, 100)
    r_out, r_in = 72.4 * k, 44.0 * k
    d.pieslice([cx - r_out, cy - r_out, cx + r_out, cy + r_out], 45, 315, fill=c_color)
    d.pieslice([cx - r_in, cy - r_in, cx + r_in, cy + r_in], 0, 360, fill=(0, 0, 0, 0))
    star = [P(108, 74), P(113, 93), P(146, 100), P(113, 107), P(108, 126), P(103, 107), P(90, 100), P(103, 93)]
    d.polygon(star, fill=star_color)
    return img.resize((size, size), Image.Resampling.LANCZOS)


def app_tile(size: int) -> Image.Image:
    """Pure black & white rounded monochrome app tile with white C + star mark."""
    s = size * 4
    tile = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    grad = vertical_gradient((s, s), (32, 32, 36), (12, 12, 14)).convert("RGBA")
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.24), fill=255)
    tile.paste(grad, (0, 0), mask)
    sym = symbol(int(s * 0.62), star_color=WHITE, c_color=WHITE)
    tile.alpha_composite(sym, ((s - sym.width) // 2, (s - sym.height) // 2))
    return tile.resize((size, size), Image.Resampling.LANCZOS)


def generate_monochrome_icons() -> None:
    """Regenerate pure black & white desktop, Tauri setup, and portal icons."""
    master = app_tile(512)
    ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]

    png_targets = [
        REPO_ROOT / "desktop" / "assets" / "cognitara-app-icon.png",
        REPO_ROOT / "desktop" / "setup" / "src-tauri" / "icons" / "icon.png",
        REPO_ROOT / "static" / "images" / "cognitara-app-icon.png",
    ]
    ico_targets = [
        REPO_ROOT / "desktop" / "assets" / "cognitara-favicon.ico",
        REPO_ROOT / "desktop" / "setup" / "src-tauri" / "icons" / "icon.ico",
        REPO_ROOT / "desktop" / "src" / "renderer" / "favicon.ico",
        REPO_ROOT / "static" / "images" / "cognitara-favicon.ico",
        REPO_ROOT / "static" / "images" / "favicon.ico",
        REPO_ROOT / "web" / "public" / "favicon.ico",
    ]
    for target in png_targets:
        target.parent.mkdir(parents=True, exist_ok=True)
        master.save(target, format="PNG")
    for target in ico_targets:
        target.parent.mkdir(parents=True, exist_ok=True)
        master.save(target, format="ICO", sizes=ico_sizes)
    print(f"Generated monochrome icons ({len(png_targets)} PNG, {len(ico_targets)} ICO).")


def generate_sidebar() -> Image.Image:
    W, H = 164 * SS, 314 * SS
    img = vertical_gradient((W, H), OBSIDIAN_2, OBSIDIAN).convert("RGBA")
    img.alpha_composite(radial_glow((W, H), (W * 0.5, H * 0.30), W * 0.95, WHITE, 0.14))
    img.alpha_composite(radial_glow((W, H), (W * 0.95, H * 0.98), W * 0.9, WHITE, 0.06))

    grid = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grid)
    step = 14 * SS
    for x in range(0, W, step):
        gd.line([(x, 0), (x, H)], fill=(255, 255, 255, 14), width=1)
    for y in range(0, H, step):
        gd.line([(0, y), (W, y)], fill=(255, 255, 255, 14), width=1)
    fade = Image.linear_gradient("L").resize((W, H)).point(lambda v: 255 - v)
    grid.putalpha(Image.composite(grid.getchannel("A"), Image.new("L", (W, H), 0), fade))
    img.alpha_composite(grid)

    tile_size = 64 * SS
    halo = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(halo).ellipse(
        [W / 2 - 60 * SS, 96 * SS - 60 * SS, W / 2 + 60 * SS, 96 * SS + 60 * SS],
        fill=(255, 255, 255, 42),
    )
    img.alpha_composite(halo.filter(ImageFilter.GaussianBlur(26 * SS)))
    tile = app_tile(tile_size)
    img.alpha_composite(tile, ((W - tile_size) // 2, 96 * SS - tile_size // 2))

    d = ImageDraw.Draw(img)
    f_word = font(19 * SS, 700)
    f_studio = font(12 * SS, 600)
    f_meta = font(8 * SS, 600)
    w1 = d.textlength("Cogni", font=f_word)
    w2 = d.textlength("Tara", font=f_word)
    x0 = (W - (w1 + w2)) / 2
    y0 = 142 * SS
    d.text((x0, y0), "Cogni", font=f_word, fill=WHITE)
    d.text((x0 + w1, y0), "Tara", font=f_word, fill=SILVER)
    st = "Studio"
    d.text(((W - d.textlength(st, font=f_studio)) / 2, y0 + 27 * SS), st, font=f_studio, fill=STONE)

    rule_w = 36 * SS
    for i in range(rule_w):
        t = i / rule_w
        col = tuple(int(WHITE[c] * (1 - t) + STONE[c] * t) for c in range(3)) + (255,)
        d.line([((W - rule_w) / 2 + i, 196 * SS), ((W - rule_w) / 2 + i, 196 * SS + 2 * SS)], fill=col)
    ft = "OFFLINE LAN EXAM SERVER"
    d.text(((W - d.textlength(ft, font=f_meta)) / 2, 284 * SS), ft, font=f_meta, fill=STONE)

    final = img.convert("RGB").resize((164, 314), Image.Resampling.LANCZOS)
    final.save(OUT_DIR / "sidebar.bmp", format="BMP")
    final.save(PREVIEW_DIR / "sidebar.png", format="PNG")
    return final


def generate_header() -> Image.Image:
    W, H = 150 * SS, 57 * SS
    img = Image.new("RGBA", (W, H), WHITE + (255,))
    tile_size = 34 * SS
    tile = app_tile(tile_size)
    tx = W - tile_size - 12 * SS
    img.alpha_composite(tile, (tx, (H - tile_size) // 2))
    d = ImageDraw.Draw(img)
    f_word = font(13 * SS, 700)
    f_sub = font(8 * SS, 600)
    w1 = d.textlength("Cogni", font=f_word)
    w2 = d.textlength("Tara", font=f_word)
    x = tx - 9 * SS - (w1 + w2)
    d.text((x, 14 * SS), "Cogni", font=f_word, fill=INK)
    d.text((x + w1, 14 * SS), "Tara", font=f_word, fill=(74, 72, 68))
    sub = "STUDIO"
    d.text((tx - 9 * SS - d.textlength(sub, font=f_sub), 32 * SS), sub, font=f_sub, fill=(118, 115, 109))
    final = img.convert("RGB").resize((150, 57), Image.Resampling.LANCZOS)
    final.save(OUT_DIR / "header.bmp", format="BMP")
    final.save(PREVIEW_DIR / "header.png", format="PNG")
    return final


def mock_wizard_page(sidebar: Image.Image, title: str, body: str, name: str, checkbox: str | None = None) -> None:
    """Approximate a 100%-DPI MUI2 Welcome/Finish page (497x360 incl. button bar)."""
    W, H = 497 * 2, 360 * 2
    img = Image.new("RGB", (W, H), WHITE)
    img.paste(sidebar.resize((164 * 2, 314 * 2), Image.Resampling.LANCZOS), (0, 0))
    d = ImageDraw.Draw(img)
    d.text((180 * 2, 16 * 2), title, font=font(15 * 2, 700), fill=INK)
    y = 52 * 2
    f_body = font(9 * 2, 400)
    for para in body.split("\n"):
        line = ""
        for word in para.split():
            cand = (line + " " + word).strip()
            if d.textlength(cand, font=f_body) > 300 * 2:
                d.text((180 * 2, y), line, font=f_body, fill=(74, 72, 68))
                y += 15 * 2
                line = word
            else:
                line = cand
        if line:
            d.text((180 * 2, y), line, font=f_body, fill=(74, 72, 68))
        y += 22 * 2
    if checkbox:
        cy = 200 * 2
        d.rounded_rectangle([180 * 2, cy, 192 * 2, cy + 12 * 2], radius=2 * 2, fill=INK)
        d.line([(183 * 2, cy + 6 * 2), (185.5 * 2, cy + 9 * 2), (190 * 2, cy + 3 * 2)], fill=WHITE, width=2 * 2)
        d.text((198 * 2, cy - 1 * 2), checkbox, font=font(9 * 2, 500), fill=INK)
    d.rectangle([0, 314 * 2, W, H], fill=(242, 241, 237))
    d.line([(0, 314 * 2), (W, 314 * 2)], fill=(224, 222, 217), width=2)
    for i, label in enumerate(["< Back", "Next >" if checkbox is None else "Finish", "Cancel"]):
        x = (250 + i * 82) * 2
        d.rounded_rectangle([x, 326 * 2, x + 75 * 2, 349 * 2], radius=3 * 2, fill=WHITE, outline=INK if i == 1 else (208, 206, 201), width=2)
        f_btn = font(9 * 2, 500)
        d.text((x + (75 * 2 - d.textlength(label, font=f_btn)) / 2, 332 * 2), label, font=f_btn, fill=INK)
    img.save(PREVIEW_DIR / f"{name}.png", format="PNG")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    for old in list(OUT_DIR.glob("slide_*.bmp")) + list(PREVIEW_DIR.glob("slide_*.png")):
        old.unlink()
    if "--icons" in sys.argv:
        generate_monochrome_icons()
    sidebar = generate_sidebar()
    generate_header()
    if "--no-mock" not in sys.argv:
        mock_wizard_page(
            sidebar,
            "Welcome to CogniTara Studio Setup",
            "This will install CogniTara Studio 2.21.0, the offline-first LAN CBT exam server with the 5-layer licence vault, on this computer.\n"
            "Exam data, logs and backups are stored in %ProgramData%\\CogniTara and are preserved during updates.\n"
            "Click Next to continue.",
            "mock_welcome_page",
        )
        mock_wizard_page(
            sidebar,
            "CogniTara Studio is ready",
            "CogniTara Studio 2.21.0 has been installed on this computer.\n"
            "Launch Studio to complete the 5-step school setup, or sign in with your CogniTara Cloud account.",
            "mock_finish_page",
            checkbox="Launch CogniTara Studio",
        )
    print(f"Generated monochrome NSIS wizard bitmaps in {OUT_DIR}:")
    for p in sorted(OUT_DIR.glob("*.bmp")):
        with Image.open(p) as im:
            print(f"  - {p.name} {im.size[0]}x{im.size[1]} ({p.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
