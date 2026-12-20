// Task 7: checks the worker's message gate (who may send what) by running worker.js in Node with a stand-in
// Chrome API. No Google calls. Run: node tools/task7/gate-check.js
const fs = require("fs"), vm = require("vm"), path = require("path");
const dir = path.join(__dirname, "..", "..", "extension");
const store = { local: {}, session: {} };
const area = (k) => ({ get: async (key) => key == null ? { ...store[k] } : (typeof key === "string" ? { [key]: store[k][key] } : Object.fromEntries(key.map(x => [x, store[k][x]]))), set: async (o) => Object.assign(store[k], o), remove: async () => {} });
let listener;
const chrome = { runtime: { id: "X", getURL: (p) => "chrome-extension://X/" + p, onMessage: { addListener: (f) => listener = f }, openOptionsPage() {} },
  storage: { local: area("local"), session: area("session") }, identity: {}, tabs: { onCreated: { addListener() {} }, onRemoved: { addListener() {} }, sendMessage: async () => {} }, action: { onClicked: { addListener() {} } } };
const ctx = { chrome, console, crypto: globalThis.crypto, fetch, URL, setTimeout, clearTimeout };
ctx.globalThis = ctx; ctx.self = ctx;
ctx.importScripts = (...fs_) => fs_.forEach((f) => vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), ctx));
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(dir, "worker.js"), "utf8"), ctx);
const sender = { id: "X", tab: { id: 7, url: "https://jobs.lever.co/x" }, frameId: 0, url: "https://jobs.lever.co/x" };
listener({ type: "cardNonce" }, sender, (r) => console.log("cardNonce ->", JSON.stringify(r)));
const call = (msg, s) => new Promise((r) => listener(msg, s, r));
(async () => {
  const tab = { id: 7, url: "https://jobs.lever.co/x" };
  const opts = { id: "X", tab: { id: 9, url: "chrome-extension://X/options.html" }, frameId: 0, url: "chrome-extension://X/options.html" };
  console.log("setup tab, unhideSite:", JSON.stringify(await call({ type: "unhideSite", site: "a" }, opts)));
  console.log("page script, logJob:", JSON.stringify(await call({ type: "logJob", job: {} }, { id: "X", tab, frameId: 0, url: tab.url })));
  const cardS = { id: "X", tab, frameId: 42, url: "chrome-extension://X/card.html#zzz" };
  console.log("unclaimed card, hideSite:", JSON.stringify(await call({ type: "hideSite", siteKey: "s" }, cardS)));
  const n = await call({ type: "cardNonce" }, { id: "X", tab, frameId: 0, url: tab.url });
  console.log("card claims with code:", JSON.stringify(await call({ type: "claimCard", nonce: n.nonce }, cardS)));
  console.log("same code again (copy on a site):", JSON.stringify(await call({ type: "claimCard", nonce: n.nonce }, { ...cardS, frameId: 43 })));
  console.log("claimed card, hideSite:", JSON.stringify(await call({ type: "hideSite", siteKey: "s" }, cardS)));
  console.log("other frame, hideSite:", JSON.stringify(await call({ type: "hideSite", siteKey: "s" }, { ...cardS, frameId: 43 })));
})();
