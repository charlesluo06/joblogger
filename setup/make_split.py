"""Split the labeled emails into a dev set and a held-out test set, once, with a fixed seed.

Held-out (50): 10 application received, 10 rejection, 10 OA invite, 20 not job-related.
  The 20 not-job emails come only from the RANDOM sample (an honest slice of the inbox).
Dev: everything else (including the 'ambiguous' ones, which are never scored).
Writes ~/.emailtracker/data/splits.csv (id, split). Refuses to run if it already exists,
so the held-out set cannot be reshuffled later to get a better score.
"""
import csv
import random
from collections import Counter
from pathlib import Path

SEED = 42
DATA = Path.home() / ".emailtracker" / "data"
HELD_OUT_PER_LABEL = {"applied": 10, "rejected": 10, "oa": 10}
HELD_OUT_NOT_JOB = 20

SPLITS = DATA / "splits.csv"
if SPLITS.exists():
    raise SystemExit(f"{SPLITS} already exists. Not overwriting: the held-out set is locked.")


def read(name: str) -> list[dict]:
    with open(DATA / name, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


ids = [r["id"] for r in read("emails.csv")]
labels = {r["id"]: r["label"] for r in read("labels.csv")}
sources = {r["id"]: r["source"] for r in read("sources.csv")}
assert set(ids) == set(labels), "every email must be labeled before splitting"

rng = random.Random(SEED)
held_out: set[str] = set()
for label, n in HELD_OUT_PER_LABEL.items():
    pool = sorted(i for i in ids if labels[i] == label)  # sorted: seed gives the same pick every run
    held_out |= set(rng.sample(pool, n))
not_job_random = sorted(i for i in ids if labels[i] == "not_job" and sources[i] == "random")
held_out |= set(rng.sample(not_job_random, HELD_OUT_NOT_JOB))

with open(SPLITS, "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(["id", "split"])
    for i in ids:
        w.writerow([i, "heldout" if i in held_out else "dev"])

for name in ("heldout", "dev"):
    members = [i for i in ids if (i in held_out) == (name == "heldout")]
    print(name, len(members), dict(Counter(labels[i] for i in members)))
