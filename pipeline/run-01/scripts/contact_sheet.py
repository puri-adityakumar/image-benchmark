"""Build a local visual record of the preselected first reference edits."""
import argparse
import json

from PIL import Image, ImageDraw, ImageFont, ImageOps

from media import ROOT


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run")
    folder = ROOT / "runs" / parser.parse_args().run
    config = json.loads((ROOT / "benchmark.json").read_text())
    tiles = [("Original reference", ROOT / "assets/private/reference.png")]
    for model in config["models"]:
        path = folder / "records" / f'edit-{model["id"]}-1.json'
        if path.exists():
            record = json.loads(path.read_text())
            if record["status"] == "success" and record["asset"]:
                tiles.append((model["name"], folder / record["asset"]))
    columns = 3
    tile_w, tile_h, caption, gap = 448, 336, 38, 12
    rows = (len(tiles) + columns - 1) // columns
    sheet = Image.new("RGB", (columns * (tile_w + gap) + gap, rows * (tile_h + caption + gap) + gap), "#222222")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(size=19)
    for i, (name, path) in enumerate(tiles):
        x, y = gap + i % columns * (tile_w + gap), gap + i // columns * (tile_h + caption + gap)
        with Image.open(path) as original:
            thumb = ImageOps.contain(original.convert("RGB"), (tile_w, tile_h))
            sheet.paste(thumb, (x + (tile_w - thumb.width) // 2, y + (tile_h - thumb.height) // 2))
        draw.text((x + 8, y + tile_h + 8), name, fill="#ffffff", font=font)
    sheet.save(folder / "first-reference-edits.jpg", quality=94, subsampling=0)
    print(f"{len(tiles)} tiles including the reference")


if __name__ == "__main__":
    main()
