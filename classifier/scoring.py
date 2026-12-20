"""Shared scoring so every classifier is graded the same way. DEV set only.

Predictions other than the five labels ("unsure", "invalid") count as not correct and get
their own column, so you can see whether a classifier is wrong or just declined to answer.
"""
import csv
from collections import Counter, defaultdict
from pathlib import Path

DATA = Path.home() / ".emailtracker" / "data"
CATS = ["applied", "rejected", "oa", "interview", "not_job"]


def _read(name: str) -> list[dict]:
    with open(DATA / name, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def load_dev(include_ambiguous: bool = False) -> list[dict]:
    """Dev emails with their labels. Held-out emails are never returned."""
    split = {r["id"]: r["split"] for r in _read("splits.csv")}
    labels = {r["id"]: r["label"] for r in _read("labels.csv")}
    rows = [dict(r, label=labels[r["id"]]) for r in _read("emails.csv") if split[r["id"]] == "dev"]
    if not include_ambiguous:
        rows = [r for r in rows if r["label"] != "ambiguous"]
    return rows


def report(rows: list[dict], preds: dict[str, str]) -> None:
    """Print accuracy per category (with counts) and the confusion table."""
    confusion: dict[str, Counter] = defaultdict(Counter)
    for r in rows:
        confusion[r["label"]][preds[r["id"]]] += 1
    extra = sorted({p for p in preds.values() if p not in CATS})  # e.g. unsure, invalid

    print(f"{'category':<10} {'correct':>8} {'wrong':>6} {'other':>6} {'total':>6} {'accuracy':>9}")
    for c in CATS:
        total = sum(confusion[c].values())
        if total == 0:
            print(f"{c:<10} {'-':>8} {'-':>6} {'-':>6} {0:>6}   no examples")
            continue
        ok = confusion[c][c]
        other = sum(confusion[c][e] for e in extra)
        print(f"{c:<10} {ok:>8} {total - ok - other:>6} {other:>6} {total:>6} {ok / total:>8.0%}")
    right = sum(1 for r in rows if preds[r["id"]] == r["label"])
    print(f"\nOverall: {right} of {len(rows)} correct ({right / len(rows):.0%})")

    cols = CATS + extra
    print("\nConfusion (rows = true label, columns = predicted):")
    print(f"{'':<10}" + "".join(f"{c:>10}" for c in cols))
    for t in CATS:
        print(f"{t:<10}" + "".join(f"{confusion[t][p]:>10}" for p in cols))
