#!/usr/bin/env python3
"""Makes desktop/factory.png, the head of the alien, from web2/assets. Run it only when the picture changes. It needs Pillow.

The colours come from mascot-source.png. The outline of the head comes from the head in cast.webp."""
import json, os, re
from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = f"{HERE}/../web2/assets"
source = Image.open(f"{ASSETS}/mascot-source.png").convert("RGBA")
cast = json.loads(re.search(r"\{.*\}", open(f"{ASSETS}/../cast.js").read(), re.S).group())
atlas = Image.open(f"{ASSETS}/cast.webp").convert("RGBA")
SIZE, SCALE = 512, 4

# The head and the antennas, without the body.
outline = Image.new("L", source.size, 0)
for name in ("antL", "antR", "head"):
    (x, y, w, h), box = cast["parts"][name]["at"], cast["parts"][name]["box"]
    part = Image.new("L", source.size, 0)
    part.paste(atlas.crop((x, y, x + w, y + h)).getchannel("A"), box[:2])
    outline = ImageChops.lighter(outline, part)
head = source.copy()
head.putalpha(ImageChops.multiply(source.getchannel("A"), outline))
head = head.crop(head.getbbox())

# A dark tile with a green light behind the head.
big = SIZE * SCALE
shape = Image.new("L", (big, big), 0)
ImageDraw.Draw(shape).rounded_rectangle((0, 0, big - 1, big - 1), big * 0.22, fill=255)
light = Image.new("L", (SIZE, SIZE), 0)
ImageDraw.Draw(light).ellipse((SIZE * 0.1, SIZE * 0.2, SIZE * 0.9, SIZE), fill=120)
tile = Image.composite(Image.new("RGBA", (SIZE, SIZE), "#86e3a6"), Image.new("RGBA", (SIZE, SIZE), "#13131b"), light.filter(ImageFilter.GaussianBlur(SIZE * 0.12)))
head.thumbnail((SIZE * 0.86, SIZE * 0.86), Image.LANCZOS)
tile.alpha_composite(head, ((SIZE - head.width) // 2, (SIZE - head.height) // 2))
tile.putalpha(shape.resize((SIZE, SIZE), Image.LANCZOS))
tile.save(f"{HERE}/factory.png", optimize=True)
