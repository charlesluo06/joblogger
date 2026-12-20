"""Compare rules-only, LLM-only and hybrid on one split, with the same scoring.

Usage:
  python eval_hybrid.py dev                  # reuses the saved LLM dev answers, no model calls
  python eval_hybrid.py heldout qwen3:8b     # live model calls; allowed ONCE per model (lock file)
  python eval_hybrid.py heldout qwen3:4b --report-only   # a second model: reported, never used to choose

Held-out safety: the run refuses if the rules file changed since it was frozen, refuses a
second run with the same model, and needs --report-only for any model after the first. Ambiguous emails are excluded from scores, as on dev.
"""
import csv
import hashlib
import statistics
import sys
from pathlib import Path

from hybrid import classify
from llm import classify as llm_classify
from rules import classify as rules_classify
from scoring import DATA, _read, load_dev, report

def lock_for(model: str) -> Path:
    return DATA / f"heldout_run_{model.replace(':', '_')}.lock"


def load_heldout() -> list[dict]:
    split = {r["id"]: r["split"] for r in _read("splits.csv")}
    labels = {r["id"]: r["label"] for r in _read("labels.csv")}
    rows = [dict(r, label=labels[r["id"]]) for r in _read("emails.csv") if split[r["id"]] == "heldout"]
    return [r for r in rows if r["label"] != "ambiguous"]


def check_frozen() -> None:
    now = hashlib.sha256(Path(__file__).with_name("rules.py").read_bytes()).hexdigest()
    saved = (DATA / "rules_frozen.sha256").read_text().split()[0]
    if now != saved:
        sys.exit("rules.py changed since it was frozen. Refusing to run on held-out.")


def main() -> None:
    which = sys.argv[1] if len(sys.argv) > 1 else "dev"
    model = sys.argv[2] if len(sys.argv) > 2 else "qwen3:8b"
    if which == "heldout":
        check_frozen()
        if lock_for(model).exists():
            sys.exit(f"Held-out was already run once with {model}. Not running again.")
        if list(DATA.glob("heldout_run_*.lock")) and "--report-only" not in sys.argv:
            sys.exit("Another model already ran on held-out (the chosen one). A second model needs "
                     "--report-only: its score is reported, never used to pick the model.")
        rows = load_heldout()
        # LLM on every email, so LLM-only can be scored too; the hybrid reuses these answers.
        llm_classify("warm-up", "warm-up", "", model)
        answers = {r["id"]: llm_classify(r["subject"], r["body"], r["from"], model) for r in rows}
    else:
        rows = load_dev()
        saved = csv.DictReader(open(DATA / f"llm_dev_{model.replace(':', '_')}.csv", encoding="utf-8"))
        answers = {s["id"]: {"category": s["pred"], "valid": s["valid"] == "True", "seconds": float(s["seconds"]),
                             "confidence": float(s["confidence"]), "evidence": s["evidence"]} for s in saved}

    results = {r["id"]: classify(r["subject"], r["body"], r["from"], model, answers[r["id"]]) for r in rows}

    print(f"===== {which}: {len(rows)} emails, LLM = {model} =====\n")
    print("--- Rules only (unsure counts as not correct) ---")
    report(rows, {r["id"]: rules_classify(r["subject"], r["body"], r["from"])[0] for r in rows})
    print("\n--- LLM only ---")
    report(rows, {i: a["category"] for i, a in answers.items() if i in results})
    print("\n--- Hybrid (rules, then LLM when unsure) ---")
    report(rows, {i: res["category"] for i, res in results.items()})

    n_llm = sum(1 for x in results.values() if x["llm"])
    print(f"\nLLM was needed for {n_llm} of {len(rows)} emails ({n_llm / len(rows):.0%}).")
    llm_secs = [x["llm"]["seconds"] for x in results.values() if x["llm"]]
    if llm_secs:
        print(f"Time on those: median {statistics.median(llm_secs):.1f}s. Rules-decided emails: instant. Cost: $0.")
    print("\nEvery wrong or undecided email (id, true, predicted, decided by, rule):")
    for r in rows:
        x = results[r["id"]]
        if x["category"] != r["label"]:
            print(f"  {r['id']}  true={r['label']}  pred={x['category']}  by={x['source']}  rule={x['rule']}")

    if which == "heldout":
        lock_for(model).write_text("held-out run done\n")
        print(f"\nHeld-out lock written for {model}: no second run with this model.")


if __name__ == "__main__":
    main()
