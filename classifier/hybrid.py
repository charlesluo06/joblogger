"""Hybrid classifier: rules first, local LLM only when the rules say "unsure".

classify(subject, body, sender, model) -> {category, source, rule, seconds, llm}
  source "rules": the frozen rules decided (instant, no model loaded).
  source "llm":   the rules were unsure and the LLM answered.
  source "none":  rules unsure and the LLM gave no valid answer; category is "unsure"
                  (the decision logic must treat this as "needs review", never write a status).
LLM confidence is NOT used anywhere: both models gave 0.9+ on wrong answers (PLAN section 5).
"""
import time

from llm import classify as llm_classify
from rules import classify as rules_classify


def classify(subject: str, body: str, sender: str, model: str, llm_answer: dict | None = None) -> dict:
    start = time.time()
    label, rule = rules_classify(subject, body, sender)
    if label != "unsure":
        return {"category": label, "source": "rules", "rule": rule, "seconds": time.time() - start, "llm": None}
    # llm_answer lets the dev evaluation reuse a saved answer instead of calling the model again.
    ans = llm_answer or llm_classify(subject, body, sender, model)
    if not ans["valid"]:
        return {"category": "unsure", "source": "none", "rule": rule, "seconds": time.time() - start, "llm": ans}
    return {"category": ans["category"], "source": "llm", "rule": rule, "seconds": time.time() - start, "llm": ans}
