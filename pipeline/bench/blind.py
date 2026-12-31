"""Create one metadata-free judge view per successful slot. No network calls."""

import hashlib
import json
import secrets

from PIL import Image, ImageOps

from .protocol import read_json, require, unique_keys
from .score import attempts, observations, score


def view_hash(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def make_view(source, target):
    with Image.open(source) as original:
        require(
            original.width == original.height and not getattr(original, "is_animated", False),
            "expected a single square image",
        )
        image = ImageOps.exif_transpose(original).convert("RGBA")
        view = Image.new("RGB", image.size, "white")
        view.paste(image, mask=image.getchannel("A"))
        view.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
        view.save(target, "JPEG", quality=95, subsampling=0)
        return original.width


def blind(protocol, run):
    grid = attempts(protocol, read_json(run / "attempts.json"), reviewed=False)
    folder = run / "blind"
    private = run / "private"
    private.mkdir(exist_ok=True)
    require(not (private / "key.json").exists(), "blind map already exists")
    folder.mkdir()
    requests = []
    for slot, row in grid.items():
        if row["status"] != "ok":
            continue
        uid = secrets.token_hex(16)
        target = folder / f"{uid}.jpg"
        size = make_view(run / "images" / f"{slot}.image", target)
        row.update(id=uid, size=size, sha256=view_hash(target))
        requests.append({"id": uid, "image": target.name, "input": protocol.questions(slot)})
    secrets.SystemRandom().shuffle(requests)
    (private / "key.json").write_text(json.dumps({"protocol": protocol.digest, "grid": grid}))
    (folder / "requests.jsonl").write_text("".join(json.dumps(r) + "\n" for r in requests))
    return len(requests)


def collect(protocol, run):
    key = read_json(run / "private/key.json")
    require(key["protocol"] == protocol.digest, "blind map belongs to another study")
    grid = key["grid"]
    by_id = {}
    for slot, row in grid.items():
        if row["status"] != "ok":
            continue
        uid = row.pop("id")
        require(uid not in by_id and slot == row["slot"], "duplicate or mismatched blind key")
        require(view_hash(run / "blind" / f"{uid}.jpg") == row["sha256"], "judge view changed")
        by_id[uid] = slot
        row["reviews"] = {}
    for line in (run / "reviews.jsonl").read_text().splitlines():
        review = json.loads(line, object_pairs_hook=unique_keys)
        require(set(review) == {"id", "judge", "answers"}, "unexpected review fields")
        uid, judge = review["id"], review["judge"]
        require(uid in by_id and judge in protocol.judges, "unrecognized review")
        slot = by_id[uid]
        reviews = grid[slot]["reviews"]
        require(judge not in reviews, "duplicate review")
        pair = protocol.pairs[protocol.slots[slot]["pair"]]
        reviews[judge] = observations(pair, review["answers"], raw=True)
    result = {"protocol": protocol.digest, "attempts": list(grid.values())}
    score(protocol, result)
    return result
