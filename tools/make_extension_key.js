// Makes the extension's key pair once, so its ID never changes (the Google sign-in client is tied to the ID).
// Private half: ~/.emailtracker/extension-key.pem (outside the repo). Public half: printed for manifest.json "key".
// Run: node tools/make_extension_key.js   (refuses to overwrite an existing key; then only prints the ID again)
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const KEY = path.join(os.homedir(), ".emailtracker", "extension-key.pem");

if (!fs.existsSync(KEY)) {
  const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  fs.writeFileSync(KEY, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  console.log(`new key written to ${KEY}`);
}

const publicDer = crypto.createPublicKey(fs.readFileSync(KEY)).export({ type: "spki", format: "der" });
// Chrome's extension ID: first 16 bytes of SHA-256 of the public key, each hex digit 0-f written as a letter a-p.
const id = crypto.createHash("sha256").update(publicDer).digest("hex").slice(0, 32)
  .replace(/[0-9a-f]/g, (c) => String.fromCharCode(97 + parseInt(c, 16)));

console.log(`manifest "key": ${publicDer.toString("base64")}`);
console.log(`extension ID:   ${id}`);
