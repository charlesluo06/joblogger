"""Run the extractor on the DEV job emails (applied, rejected, oa) and count what it finds.

Usage:  python eval_extract.py [--no-llm] [--model qwen3:8b]
Extraction is not scored against labels (PRD: out of scope; the trial's 90% capture target covers it).
This counts found / not found per source and saves every answer to
~/.emailtracker/data/extract_dev.csv (local only) for a by-hand correctness check.
"""
import csv
import statistics
import sys
from collections import Counter

from extract import extract
from scoring import DATA, load_dev

use_llm = "--no-llm" not in sys.argv
model = sys.argv[sys.argv.index("--model") + 1] if "--model" in sys.argv else "qwen3:8b"
rows = [r for r in load_dev() if r["label"] != "not_job"]

results = {r["id"]: extract(r["subject"], r["body"], r["from"], model, use_llm) for r in rows}

print(f"Dev job emails: {len(rows)}  (LLM fallback: {model if use_llm else 'off'})\n")
for key in ("company", "role"):
    src = Counter(x[f"{key}_source"] for x in results.values())
    print(f"{key:<8} rules {src['rules']:>3}   llm {src['llm']:>3}   not found {src['none']:>3}")
    by_label = Counter(r["label"] for r in rows if results[r["id"]][f"{key}_source"] == "none")
    print(f"         not found by category: {dict(by_label)}")
llm_runs = [x["seconds"] for x in results.values() if x["company_source"] != "rules" or x["role_source"] != "rules"]
if use_llm and llm_runs:
    print(f"\nLLM ran on {len(llm_runs)} emails; median {statistics.median(llm_runs):.1f}s each")

out = DATA / "extract_dev.csv"
with open(out, "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(["id", "label", "from", "subject", "company", "company_source", "role", "role_source"])
    for r in rows:
        x = results[r["id"]]
        w.writerow([r["id"], r["label"], r["from"], r["subject"], x["company"], x["company_source"],
                    x["role"], x["role_source"]])
print(f"Answers saved to {out}")
