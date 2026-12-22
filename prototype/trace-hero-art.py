"""Offline contour redraw from the 0.5.4 reference ZIP.

Requires Pillow, vtracer and resvg-py. The browser does not load these tools.
"""

from argparse import ArgumentParser
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from PIL import Image
from resvg_py import svg_to_bytes
from vtracer import Config, convert_pixels


CELL = (192, 208)
HEROES = ("codex", "clawd", "moffy", "dafeiyu")


def trace(cel, mode, working_size):
    width, height = working_size
    sample = cel.resize(working_size, Image.Resampling.NEAREST)
    path = convert_pixels(sample.tobytes(), width, height, Config(
        mode=mode, filter_speckle=0, color_precision=8, layer_difference=4,
        corner_threshold=48, length_threshold=2.4, splice_threshold=26,
    ))
    return Image.open(BytesIO(svg_to_bytes(svg_string=path, width=CELL[0], height=CELL[1]))).convert("RGBA")


def redraw_cel(hero, cel, column, row):
    if hero == "clawd":
        # Preserve the clean orthogonals, rectangular eyes and every leg gap.
        # A shallow top highlight and underside soften the palette, not the shape.
        face = trace(cel, "polygon", cel.size)
        box = face.getbbox()
        for y in range(box[1], box[3]):
            depth = (y - box[1]) / max(1, box[3] - box[1] - 1)
            change = round(8 * max(0, 1 - depth * 3) - 10 * max(0, depth - .62))
            for x in range(box[0], box[2]):
                r, g, b, a = face.getpixel((x, y))
                if a and r > 150 and 55 < g < 170 and r - g > 55:
                    face.putpixel((x, y), (r + change, g + change, b + change, a))
        return face
    if hero == "dafeiyu" or (row == 8 and column >= 6):
        # Keep small brush marks, eyelash pixels, embroidery and hair ribbons.
        # The rear paintings are already continuous outlines.
        return cel.resize(CELL, Image.Resampling.LANCZOS)
    if hero == "codex":
        # Paint the large chassis contours and the lit terminal glyphs separately.
        # The short prompt and cursor should keep their corners and proportions.
        chassis = cel.copy()
        glyphs = Image.new("RGBA", cel.size)
        for y in range(48, 106):
            for x in range(29, 117):
                r, g, b, a = cel.getpixel((x, y))
                cyan = g > 135 and g > r + 43 and b > r + 43 and g > b - 17
                error = r > 160 and g < 120 and r > b + 35
                if a and (cyan or error):
                    glyphs.putpixel((x, y), (r, g, b, a))
                    chassis.putpixel((x, y), (22, 29, 69, a))
        rendered = trace(chassis, "spline", (54, 58))
        if glyphs.getbbox():
            rendered.alpha_composite(glyphs.resize(CELL, Image.Resampling.LANCZOS))
        return rendered
    width = 72
    return trace(cel, "spline", (width, round(width * cel.height / cel.width)))


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("reference_zip", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with ZipFile(args.reference_zip) as baseline:
        for hero in HEROES:
            name = f"desk-{hero}.webp"
            source = Image.open(BytesIO(baseline.read(f"mascots/{name}"))).convert("RGBA")
            w, h = source.width // 8, source.height // 11
            atlas = Image.new("RGBA", (CELL[0] * 8, CELL[1] * 11))
            for row in range(11):
                for col in range(8):
                    cel = source.crop((col * w, row * h, (col + 1) * w, (row + 1) * h))
                    if cel.getbbox():
                        atlas.paste(redraw_cel(hero, cel, col, row), (col * CELL[0], row * CELL[1]))
            atlas.save(args.output / name, format="WEBP", lossless=True, method=6)


if __name__ == "__main__":
    main()
