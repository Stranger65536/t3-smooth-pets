"""Rebuild selected mascot cutouts from the original normalized release ZIP."""

from collections import deque
from io import BytesIO
from pathlib import Path
from sys import argv
from zipfile import ZipFile

from PIL import Image, ImageFilter


def clear_matte(image, is_matte):
    """Erase only pixels connected to the outside of the cel."""
    image = image.convert("RGBA")
    width, height = image.size
    pixels = image.load()
    queue = deque([(0, y) for y in range(height)] + [(width - 1, y) for y in range(height)])
    queue.extend((x, y) for x in range(width) for y in (0, height - 1))
    visited = set()
    while queue:
        x, y = queue.popleft()
        if (x, y) in visited or not (0 <= x < width and 0 <= y < height):
            continue
        visited.add((x, y))
        r, g, b, alpha = pixels[x, y]
        if alpha > 0 and not is_matte(r, g, b):
            continue
        pixels[x, y] = (0, 0, 0, 0)
        queue.extend(((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)))
    return image


def isolate_mark(image, mark):
    """An explicit color mask for graphic marks with a known solid tile."""
    image = image.convert("RGBA")
    for y in range(image.height):
        for x in range(image.width):
            r, g, b, a = image.getpixel((x, y))
            if not mark(r, g, b):
                image.putpixel((x, y), (0, 0, 0, 0))
    return image


def keep_components(image, minimum):
    pixels = image.load()
    pending = {(x, y) for y in range(image.height) for x in range(image.width) if pixels[x, y][3]}
    while pending:
        seed = pending.pop()
        group = [seed]
        for x, y in group:
            for neighbor in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if neighbor in pending:
                    pending.remove(neighbor)
                    group.append(neighbor)
        if len(group) < minimum:
            for x, y in group:
                pixels[x, y] = (0, 0, 0, 0)
    return image


def keyline(image, ink):
    alpha = image.getchannel("A")
    under = Image.new("RGBA", image.size, ink)
    under.putalpha(alpha.filter(ImageFilter.MaxFilter(3)))
    under.alpha_composite(image)
    return under


def remove_floor(image):
    image = image.convert("RGBA")
    pixels = image.load()
    for sy in range(0, image.height, 96):
        for sx in range(0, image.width, 96):
            for y in range(sy + 64, sy + 96):
                black = [x for x in range(sx, sx + 96)
                         if (p := pixels[x, y])[3] > 0 and max(p[:3]) < 42]
                if len(black) < 16 or black[-1] - black[0] + 1 > len(black) + 3:
                    continue
                for x in black:
                    pixels[x, y] = (0, 0, 0, 0)
    return image


def main(source):
    with ZipFile(source) as archive:
        def rebuild(name, draw):
            path = Path("mascots", name + ".webp")
            image = Image.open(BytesIO(archive.read(path.as_posix())))
            draw(image).save(path, lossless=True)

        rebuild("archive-roo", lambda im: keyline(clear_matte(im, lambda r, g, b: max(r, g, b) < 106), "#392e40"))
        rebuild("archive-cline", lambda im: keyline(clear_matte(im, lambda r, g, b: max(r, g, b) < 145), "#303c49"))
        rebuild("archive-kimi", lambda im: keyline(keep_components(
            isolate_mark(im, lambda r, g, b: min(r, g, b) > 225 or b > 145 and b > r * 1.8), 12), "#242337"))
        rebuild("extra-deepseek-desktop-whale", lambda im: keyline(clear_matte(im, lambda r, g, b: min(r, g, b) > 159), "#59637b"))
        rebuild("archive-claude", remove_floor)
        rebuild("extra-claude-code-clawd-juggling", remove_floor)


if __name__ == "__main__":
    main(argv[1])
