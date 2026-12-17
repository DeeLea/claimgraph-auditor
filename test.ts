// ClaimGraph Auditor — automated tests. Run with: npm test
// Assertions throw, so a failure makes the test run exit non-zero.

import assert from "node:assert/strict";
import { auditClaims } from "./method.ts";
import { renderReport } from "./report.ts";

const W = (digit: string) => `0x${digit.repeat(40)}`;
const F = (letter: string) => `0x${letter.repeat(40)}`;
const HEADER = "wallet,amount,claimed_at,funding_source";
const row = (wallet: string, amount: number, time: string, funder: string) =>
  `${wallet},${amount},2026-12-17T${time}Z,${funder}`;
const verdictOf = (input: string, wallet: string) =>
  auditClaims(input).verdicts.find((v) => v.wallet === wallet)?.recommendation;

// 1. Three wallets, one funder, same amount inside 10 minutes: remove.
//    An unrelated wallet is kept and lands on the clean list.
const sample = [
  HEADER,
  row(W("1"), 100, "10:00:00", F("a")),
  row(W("2"), 100, "10:01:00", F("a")),
  row(W("3"), 100, "10:02:00", F("a")),
  row(W("4"), 250, "12:30:00", F("b")),
].join("\n");
const sampleResult = auditClaims(sample);
assert.equal(sampleResult.clusters.length, 1);
assert.deepEqual(sampleResult.clusters[0].wallets, [W("1"), W("2"), W("3")]);
assert.equal(verdictOf(sample, W("1")), "remove");
assert.equal(verdictOf(sample, W("4")), "keep");
assert.deepEqual(sampleResult.keepList, [W("4")]);

// 2. Totals reconcile to the input row count.
const t = sampleResult.totals;
assert.equal(t.input, t.keep + t.review + t.remove + t.invalid);
assert.deepEqual(t, { input: 4, keep: 1, review: 0, remove: 3, invalid: 0 });

// 3. Shared funder alone is review, never remove and never keep.
const funderOnly = [HEADER, row(W("1"), 100, "10:00:00", F("a")), row(W("2"), 300, "18:00:00", F("a"))].join("\n");
assert.equal(verdictOf(funderOnly, W("1")), "review");
assert.equal(verdictOf(funderOnly, W("2")), "review");

// 4. Same-amount burst alone is review.
const burstOnly = [
  HEADER,
  row(W("1"), 100, "10:00:00", F("a")),
  row(W("2"), 100, "10:03:00", F("b")),
  row(W("3"), 100, "10:06:00", F("c")),
].join("\n");
assert.equal(verdictOf(burstOnly, W("2")), "review");

// 5. Duplicate wallet rows are remove, and totals count rows not wallets.
const duplicate = [HEADER, row(W("1"), 100, "10:00:00", F("a")), row(W("1"), 100, "11:00:00", F("b"))].join("\n");
assert.equal(verdictOf(duplicate, W("1")), "remove");
assert.deepEqual(auditClaims(duplicate).totals, { input: 2, keep: 0, review: 0, remove: 2, invalid: 0 });

// 6. The one-line client format: prose, then semicolon-separated rows.
const oneLine =
  "Audit this airdrop claim list. Return clusters with evidence: " +
  [HEADER, row(W("1"), 100, "10:00:00", F("a")), row(W("2"), 100, "10:01:00", F("a")), row(W("3"), 100, "10:02:00", F("a")), row(W("4"), 250, "12:30:00", F("b"))].join("; ");
assert.deepEqual(auditClaims(oneLine).totals, t);

// 7. Malformed rows are counted, not guessed.
const messy = [HEADER, row(W("1"), 100, "10:00:00", F("a")), "not-a-wallet,100,2026-12-17T10:00:00Z," + F("a"), row(W("2"), -5, "10:00:00", F("a"))].join("\n");
assert.equal(auditClaims(messy).totals.invalid, 2);
assert.equal(auditClaims(messy).totals.input, 3);

// 8. No CSV is a clear error, and the same input gives identical output.
assert.throws(() => auditClaims("please audit my airdrop"), /No claim CSV found/);
assert.equal(renderReport(auditClaims(sample)), renderReport(auditClaims(sample)));

console.log(renderReport(sampleResult));
console.log("\nAll ClaimGraph Auditor tests passed.");
