// @ts-check
/**
 * Text helpers shared by the reader and the duplicate check.
 * Ported from classifier/extract.py (normalize, trim_ids), plus HTML-code decoding.
 * Runs in Chrome (sets globalThis.JobLoggerText) and in Node (module.exports).
 */
(function (root) {
  const NAMED = {
    amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "\u2013", mdash: "\u2014",
    rsquo: "\u2019", lsquo: "\u2018", rdquo: "\u201d", ldquo: "\u201c", hellip: "\u2026", reg: "\u00ae",
    trade: "\u2122", copy: "\u00a9", middot: "\u00b7", bull: "\u2022",
  };

  /** Turn HTML codes like "&amp;" or "&#39;" back into characters. Runs up to 3 times for double-encoded text. */
  function decodeEntities(s) {
    let out = String(s ?? "");
    for (let i = 0; i < 3; i++) {
      const next = out.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code) => {
        if (code[0] === "#") {
          const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
          return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : m;
        }
        const named = NAMED[code.toLowerCase()];
        return named ?? m;
      });
      if (next === out) break;
      out = next;
    }
    return out;
  }

  /** One clean line: HTML codes decoded, tags dropped, odd spaces collapsed. */
  function cleanText(s) {
    return decodeEntities(s).replace(/<[^>]*>/g, " ").replace(/[\s\u00a0\u200b]+/g, " ").trim();
  }

  /** The matching key: two values are "the same" only if their keys are equal. Typing differences only. */
  function normalize(s) {
    return cleanText(s)
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\u2010-\u2015\u2212]/g, "-") // every kind of dash becomes "-"
      .replace(/\s+/g, " ")
      .replace(/^[\s.,;:!-]+|[\s.,;:!-]+$/g, "");
  }

  // Job IDs: "ID: 10552937", R67740, JR2026520976, 200063140. Not years: a bare number needs 5+ digits.
  const ID_TOKEN = String.raw`(?<![A-Za-z0-9])(?:(?:job )?id:?\s*#?\s*\d[\d-]{3,}|(?:jr|r)\d{4,}|\d{5,})`;
  const ID_START = new RegExp(String.raw`^[\s(]*${ID_TOKEN}[\s)]*-?\s*`, "i");
  const ID_END = new RegExp(String.raw`[\s,(]*${ID_TOKEN}[\s)]*$`, "i");

  /** Drop job-ID tokens stuck to the start or end of a title (PRD F2's one exception). */
  function trimIds(t) {
    let r = t;
    for (let i = 0; i < 3; i++) {
      r = r.replace(ID_START, "").replace(ID_END, "").replace(/^[\s.,;:\-\u2013]+|[\s.,;:\-\u2013]+$/g, "");
    }
    return r;
  }

  // Query parts that name the job itself (Stripe's gh_jid, Eightfold's pid, Taleo's job); everything else
  // (utm_source, ref, src, gh_src, fbclid, jr_id...) is tracking and is dropped before comparing links.
  const JOB_PARAMS = /^(gh_jid|jobid|job_id|jobseqno|pid|job|id|req|reqid|requisitionid|jid)$/i;

  /** The key two links are compared by: host and path without "www." or trailing "/", plus job-naming query parts. */
  function linkKey(url) {
    let u;
    try { u = new URL(String(url).trim()); } catch { return String(url ?? "").trim().toLowerCase(); }
    const keep = [...u.searchParams.entries()].filter(([k]) => JOB_PARAMS.test(k)).sort(([a], [b]) => a.localeCompare(b));
    const path = u.pathname.replace(/\/+$/, "").toLowerCase();
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}${path}${keep.length ? "?" + keep.map(([k, v]) => `${k.toLowerCase()}=${v}`).join("&") : ""}`;
  }

  const api = { decodeEntities, cleanText, normalize, trimIds, linkKey };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.JobLoggerText = api;
})(globalThis);
