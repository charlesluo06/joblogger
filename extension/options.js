// @ts-check
// Setup page (task 3 skeleton). It only shows things and sends clicks to the worker; the worker talks to Google.
const $ = (id) => /** @type {HTMLInputElement} */ (document.getElementById(id));

const REASONS = {
  "bad-link": "That doesn't look like a Google Sheets link.",
  "signed-out": "Not signed in. Check that Chrome is signed in to the Google account that can edit the sheet.",
  "no-access": "This Google account can't open that sheet. Ask for edit access or use another sheet.",
  "not-found": "No sheet found at that link.",
  offline: "Can't reach Google. Check the internet connection and try again.",
};

chrome.storage.local.get("setup").then(({ setup }) => {
  if (setup?.sheetId) $("link").value = `https://docs.google.com/spreadsheets/d/${setup.sheetId}/edit`;
  if (setup?.tab) $("tab").value = setup.tab;
});

$("read").addEventListener("click", async () => {
  const out = $("result");
  out.className = "";
  out.textContent = "Working…";
  const res = await chrome.runtime.sendMessage({ type: "readHeader", sheetLink: $("link").value, tab: $("tab").value.trim() });
  if (res.ok) {
    out.textContent = `Sheet: ${res.title}\nTabs: ${res.tabs.join(", ")}\nHeader row of "${res.tab}":\n` +
      res.header.map((h, i) => `  ${String.fromCharCode(65 + i)}: ${h}`).join("\n");
  } else {
    out.className = "bad";
    out.textContent = (REASONS[res.reason] || "Something went wrong.") + (res.detail ? `\n(${res.detail})` : "");
  }
});
