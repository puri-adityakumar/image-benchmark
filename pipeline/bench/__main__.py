"""Plan and replay a v2 pilot offline. No provider credentials are needed."""

import argparse
import json
from pathlib import Path

from .protocol import Protocol, read_json
from .score import score


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--suite", type=Path, required=True)
    parser.add_argument("--study", type=Path, required=True)
    actions = parser.add_subparsers(dest="action", required=True)
    actions.add_parser("plan")
    for command in ("blind", "collect"):
        actions.add_parser(command).add_argument("run", type=Path)
    actions.add_parser("score").add_argument("evidence", type=Path)
    args = parser.parse_args()
    try:
        protocol = Protocol(read_json(args.suite), read_json(args.study))
        if args.action == "plan":
            result = {"protocol": protocol.digest, "slots": list(protocol.slots.values())}
        elif args.action == "score":
            result = score(protocol, read_json(args.evidence))
        else:
            from .blind import blind, collect

            if args.action == "blind":
                result = {"views": blind(protocol, args.run)}
            else:
                result = collect(protocol, args.run)
    except (ValueError, KeyError, OSError, TypeError, AttributeError) as error:
        parser.error(str(error))
    print(json.dumps(result, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
