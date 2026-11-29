"""Score the production theme index against review labels (never used for training)."""
import argparse
import gzip
import json
from pathlib import Path


def score(index, fixture):
    correct = strict = total = 0
    errors = []
    for line in fixture.read_text().splitlines():
        tag, *labels = line.split()
        if "?" in labels:
            continue
        expected = {"action" if label == "pose" else label for label in labels}
        predicted = {"action" if label == "pose" else label for label in index.get(tag, [])}
        total += 1
        correct += bool(expected & predicted)
        strict += bool(predicted) and predicted <= expected
        if not predicted or not predicted <= expected:
            errors.append((tag, sorted(expected), sorted(predicted)))
    print(f"{fixture.name}: acceptable {correct}/{total}, all displayed categories acceptable {strict}/{total}")
    return errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("index", type=Path)
    parser.add_argument("--errors", action="store_true")
    args = parser.parse_args()
    with gzip.open(args.index, "rt") as stream:
        index = json.load(stream)
    for fixture in sorted(Path(__file__).parent.glob("*.txt")):
        errors = score(index, fixture)
        if args.errors:
            for error in errors:
                print(*error)
