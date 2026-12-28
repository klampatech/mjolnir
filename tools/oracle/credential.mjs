#!/usr/bin/env node
// tools/oracle/credential.mjs — compute the original client's 96-char
// credential command line.
//
// Re-expressed from the launcher's own source (`GunBoundLoginParameters`):
// AES-128-ECB, no padding, 128-bit blocks; key
// FA EE 85 F2 40 73 D9 16 13 90 19 7F 6E 56 2A 67; three plaintext blocks —
// username zero-padded to 16 ASCII bytes, password zero-padded to 16 ASCII
// bytes, and sixteen zero bytes — encrypted, concatenated (48 bytes) and
// hex-uppercased (96 characters).
//
// Usage: node tools/oracle/credential.mjs <username> <password>

import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

export const CREDENTIAL_KEY_HEX = "FAEE85F24073D9161390197F6E562A67";
export const CREDENTIAL_KEY = Buffer.from(CREDENTIAL_KEY_HEX, "hex");

function paddedBlock(value) {
  const out = Buffer.alloc(16, 0);
  const bytes = Buffer.from(String(value), "ascii");
  bytes.copy(out, 0, 0, Math.min(bytes.length, 16));
  return out;
}

export function computeCredential(username, password) {
  const plain = Buffer.concat([
    paddedBlock(username),
    paddedBlock(password),
    Buffer.alloc(16, 0),
  ]);
  const cipher = crypto.createCipheriv("aes-128-ecb", CREDENTIAL_KEY, null);
  cipher.setAutoPadding(false);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  return encrypted.toString("hex").toUpperCase();
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  const [username, password] = process.argv.slice(2);
  if (username === undefined || password === undefined) {
    console.error("usage: credential.mjs <username> <password>");
    process.exit(2);
  }
  console.log(computeCredential(username, password));
}
