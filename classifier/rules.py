"""Rules classifier, version 3. FROZEN on 2026-12-19 (used with qwen3:8b). Version 2 was scored once on held-out.

v0 came from general knowledge; v1 and v2 were fixed after reading DEV errors only.
v3 (2026-12-19) makes the rules stricter after the held-out run showed they are wrong-but-sure
on new wording: they now say "unsure" (send to the LLM) instead of guessing in three places:
any interview call, a received-confirmation backed only by a weak phrase, and job words with
no rule. v3 has no clean test: held-out is used up, so it is checked on dev and in the trial.
The held-out email text has never been read. rules_frozen.sha256 holds the v3 hash
(v2's is kept in rules_frozen_v2.sha256); change the rules only after the trial.

classify(subject, body, sender) -> (label, rule_name)
Labels: interview, oa, rejected, applied, not_job, and "unsure" (two actionable rules
fire together, or job words appear with no rule; the hybrid sends these to the LLM).
Order matters: first match wins. Not-job filters run first, then the most actionable label
(interview, OA, rejection, received). Phrases are kept specific: a bare word like "assessment"
or "interview" also appears in digests, promos and received-confirmations.
"""
import re

# Digests, newsletters, account mail and prep-site mail are never about a submitted application.
NOT_JOB_SUBJECT = re.compile(
    r"digest|newsletter|reset (your )?password|just messaged you|weekly (update|roundup)"
    r"|job alert|jobs? (for you|you may like)|recommended jobs")
NOT_JOB_SENDER = ("leetcode.com", "fastprep.io", "beehiiv.com")

ACTIONABLE = {"interview", "oa", "rejected"}
# Job words with no matching rule. Not proof of a job email, only a reason to ask the LLM.
WEAK_SIGNAL = re.compile(r"\byour application\b|\byou applied\b|\byour (interview|assessment)\b")
# v3: broader job words. With no rule matching, these send the email to the LLM instead of
# defaulting to not_job (a held-out OA email was lost that way).
JOB_WORDS = re.compile(r"\b(assessment|application|applied|interview|candidate|candidacy|position)\b")
# v3: phrases that also open OA invites and rejections. Alone, they are not proof of "applied".
WEAK_RECEIVED = re.compile(
    r"thank you for your interest in|reviewing all applications|thank you for taking the time to apply")

# "If the team is interested, a recruiter will contact you to schedule..." is not an invite.
CONDITIONAL_INTERVIEW = re.compile(
    r"\bif\b.{0,80}(will|may) (contact|reach out)|will (contact|reach out to) you to schedule")

RULES = [
    # Interview: "we would like to schedule ..." only. Conditional wording is skipped (see classify).
    ("interview", "interview_phrase", re.compile(
        r"schedule (an|your|a) (\w+ )?interview|invite you to (an )?interview|interview (invitation|invite)"
        r"|phone screen|video interview"
        r"|\b(we|i)(\u2019|')?(d| would) like to (schedule|set up) ")),
    # OA: a request to do the test, a deadline on it, or a reissue/pending notice. Not a bare "assessment".
    ("oa", "assessment_request", re.compile(
        r"(invite|invited) you to (complete|take)|please (complete|take) .{0,40}(assessment|challenge|test)"
        r"|complete (the|your|this) .{0,30}(assessment|challenge|test)|complete your oa"
        r"|(assessments?|test|challenge) (expires?|is due|due)|assessment link"
        r"|link to (your|the) assessment|take-home"
        r"|\boa\b.{0,40}(pending|expired)|(reissued|reinitiated).{0,40}assessment"
        r"|assessment.{0,40}(reissued|reinitiated|pending)")),
    ("rejected", "rejection_phrase", re.compile(
        r"unfortunately,? (we|after|at this time|your|the)\b|not moving forward|will not be moving forward"
        r"|move forward with (other|another)|you (have |were |are )?not (been )?selected"
        r"|decided (not to|to (pursue|move forward with) (other|another))|regret to inform"
        r"|not be proceeding|position has been filled"
        r"|unable to offer you|did not select you|other candidates whose"
        r"|(identified|proceed with|progress with) other candidates")),
    # Received: also "assessment completed" / "thanks for taking the test" confirmations (Charles's rule).
    ("applied", "completed_confirmation", re.compile(
        r"assessment completed|thanks for (taking|completing)|thank you for (taking|completing) .{0,70}"
        r"(test|assessment|challenge)|submission confirmation|you have completed")),
    ("applied", "received_phrase", re.compile(
        r"thank you for applying|thanks for applying|received your (recent )?application"
        r"|application (has been|was) received|confirm receipt of your application"
        r"|application (has been )?submitted|thank you for submitting your application")),
    ("applied", "weak_received", WEAK_RECEIVED),  # v3: matched alone, it becomes "unsure" (see classify)
]


def classify(subject: str, body: str, sender: str = "") -> tuple[str, str]:
    subject_l, sender_l = subject.lower(), sender.lower()
    if NOT_JOB_SUBJECT.search(subject_l) or any(d in sender_l for d in NOT_JOB_SENDER):
        return "not_job", "not_job_filter"
    text = f"{subject}\n{body}".lower()
    matches = []  # every rule that fires, in priority order
    for label, name, pattern in RULES:
        if pattern.search(text):
            if label == "interview" and CONDITIONAL_INTERVIEW.search(text):
                continue
            matches.append((label, name))
    if matches:
        # Received phrases show up inside rejections and invites too, so only the
        # actionable labels count as a real conflict.
        if len({l for l, _ in matches if l in ACTIONABLE}) > 1:
            return "unsure", "conflicting_signals"
        label, name = matches[0]
        # v3: an interview call changes a status cell and has no real examples yet: always ask the LLM.
        if label == "interview":
            return "unsure", "interview_check"
        if name == "weak_received":
            return "unsure", "weak_received_only"
        return label, name
    if WEAK_SIGNAL.search(text):
        return "unsure", "weak_signal_only"  # job words but no rule: let the LLM decide
    if JOB_WORDS.search(text):
        return "unsure", "job_words_no_rule"
    return "not_job", "default_not_job"
