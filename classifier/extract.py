"""Extractor: the company and the job title (role) from one job email. Rules first, local LLM fallback.

extract(subject, body, sender, model) -> {company, role, company_source, role_source, seconds}
  source is "rules", "llm" or "none". A missing value is "" and the email ends up Unmatched (task 7).

Two safety rules:
1. Nothing is invented. Every returned string appears in the email word for word (case and
   spacing may differ). The LLM's answer is checked against the email text and dropped if it
   is not there. Only job-ID tokens at the very start or end are trimmed (still a piece of the email).
2. normalize() builds the key used to decide "same application" (PRD F3): exact match on the
   normalized company and role. It only removes differences that are typing, not meaning
   (letter case, dash style, extra spaces, end punctuation). "Intern" and "Intern, Summer 2027"
   stay different on purpose.
"""
import html
import json
import re
import time
import unicodedata

from llm import _ask

# --- text helpers -------------------------------------------------------------------------

def flat(s: str) -> str:
    """One line of plain text: HTML entities decoded, odd spaces and ** markers removed."""
    s = html.unescape(s or "").replace("\u00a0", " ").replace("\u200b", "").replace("**", "")
    return re.sub(r"\s+", " ", s).strip()


def normalize(s: str) -> str:
    """The matching key. Two emails are the same application only if both keys match exactly."""
    s = unicodedata.normalize("NFKC", s).casefold()
    s = re.sub(r"[\u2010-\u2015\u2212]", "-", s)  # every kind of dash becomes "-"
    s = re.sub(r"\s+", " ", s)
    return s.strip(" .,;:!-")


def in_email(value: str, email_text: str) -> bool:
    """True if value appears in the email, ignoring case and spacing."""
    return bool(value) and normalize(value) in normalize(email_text)


# --- validity filters -----------------------------------------------------------------------

ROLE_WORDS = re.compile(r"\b(interns?|internships?|engineer|engineering|developer|development|dev"
                        r"|co-op|coop|analyst|scientist|designer|swe|sde|programmer)\b", re.I)
NOT_A_ROLE = re.compile(r"\b(you|your|we|our|thank|thanks|for the|assessments?)\b|[!?]", re.I)
# Job IDs: "ID: 10552937", R67740, JR2026520976, 200063140. Not years: a bare number needs 5+ digits.
ID_TOKEN = r"(?:(?:job )?id:?\s*#?\s*\d[\d-]{3,}|(?:jr|r)\d{4,}|\d{5,})"


def trim_ids(r: str) -> str:
    """Drop job-ID tokens at the start or end only (the rest stays exactly as written)."""
    for _ in range(3):
        r = re.sub(rf"^[\s(]*{ID_TOKEN}[\s)]*-?\s*", "", r, flags=re.I)
        r = re.sub(rf"[\s,(]*{ID_TOKEN}[\s)]*$", "", r, flags=re.I)
        r = r.strip(" .,;:-\u2013")
    return r


def role_ok(r: str) -> bool:
    return 3 <= len(r) <= 120 and bool(ROLE_WORDS.search(r)) and not NOT_A_ROLE.search(r)


COMPANY_STOP = {"the", "our", "we", "you", "charles", "summer", "fall", "winter", "spring", "us", "usa", "hi"}


def company_ok(c: str) -> bool:
    return (2 <= len(c) <= 60 and c.lower() not in COMPANY_STOP and not ROLE_WORDS.search(c)
            and (c[0].isupper() or c[0].isdigit()))


# --- company rules ----------------------------------------------------------------------------

# Hiring platforms send mail for many employers: their names are never the company.
ATS_DOMAINS = ("myworkday.com", "greenhouse-mail.io", "greenhouse.io", "ashbyhq.com", "smartrecruiters.com",
               "hackerrankforwork.com", "hackerrank.com", "codesignal.com", "icims.com", "gem.com", "wayup.com",
               "lever.co", "jobvite.com", "taleo.net", "workablemail.com", "successfactors.com")
