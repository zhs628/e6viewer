"""Fingerprint the source facts behind each bundled e621 theme assignment."""
import argparse
import csv
import gzip
import hashlib
import json
from collections import defaultdict
from datetime import datetime, timezone


def read(path):
    with gzip.open(path, "rt", newline="") as source:
        yield from csv.DictReader(source)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("wiki", "aliases", "implications", "index", "output"):
        parser.add_argument("--" + key, required=True)
    args = parser.parse_args()
    with gzip.open(args.index, "rt") as source:
        tags = json.load(source)
    aliases = {r["antecedent_name"]: r["consequent_name"] for r in read(args.aliases) if r["status"] == "active"}
    parents = defaultdict(set)
    for r in read(args.implications):
        if r["status"] == "active":
            parents[r["antecedent_name"]].add(r["consequent_name"])
    revisions = {r["title"]: int(datetime.fromisoformat(r["updated_at"]).replace(tzinfo=timezone.utc).timestamp())
                 for r in read(args.wiki) if r["title"] in tags}
    result = {}
    for tag in tags:
        name = tag
        seen = set()
        while name in aliases and name not in seen:
            seen.add(name)
            name = aliases[name]
        facts = [name, revisions.get(name, 0), sorted(parents[name])]
        data = json.dumps(facts, ensure_ascii=False, separators=(",", ":")).encode()
        result[tag] = hashlib.sha256(data).hexdigest()[:16]
    data = json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode()
    with open(args.output, "wb") as dest:
        dest.write(gzip.compress(data, mtime=0))


if __name__ == "__main__":
    main()
