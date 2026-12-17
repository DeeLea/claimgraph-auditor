// ClaimGraph Auditor — automated tests. Run with: npm test
// Assertions throw, so a failure makes the test run exit non-zero.

import assert from "node:assert/strict";
import { run } from "./method.js";

const W = (digit: string) => `0x${digit.repeat(40)}`;
const F = (letter: string) => `0x${letter.repeat(40)}`;
const HEADER = "wallet,amount,claimed_at,funding_source";
const row = (wallet: string, amount: number, time: string, funder: string) =>
  `${wallet},${amount},2026-12-17T${time}Z,${funder}`;

function section(report: string, title: string): string {
  const start = report.indexOf(`## ${title}`);
  assert.ok(start >= 0, `report has a ${title} section`);
  const rest = report.slice(start + title.length + 3);
  const next = rest.indexOf("\n## ");
  return next >= 0 ? rest.slice(0, next) : rest;
}
function total(report: string, label: string): number {
  const match = new RegExp(`- ${label}: (\\d+)`).exec(report);
  assert.ok(match, `report has a ${label} total`);
  return Number(match[1]);
}

// 1. Three wallets, one funder, same amount inside 10 minutes: remove.
//    An unrelated wallet is kept.
const sample = [
  HEADER,
  row(W("1"), 100, "10:00:00", F("a")),
  row(W("2"), 100, "10:01:00", F("a")),
  row(W("3"), 100, "10:02:00", F("a")),
  row(W("4"), 250, "12:30:00", F("b")),
].join("\n");
const report = await run(sample);
assert.ok(section(report, "Remove").includes(W("1")));
assert.ok(section(report, "Remove").includes(W("2")));
assert.ok(section(report, "Remove").includes(W("3")));
assert.ok(section(report, "Keep").includes(W("4")));
assert.ok(report.includes("SHARED_FUNDER"));
assert.ok(report.includes("BURST_SAME_AMOUNT"));

// 2. Totals reconcile to the input row count.
assert.equal(total(report, "Keep"), 1);
assert.equal(total(report, "Review"), 0);
assert.equal(total(report, "Remove"), 3);
assert.equal(total(report, "Invalid"), 0);

// 3. Shared funder alone is review, never remove and never keep.
const funderOnly = [HEADER, row(W("1"), 100, "10:00:00", F("a")), row(W("2"), 300, "18:00:00", F("a"))].join("\n");
const funderReport = await run(funderOnly);
assert.ok(section(funderReport, "Review").includes(W("1")));
assert.equal(total(funderReport, "Remove"), 0);

// 4. Same-amount burst alone is review.
const burstOnly = [
  HEADER,
  row(W("1"), 100, "10:00:00", F("a")),
  row(W("2"), 100, "10:03:00", F("b")),
  row(W("3"), 100, "10:06:00", F("c")),
].join("\n");
assert.ok(section(await run(burstOnly), "Review").includes(W("2")));

// 5. Duplicate wallet rows are remove.
const duplicate = [HEADER, row(W("1"), 100, "10:00:00", F("a")), row(W("1"), 100, "11:00:00", F("b"))].join("\n");
assert.ok(section(await run(duplicate), "Remove").includes(W("1")));

// 6. The one-line client format: prose, then semicolon-separated rows.
const oneLine =
  "Audit this airdrop claim list. Return clusters with evidence: " +
  [HEADER, row(W("1"), 100, "10:00:00", F("a")), row(W("2"), 100, "10:01:00", F("a")), row(W("3"), 100, "10:02:00", F("a")), row(W("4"), 250, "12:30:00", F("b"))].join("; ");
assert.equal(total(await run(oneLine), "Remove"), 3);

// 7. Malformed rows are counted, not guessed.
const messy = [HEADER, row(W("1"), 100, "10:00:00", F("a")), `not-a-wallet,100,2026-12-17T10:00:00Z,${F("a")}`].join("\n");
assert.equal(total(await run(messy), "Invalid"), 1);

// 8. No CSV is a clear error, and the same input gives identical output.
await assert.rejects(async () => run("please audit my airdrop"));
assert.equal(await run(sample), report);

console.log(report);
console.log("\nAll ClaimGraph Auditor tests passed.");
