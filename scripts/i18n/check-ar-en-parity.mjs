#!/usr/bin/env node
// en -> ar key parity gate for packages/i18n/locales/{en,ar}/common.json.
// Fails (exit 1) if any en key is missing from ar. Warns (exit 0) when an ar value equals its en value.
// Usage: node scripts/i18n/check-ar-en-parity.mjs [localesDir]
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const dir = process.argv[2] ? resolve(process.argv[2]) : join(root, "packages/i18n/locales");

const flatten = (obj, prefix = "", out = {}) => {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === "object" && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = v;
  }
  return out;
};
const load = (lng) => flatten(JSON.parse(readFileSync(join(dir, lng, "common.json"), "utf8")));

const en = load("en");
const ar = load("ar");

const missing = Object.keys(en).filter((k) => !(k in ar));
const identical = Object.keys(en).filter(
  (k) => k in ar && typeof en[k] === "string" && ar[k] === en[k] && /\p{L}/u.test(en[k])
);

for (const k of identical) console.warn(`::warning::ar value identical to en: ${k}`);
console.log(`en keys: ${Object.keys(en).length}, ar keys: ${Object.keys(ar).length}, missing in ar: ${missing.length}, identical (warn): ${identical.length}`);

if (missing.length) {
  for (const k of missing) console.error(`::error::missing in ar/common.json: ${k}`);
  process.exit(1);
}
