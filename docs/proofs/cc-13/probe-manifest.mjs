#!/usr/bin/env node
/**
 * CC-13 probe manifest (WC-TW-7c, t_e11fbca6): the cross-org probes per surface, and a check that
 * every listed probe is declared in its file (no skip/todo; it.failing counts as a defect probe). Pure node, no install, no DB.
 *   node docs/proofs/cc-13/probe-manifest.mjs            verify, print counts, exit 1 on any gap
 *   node docs/proofs/cc-13/probe-manifest.mjs --json     verify and write probe-manifest.json
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const SURFACES = {
  pages: ["apps/web/test/cc13/pages.integration-test.ts", "apps/web/test/cc13/pages-slug-gaps.integration-test.ts"],
  trpc: ["apps/web/test/cc13/trpc.integration-test.ts", "apps/web/test/cc13/negative/invitations.integration-test.ts", "apps/web/test/cc13/negative/key-scopes.integration-test.ts", "apps/web/test/cc13/negative/rr-pools.integration-test.ts"],
  apiV2: ["apps/api/v2/src/modules/auth/tw-org-scope/cc13-cross-org.e2e-spec.ts"],
  // webhook-config legs: tRPC viewer.webhook.* and the pages webhook/[id] probes, plus API v2 /v2/webhooks
  webhook: { from: ["trpc", "pages", "apiV2"], match: /webhook/i },
  publicSlug: ["apps/web/test/cc13/public-slug.integration-test.ts"],
};
const declRe = /^\s*(it|test)(\.(skip|todo|only|fails|failing|concurrent))?\(\s*(["'`])((?:\\.|(?!\4).)*)\4/gm;
const probesIn = (f) => {
  const src = fs.readFileSync(path.join(root, f), "utf8");
  const out = [];
  for (const m of src.matchAll(declRe)) out.push({ file: f, name: m[5], skipped: m[3] === "skip" || m[3] === "todo", defect: m[3] === "failing" });
  return out;
};
const out = { cc: "CC-13", card: "t_e11fbca6", sha: execSync("git rev-parse HEAD", { cwd: root }).toString().trim(), surfaces: {} };
let bad = 0;
for (const [s, v] of Object.entries(SURFACES)) {
  const list = Array.isArray(v)
    ? v.flatMap(probesIn)
    : v.from.flatMap((k) => out.surfaces[k].probes).filter((p) => v.match.test(p.name) || v.match.test(p.file));
  const skipped = list.filter((p) => p.skipped);
  bad += skipped.length + (list.length ? 0 : 1);
  // it.failing = named defect-probe class: counted as a probe (never as skipped), reported separately
  const defects = list.filter((p) => p.defect).length;
  out.surfaces[s] = { count: list.length, skipped: skipped.length, defects, probes: list.map(({ file, name, defect }) => ({ file, name, ...(defect ? { defect: true } : {}) })) };
  console.log(`${list.length && !skipped.length ? "OK  " : "FAIL"} ${s}: ${list.length} probes (${defects} expected-failing defect probes), ${skipped.length} skipped`);
}
if (process.argv.includes("--json"))
  fs.writeFileSync(path.join(root, "docs/proofs/cc-13/probe-manifest.json"), JSON.stringify(out, null, 2) + "\n");
console.log(bad ? "CC-13 manifest: FAIL" : "CC-13 manifest: PASS");
process.exit(bad ? 1 : 0);
