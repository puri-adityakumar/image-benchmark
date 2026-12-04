"""Keep the exact downloaded bytes and a redacted record for every attempt."""
import argparse
import hashlib
import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]


def put_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, mode="w", delete=False) as handle:
        json.dump(value, handle, indent=2, ensure_ascii=False)
        handle.write("\n")
    Path(handle.name).replace(path)


def prepare(source):
    target = ROOT / "assets/private"
    target.mkdir(parents=True, exist_ok=True)
    original = target / "source.jpeg"
    if not original.exists():
        shutil.copyfile(source, original)
    with Image.open(original) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        w, h = im.size
        canvas = Image.new("RGB", (1024, 768), "#222222")
        im.thumbnail(canvas.size, Image.Resampling.LANCZOS)
        x, y = (1024 - im.width) // 2, (768 - im.height) // 2
        canvas.paste(im, (x, y))
        reference = target / "reference.png"
        canvas.save(reference)
    put_json(target / "reference.json", {
        "source_size": [w, h], "canvas": [1024, 768],
        "art_box": [x, y, x + im.width, y + im.height],
        "sha256": hashlib.sha256(reference.read_bytes()).hexdigest(),
    })


def receive(run, row, url=None):
    output = ROOT / "runs" / run
    row["asset"] = None
    for key in ("run", "id"):
        value = run if key == "run" else row[key]
        if not value or not all(c.isascii() and (c.isalnum() or c in "-_") for c in value):
            raise ValueError("invalid record ID")
    if url and row["status"] == "success":
        u = urlsplit(url)
        if u.scheme != "https" or not u.hostname or u.username or u.password:
            raise ValueError("Expected a provider HTTPS media URL")
        assets = output / "images"
        assets.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=assets) as scratch:
            download = Path(scratch) / "download"
            process = subprocess.run([
                "curl", "--fail", "--silent", "--location", "--max-redirs", "4",
                "--proto", "=https", "--proto-redir", "=https", "--max-time", "50",
                "--max-filesize", "50000000", "--retry", "2", "--output", str(download), "--", url,
            ], capture_output=True, check=False)
            if process.returncode != 0:
                raise RuntimeError(f"Media transfer failed (curl {process.returncode})")
            with Image.open(download) as im:
                extension = {"PNG": "png", "JPEG": "jpg", "WEBP": "webp"}.get(im.format)
                if not extension:
                    raise ValueError("Unexpected image format")
                row["width"], row["height"] = im.size
                im.verify()
            row["sha256"] = hashlib.sha256(download.read_bytes()).hexdigest()
            destination = assets / f'{row["id"]}.{extension}'
            download.replace(destination)
            row["asset"] = str(destination.relative_to(output))
    put_json(output / "records" / f'{row["id"]}.json', row)
    print(json.dumps({"status": row["status"], "asset": row["asset"], "id": row["id"]}))


def upload(run, upload_url, content_type, public_url):
    parsed = urlsplit(upload_url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError("Expected a provider HTTPS upload URL")
    reference = ROOT / "assets/private/reference.png"
    process = subprocess.run([
        "curl", "--fail", "--silent", "--proto", "=https", "--max-time", "40",
        "--header", f"Content-Type: {content_type}", "--upload-file", str(reference), "--", upload_url,
    ], capture_output=True, check=False)
    if process.returncode != 0:
        raise RuntimeError(f"Reference transfer failed (curl {process.returncode})")
    put_json(ROOT / "runs" / run / "private/reference-link.json", {
        "url": public_url, "sha256": hashlib.sha256(reference.read_bytes()).hexdigest(),
    })
    print("Reference uploaded.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["prepare", "receive", "upload", "archive"])
    parser.add_argument("values", nargs="+")
    args = parser.parse_args()
    if args.action == "prepare":
        prepare(Path(args.values[0]))
    elif args.action == "receive":
        run, payload, *rest = args.values
        receive(run, json.loads(payload), rest[0] if rest else None)
    elif args.action == "archive":
        run, record = args.values
        folder = ROOT / "runs" / run
        path = folder / "records" / f"{record}.json"
        row = json.loads(path.read_text())
        if row["status"] not in {"processing", "error"} or row.get("request_id"):
            raise ValueError("Only receipt-less unresolved jobs can be archived for a corrective trial")
        saved = folder / "archived-records" / f"{record}.json"
        saved.parent.mkdir(exist_ok=True)
        if saved.exists():
            raise ValueError("A corrective trial was already scheduled")
        shutil.copyfile(path, saved)
    else:
        upload(*args.values)


if __name__ == "__main__":
    main()