PLATFORM_NAMES = {"codesignal", "hackerrank", "wayup", "workday", "greenhouse", "ashby", "lever", "icims"}
DISPLAY_NOISE = re.compile(
    r"\b(recruiting( team)?|hiring team|talent acquisition( at)?|workday( notifications| at)?|rs\.workday"
    r"|careers?|notifications?|hr|team|assessments?|support|early career talent)\b|@ ?icims|['\u2019]s\b", re.I)
DOMAIN_SUFFIX = re.compile(r"(careers|jobs|hq|holdings|inc|corp|recruiting|talent)$")
CAP = r"([A-Z0-9][\w&'\u2019.]*(?:[ -](?:[A-Z0-9][\w&'\u2019.]*|and|of|&))*)"  # a run of Capitalized words
COMPANY_PHRASES = [re.compile(p + CAP) for p in (
    r"\b(?:applying|applied|application|apply) (?:to|at|with) ",
    r"\b(?:role|position|opening|internship|intern) (?:at|with) ",
    r"\binterest in (?:joining |working at |working for )?",
    r"\b(?:opportunities|career|future) with ",
    r"\bjoining ",
    r"\b(?:sent to|shared with|from) ",
)]


def _capitalized_match(pattern: str, text: str) -> str:
    """The first match with a capital letter in it: 'Amazon' or 'iHerb' in prose, not 'amazon' in a link."""
    for m in re.finditer(pattern, text, re.I):
        if any(ch.isupper() or ch.isdigit() for ch in m.group(0)):
            return m.group(0)
    return ""


def _find_spelling(label: str, text: str) -> str:
    """Find a domain label like 'geaerospace' in the text as written ('GE Aerospace')."""
    if len(label) < 3:
        return ""
    return _capitalized_match(r"\b" + r"[\W_]{0,2}".join(map(re.escape, label)) + r"\b", text)


def company_by_rules(sender: str, text: str) -> str:
    sender = flat(sender)
    addr = re.search(r"([\w.+-]+)@([\w.-]+)", sender)
    local, domain = (addr.group(1).lower(), addr.group(2).lower()) if addr else ("", "")
    is_ats = any(domain.endswith(d) for d in ATS_DOMAINS)

    # 1. The sender's display name, minus words like "Recruiting Team" ("Notion's Recruiting Team").
    display = sender.split("<")[0].strip().strip('"').strip()
    name = DISPLAY_NOISE.sub("", display).strip(" -\"'")
    name = re.sub(r"\s+", " ", name)
    if name and "@" not in name and name.lower() not in PLATFORM_NAMES and company_ok(name):
        found = _capitalized_match(r"\b" + re.escape(name) + r"\b", text)
        if found:
            return found
    # 2. The sender's domain (anduril.com -> Anduril). Workday mail: the part before @ (geaerospace@).
    label = local if domain.endswith("myworkday.com") else ("" if is_ats else
                                                           (domain.split(".")[-2] if "." in domain else ""))
    label = DOMAIN_SUFFIX.sub("", re.sub(r"[^a-z]", "", label))
    found = _find_spelling(label, text)
    if found:
        return found
    # 3. Phrases in the text ("thank you for applying to CodeRabbit", "role at Rippling").
    for pat in COMPANY_PHRASES:
        for m in pat.finditer(text):
            c = m.group(1).split(". ")[0]  # stop at a sentence end ("Airbnb. Want ...")
            c = re.sub(r"( and| of|[.,!'\u2019])+$", "", c).strip()
            if company_ok(c) and c.lower() not in PLATFORM_NAMES:
                return c
    return ""


# --- role rules -------------------------------------------------------------------------------

