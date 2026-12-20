// Turns the logo drawings into the PNG icons Chrome needs, using headless Chrome.
// 16 and 32 px use the simpler drawing (logo-small.svg); 48 and 128 px use the full one (logo.svg).
// Run: node tools/make_icons.js   (rerun only if the drawings change)
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const dir = path.join(__dirname, "..", "extension", "icons");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "icons-"));

for (const [size, file] of [[16, "logo-small.svg"], [32, "logo-small.svg"], [48, "logo.svg"], [128, "logo.svg"]]) {
  const svg = fs.readFileSync(path.join(dir, file), "utf8").replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`);
  const page = path.join(tmp, `${size}.html`);
  fs.writeFileSync(page, `<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  const out = path.join(dir, `icon-${size}.png`);
  execFileSync(CHROME, ["--headless", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000",
    `--window-size=${size},${size}`, `--screenshot=${out}`, "file:///" + page.replace(/\\/g, "/")], { stdio: "ignore" });
  console.log(`icon-${size}.png`, fs.statSync(out).size, "bytes");
}
