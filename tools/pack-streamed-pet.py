"""Build a streamed .t3pet from local WebM clips without loading them into RAM."""

import argparse
import json
from pathlib import Path
import shutil
import struct


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--name", required=True)
    parser.add_argument("--facing", choices=("left", "right"), default="right")
    parser.add_argument("--behavior", choices=("grounded", "floating"), default="grounded")
    parser.add_argument("--clip", action="append", required=True, metavar="ACTION=FILE.webm")
    args = parser.parse_args()
    name = args.name.strip()
    if not 1 <= len(name.encode("utf-16-le")) // 2 <= 48:
        parser.error("name must contain 1 to 48 characters")

    clips = {}
    sizes = {}
    for spec in args.clip:
        action, separator, filename = spec.partition("=")
        if not separator or not action or action in clips:
            parser.error(f"expected a unique ACTION=FILE.webm, got {spec!r}")
        path = Path(filename)
        try:
            with path.open("rb") as source:
                if source.read(4) != b"\x1a\x45\xdf\xa3":
                    parser.error(f"{path} must be a WebM file")
            sizes[action] = path.stat().st_size
        except OSError as error:
            parser.error(str(error))
        clips[action] = path

    if "idle" not in clips or args.output.suffix.lower() != ".t3pet":
        parser.error("supply an idle clip and an output ending in .t3pet")

    header = json.dumps({"schemaVersion": 3, "format": "streamed-webm", "name": name,
                         "facing": args.facing, "behavior": args.behavior, "clips": sizes},
                        ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if len(header) > 16 * 1024:
        parser.error("the pack header exceeds 16 KiB")
    with args.output.open("xb") as output:
        output.write(b"T3PET3\r\n")
        output.write(struct.pack("<I", len(header)))
        output.write(header)
        for path in clips.values():
            with path.open("rb") as source:
                shutil.copyfileobj(source, output)


if __name__ == "__main__":
    main()
