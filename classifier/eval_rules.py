"""Score the rules classifier on the DEV set only. Refuses to touch held-out emails.

Prints accuracy per category (with counts) and a confusion table, and writes the wrong
dev emails' ids to ~/.emailtracker/data/dev_errors.csv for error analysis.
Ambiguous emails are left out of the score. Interview has no examples (reported as such).
"""
import csv
from collections import Counter, defaultdict
from pathlib import Path

from rules import classify

DATA = Path.home() / ".emailtracker" / "data"
CATS = ["applied", "rejected", "oa", "interview", "not_job"]


def read(name: str) -> list[dict]:
    with open(DATA / name, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def load_dev() -> list[dict]:
    split = {r["id"]: r["split"] for r in read("splits.csv")}
    labels = {r["id"]: r["label"] for r in read("labels.csv")}
    rows = [dict(r, label=labels[r["id"]]) for r in read("emails.csv") if split[r["id"]] == "dev"]
    assert all(split[r["id"]] == "dev" for r in rows), "held-out email leaked into dev"
    return rows


if __name__ == "__main__":
    dev = [r for r in load_dev() if r["label"] != "ambiguous"]
    confusion: dict[str, Counter] = defaultdict(Counter)
    errors = []
    confusion_pred = {}  # email id -> predicted label
    for r in dev:
        pred, rule = classify(r["subject"], r["body"], r["from"])
        confusion_pred[r["id"]] = pred
        confusion[r["label"]][pred] += 1
        if pred != r["label"]:
            errors.append({"id": r["id"], "label": r["label"], "pred": pred, "rule": rule})

    print(f"Dev emails scored: {len(dev)} (ambiguous excluded)\n")
    print(f"{'category':<10} {'correct':>8} {'unsure':>7} {'wrong':>6} {'total':>6} {'accuracy':>9}")
    for c in CATS:
        total = sum(confusion[c].values())
        if total == 0:
            print(f"{c:<10} {'-':>8} {'-':>7} {'-':>6} {0:>6}   no examples")
            continue
        ok, unsure = confusion[c][c], confusion[c]["unsure"]
        print(f"{c:<10} {ok:>8} {unsure:>7} {total - ok - unsure:>6} {total:>6} {ok / total:>8.0%}")
    decided = [r for r in dev if confusion_pred[r["id"]] != "unsure"]
    right = sum(1 for r in decided if confusion_pred[r["id"]] == r["label"])
    print(f"\nDecided by rules: {len(decided)} of {len(dev)} ({len(decided) / len(dev):.0%}); "
          f"accuracy on those: {right / len(decided):.0%}. Unsure (sent to the LLM in the hybrid): {len(dev) - len(decided)}")
    print("\nConfusion (rows = true label, columns = predicted):")
    cols = CATS + ["unsure"]
    print(f"{'':<10}" + "".join(f"{c:>10}" for c in cols))
    for t in CATS:
        print(f"{t:<10}" + "".join(f"{confusion[t][p]:>10}" for p in cols))

    with open(DATA / "dev_errors.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["id", "label", "pred", "rule"])
        w.writeheader()
        w.writerows(errors)
    print(f"\n{len(errors)} wrong; ids saved to {DATA / 'dev_errors.csv'}")
