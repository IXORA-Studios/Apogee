"""Renders the Apogee app icon from frontier.html and writes every size the web app uses into public/.
Needs Python with Playwright and Pillow, and a Chromium. Usage: python3 scripts/icon/render.py [chrome-path]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw

here = pathlib.Path(__file__).resolve().parent
pub = here.parent.parent / 'public'
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': sys.argv[1]} if len(sys.argv) > 1 else {}))
    pg = b.new_page(viewport={'width': 2048, 'height': 2048})
    pg.goto((here / 'frontier.html').as_uri(), wait_until='commit', timeout=600000)
    pg.wait_for_function("document.title==='done'", timeout=600000)
    pg.locator('#c').screenshot(path=str(here / 'frontier-2048.png'))
    b.close()
src = Image.open(here / 'frontier-2048.png').convert('RGB')

def full(s):   # full bleed: maskable and Apple icons, which the system shapes itself
    return src.resize((s, s), Image.LANCZOS)

def rounded(s):   # the app-icon tile, for desktops that show the icon as it is
    i = full(s).convert('RGBA'); m = Image.new('L', (s * 4, s * 4), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, s * 4 - 1, s * 4 - 1), radius=int(s * 4 * .2237), fill=255)
    i.putalpha(m.resize((s, s), Image.LANCZOS)); return i

# new file names: Chrome treats icon URLs as immutable, so a new URL is what tells installed apps the icon changed
rounded(192).save(pub / 'apogee-icon-192.png', optimize=True)
rounded(512).save(pub / 'apogee-icon-512.png', optimize=True)
full(512).save(pub / 'apogee-maskable-512.png', optimize=True)
full(180).save(pub / 'apogee-touch-180.png', optimize=True)
rounded(64).save(pub / 'apogee-favicon-64.png', optimize=True)
rounded(32).save(pub / 'apogee-favicon-32.png', optimize=True)
