// Test-only harness. Click the toolbar button: it opens each page from the local server's list in a new tab,
// waits for the page to finish building, takes a snapshot in every frame, sends it to the server, closes the tab.
const SERVER = "http://127.0.0.1:8765";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function waitForLoad(tabId, timeoutMs = 30000) {
  return new Promise((resolve) => {
    const done = () => { chrome.tabs.onUpdated.removeListener(listener); clearTimeout(timer); resolve(); };
    const listener = (id, info) => { if (id === tabId && info.status === "complete") done(); };
    const timer = setTimeout(done, timeoutMs);
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function snapAllFrames(tabId) {
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["snapshot.js"] });
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => globalThis.JobLoggerSnapshot.takeSnapshot(),
  });
  return results.map((r) => ({ frameId: r.frameId, ...r.result }));
}

async function run() {
  const pages = await (await fetch(`${SERVER}/pages`)).json();
  chrome.action.setBadgeText({ text: "0" });
  let n = 0;
  for (const page of pages) {
    const out = { ...page, frames: [], error: null, takenAt: new Date().toISOString() };
    let tab;
    try {
      tab = await chrome.tabs.create({ url: page.url, active: true });
      await waitForLoad(tab.id);
      await sleep(5000); // script-built pages (Workday, Oracle, Tesla) keep drawing after "load"
      out.frames = await snapAllFrames(tab.id);
      const top = out.frames.find((f) => f.frameId === 0);
      if (top && !top.jsonld.length && !top.headings.length) { // still empty: give it longer once
        await sleep(7000);
        out.frames = await snapAllFrames(tab.id);
      }
    } catch (e) {
      out.error = String(e);
    }
    await fetch(`${SERVER}/snapshot`, { method: "POST", body: JSON.stringify(out) });
    if (tab) await chrome.tabs.remove(tab.id).catch(() => {});
    chrome.action.setBadgeText({ text: String(++n) });
  }
  chrome.action.setBadgeText({ text: "done" });
}

chrome.action.onClicked.addListener(() => { run(); });
