"""Local LLM classifier: one email in, one checked JSON answer out. Runs on Ollama on this laptop only.

How it works:
1. Build a prompt: fixed instructions (the labeling rules) + the email (sender, subject, start of body).
2. Ask Ollama with a JSON schema. Ollama constrains the model's output to that shape, so it can
   only write an object with evidence, category (one of five) and confidence.
3. Check the answer anyway (parse JSON, category in the list, confidence 0 to 1). If it fails,
   is cut off at the length cap, or times out, ask once more at a higher temperature; if it fails
   again, return category "invalid" so callers can count it.
"""
import json
import time
import urllib.request

OLLAMA_CHAT = "http://127.0.0.1:11434/api/chat"
LABELS = ["applied", "rejected", "oa", "interview", "not_job"]
BODY_CHARS = 2000  # start of the body only: keeps prompts short and fast on a 6 GB GPU

# The JSON schema the model's answer must follow. "evidence" comes first on purpose: the model
# quotes the deciding words before it commits to a category, a tiny "look before you answer" step.
SCHEMA = {
    "type": "object",
    "properties": {
        "evidence": {"type": "string"},
        "category": {"type": "string", "enum": LABELS},
        "confidence": {"type": "number"},
    },
    "required": ["evidence", "category", "confidence"],
}

SYSTEM_PROMPT = """You sort emails from a student's job-application inbox into exactly one category.
Decide by what the email changes or asks of the student, for one application they submitted.

Categories:
- applied: only confirms an application was received or is under review, or confirms a finished assessment. Nothing to do.
- rejected: the application is over (not selected, moving forward with other candidates).
- oa: asks the student to complete an online assessment or coding test, including reminders and reissued tests.
- interview: asks the student to schedule or attend an interview or call with the company.
- not_job: anything else: newsletters, job alerts, digests, interview-prep sites, recruiter cold outreach, promotions, account emails, and anything not about an application the student submitted.

If more than one fits, choose the most actionable: interview, then oa, then rejected, then applied.
A single word does not decide: a newsletter about interviews is not_job, and "thanks for completing the assessment" is applied.

Answer in JSON: evidence (a short quote from the email, at most 12 words), category, confidence (0 to 1)."""


MAX_ANSWER_TOKENS = 150  # a valid answer is ~30 tokens; the cap stops a model stuck in a loop
TIMEOUT_SECONDS = 60


def _ask(model: str, user_text: str, temperature: float,
         system: str = SYSTEM_PROMPT, schema: dict = SCHEMA) -> tuple[str, dict]:
    """One Ollama call. system and schema default to the classifier's; the extractor passes its own."""
    body = json.dumps({
        "model": model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user_text}],
        "format": schema,
        "think": False,
        "stream": False,
        "keep_alive": "10m",
        "options": {"temperature": temperature, "num_predict": MAX_ANSWER_TOKENS},
    }).encode()
    req = urllib.request.Request(OLLAMA_CHAT, body, {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as resp:
        data = json.load(resp)
    return data["message"]["content"], data


def _check(raw: str) -> dict | None:
    """Return the parsed answer if it is valid, else None."""
    try:
        ans = json.loads(raw)
    except json.JSONDecodeError:
        return None
    if not isinstance(ans, dict) or ans.get("category") not in LABELS:
        return None
    conf = ans.get("confidence")
    if not isinstance(conf, (int, float)) or not 0 <= conf <= 1:
        return None
    return ans


def classify(subject: str, body: str, sender: str, model: str) -> dict:
    """Returns {category, confidence, evidence, valid, attempts, seconds, output_tokens}."""
    user_text = f"From: {sender}\nSubject: {subject}\n\n{body[:BODY_CHARS]}"
    start, tokens, raw = time.time(), 0, ""
    # Attempt 1 at temperature 0 (repeatable). At temperature 0 the same request gives the same
    # bad answer, so attempt 2 uses 0.5 to let the model take a different path.
    for attempt, temperature in ((1, 0.0), (2, 0.5)):
        try:
            raw, meta = _ask(model, user_text, temperature)
        except (TimeoutError, OSError) as e:  # hung or unreachable: a failed attempt, not a crash
            raw, meta = f"error: {e}", {}
        tokens += meta.get("eval_count", 0)
        ans = _check(raw)
        if ans:
            return {"category": ans["category"], "confidence": float(ans["confidence"]),
                    "evidence": str(ans.get("evidence", ""))[:200], "valid": True, "attempts": attempt,
                    "seconds": time.time() - start, "output_tokens": tokens}
    return {"category": "invalid", "confidence": 0.0, "evidence": raw[:200], "valid": False,
            "attempts": 2, "seconds": time.time() - start, "output_tokens": tokens}
