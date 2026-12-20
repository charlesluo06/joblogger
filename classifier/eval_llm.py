"""Run the local LLM classifier over the DEV set and score it.

Usage:  python eval_llm.py qwen3:4b qwen3:8b [--limit N]
Saves each model's answers to ~/.emailtracker/data/llm_dev_<model>.csv (local only) for error analysis.
"""
import csv
import statistics
import sys
import time

from llm import classify
from scoring import DATA, load_dev, report

args = [a for a in sys.argv[1:] if not a.startswith("--")]
limit = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None
models = [a for a in args if not a.isdigit()] or ["qwen3:4b"]

dev = load_dev()[:limit] if limit else load_dev()

for model in models:
    print(f"\n===== {model} on {len(dev)} dev emails =====", flush=True)
    classify("warm-up", "warm-up", "", model)  # load the model first so timing is per email, not load time
    results, start = {}, time.time()
    for n, r in enumerate(dev, 1):
        results[r["id"]] = classify(r["subject"], r["body"], r["from"], model)
        if n % 25 == 0:
            print(f"  {n}/{len(dev)} done", flush=True)
    total = time.time() - start

    report(dev, {i: res["category"] for i, res in results.items()})
    secs = [res["seconds"] for res in results.values()]
    invalid = sum(1 for res in results.values() if not res["valid"])
    retried = sum(1 for res in results.values() if res["attempts"] > 1)
    print(f"\nTime per email: median {statistics.median(secs):.2f}s, mean {statistics.mean(secs):.2f}s, "
          f"slowest {max(secs):.2f}s; whole run {total / 60:.1f} min")
    print(f"Invalid answers after retry: {invalid}; answers that needed a retry: {retried}")
    print("Cost: $0 (local model); time per 100 emails: "
          f"{100 * statistics.mean(secs) / 60:.1f} min")

    out = DATA / f"llm_dev_{model.replace(':', '_')}.csv"
    with open(out, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "label", "pred", "confidence", "evidence", "valid", "seconds"])
        for r in dev:
            res = results[r["id"]]
            w.writerow([r["id"], r["label"], res["category"], res["confidence"], res["evidence"],
                        res["valid"], f"{res['seconds']:.2f}"])
    print(f"Answers saved to {out}")
