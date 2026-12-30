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
    parser.add_argument("--walk-speed", type=float, help="walk clip speed in pixels per second at 100%% size (default 16)")
    parser.add_argument("--still", action="append", default=[], metavar="ACTION=MS", help="reduced-motion frame time")
    parser.add_argument("--loop-from", action="append", default=[], metavar="ACTION=MS",
                        help="after sleep or error ends, repeat from this time")
    parser.add_argument("--loop-to", action="append", default=[], metavar="ACTION=MS",
                        help="end of the repeating part; the rest plays when the pet returns to idle")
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

    manifest = {"schemaVersion": 3, "format": "streamed-webm", "name": name,
                "facing": args.facing, "behavior": args.behavior, "clips": sizes}
    if args.walk_speed is not None:
        if not 1 <= args.walk_speed <= 400:
            parser.error("walk speed must be from 1 to 400")
        manifest["walkSpeed"] = args.walk_speed
    for field, specs in (("stills", args.still), ("loopFrom", args.loop_from), ("loopTo", args.loop_to)):
        for spec in specs:
            action, separator, at = spec.partition("=")
            if not separator or action not in sizes or not at.isdigit() or int(at) > 600000:
                parser.error(f"expected ACTION=MS for a supplied clip, got {spec!r}")
            manifest.setdefault(field, {})[action] = int(at)
    for action, end in manifest.get("loopTo", {}).items():
        if end <= manifest.get("loopFrom", {}).get(action, end):
            parser.error(f"--loop-to {action} needs a --loop-from before it")
    header = json.dumps(manifest, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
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