R = r"(?P<r>[A-Z0-9\[(][^!?]{2,140}?)"  # the role: starts with a capital, digit or bracket
END = r"(?: (?:role|position|opening|job)\b| at [A-Z]| with [A-Z]|\. |\.$| has been| at this time)"
ROLE_PATTERNS = [re.compile(p) for p in (
    r"\b(?:Position|Job Title|Role|Ref): (?:\d+ - )?" + R + r"(?= Job Number| Job ID| Location| Application Date| Dear |$)",
    r"\bposition of " + R + END,
    r"\b(?:application|applying|applied|apply) (?:for|to) (?:the |our |a |an )?(?:position of |following position: ?)?" + R + END,
    r"\bcandidacy for (?:the |our )?(?:current )?" + R + END,
    r"\binterest in (?:the |our )?(?:position of )?" + R + r"(?: (?:role|position|opening)\b)?(?: at | with )[A-Z]",
    r"\b(?:the|our) " + R + r" (?:role|opening|position)\b",
)]
SUBJECT_ROLE = re.compile(
    r"^(?:your application for|thank you for applying to (?:the )?|thank you (?:in|for) your interest in"
    r"|application update: ?|update regarding your application for|your application - |follow up on your interest in"
    r"|thanks for taking the|your hackerrank) (?P<r>.+?)(?: at [A-Z].*| test invitation| test)?$", re.I)


def role_by_rules(subject: str, body: str) -> str:
    for pat in ROLE_PATTERNS:
        for m in pat.finditer(body):
            r = trim_ids(m.group("r"))
            if role_ok(r):
                return r
    m = SUBJECT_ROLE.search(subject)
    if m:
        r = trim_ids(m.group("r"))
        if role_ok(r):
            return r
    return ""


# --- LLM fallback -----------------------------------------------------------------------------

EXTRACT_PROMPT = """From a job-application email, copy two things exactly as they are written in the email:
- company: the employer the student applied to. Not the hiring platform (Workday, Greenhouse, Ashby, HackerRank, CodeSignal, WayUp, iCIMS).
- role: the exact job title the email names.
If the email does not name one of them, answer with an empty string for it. Never guess or rewrite."""
EXTRACT_SCHEMA = {"type": "object", "properties": {"company": {"type": "string"}, "role": {"type": "string"}},
                  "required": ["company", "role"]}


def llm_extract(subject: str, body: str, sender: str, model: str) -> dict:
    """Returns {company, role}, each "" unless the model's answer is found in the email."""
    email_text = f"{sender}\n{subject}\n{body}"
    try:
        raw, _ = _ask(model, f"From: {sender}\nSubject: {subject}\n\n{body[:2000]}", 0.0,
                      system=EXTRACT_PROMPT, schema=EXTRACT_SCHEMA)
        ans = json.loads(raw)
    except (OSError, TimeoutError, json.JSONDecodeError):
        return {"company": "", "role": ""}
    company = str(ans.get("company", "")).strip()
    role = trim_ids(str(ans.get("role", "")).strip())
    return {"company": company if in_email(company, email_text) and company_ok(company) else "",
            "role": role if in_email(role, email_text) and role_ok(role) else ""}


# --- entry point ------------------------------------------------------------------------------

def extract(subject: str, body: str, sender: str, model: str = "qwen3:8b", use_llm: bool = True) -> dict:
    start = time.time()
    subject_f, body_f = flat(subject), flat(body)
    text = f"{subject_f}\n{body_f}"
    company, role = company_by_rules(sender, text), role_by_rules(subject_f, body_f)
    out = {"company": company, "role": role,
           "company_source": "rules" if company else "none", "role_source": "rules" if role else "none"}
    if use_llm and not (company and role):  # the LLM runs only for what the rules missed
        ans = llm_extract(subject_f, body_f, flat(sender), model)
        for key in ("company", "role"):
            if not out[key] and ans[key]:
                out[key], out[f"{key}_source"] = ans[key], "llm"
    out["seconds"] = time.time() - start
    return out
