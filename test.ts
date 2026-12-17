/*
 * TEST · runs your method on a real example, without Elyra.
 * Run it with: npm test
 * This file now runs the auditor on several realistic claim lists, asserts the
 * expected behaviour, and prints the Markdown report returned by `run`.
 * If any assertion fails the process exits with a non‑zero code.
 */
import { strict as assert } from "assert";
import { run } from "./method.js";

// Helper to log a report with a header
async function logReport(header: string, csv: string) {
  console.log(`\n=== ${header} ===`);
  const report = await run(csv);
  console.log(report);
  return report;
}

// Very small parser to extract the wallet lists and totals from the markdown report
function extractReport(report: string) {
  const keep: string[] = [];
  const review: string[] = [];
  const remove: string[] = [];
  const invalid: string[] = [];
  const totals: Record<string, number> = { Keep: 0, Review: 0, Remove: 0, Invalid: 0 };
  const lines = report.split(/\r?\n/);
  let mode: "none" | "keep" | "review" | "remove" | "invalid" = "none";
  for (const line of lines) {
    if (/^##?\s*Keep/i.test(line)) mode = "keep";
    else if (/^##?\s*Review/i.test(line)) mode = "review";
    else if (/^##?\s*Remove/i.test(line)) mode = "remove";
    else if (/^##?\s*Invalid/i.test(line)) mode = "invalid";
    else if (/^-\s*Review:\s*(\d+)/i.test(line)) {
      const m = line.match(/-\s*Review:\s*(\d+)/i);
      if (m) totals.Review = Number(m[1]);
    } else if (/^-\s*Keep:\s*(\d+)/i.test(line)) {
      const m = line.match(/-\s*Keep:\s*(\d+)/i);
      if (m) totals.Keep = Number(m[1]);
    } else if (/^-\s*Remove:\s*(\d+)/i.test(line)) {
      const m = line.match(/-\s*Remove:\s*(\d+)/i);
      if (m) totals.Remove = Number(m[1]);
    } else if (/^-\s*Invalid:\s*(\d+)/i.test(line)) {
      const m = line.match(/-\s*Invalid:\s*(\d+)/i);
      if (m) totals.Invalid = Number(m[1]);
    } else if (/^\s*[-*+]\s+0x[0-9a-fA-F]{40}/.test(line)) {
      const wallet = line.replace(/^\s*[-*+]\s+/, "").trim();
      if (mode === "keep") keep.push(wallet);
      else if (mode === "review") review.push(wallet);
      else if (mode === "remove") remove.push(wallet);
      else if (mode === "invalid") invalid.push(wallet);
    }
  }
  return { keep, review, remove, invalid, totals };
}

async function main() {
  // 1. Two wallets sharing the same funder – should be Review (not Remove)
  const csv1 = `wallet,amount,claimed_at,funding_source\n"0x1111111111111111111111111111111111111111",100,2026-12-17T10:00:00Z,0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n"0x2222222222222222222222222222222222222222",100,2026-12-17T10:05:00Z,0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`;

  // 2. Three wallets with same amount within 10 minutes – Review (different funders)
  const csv2 = `wallet,amount,claimed_at,funding_source\n"0x3333333333333333333333333333333333333333",50,2026-12-17T11:00:00Z,0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\n"0x4444444444444444444444444444444444444444",50,2026-12-17T11:05:00Z,0xcccccccccccccccccccccccccccccccccccccccc\n"0x5555555555555555555555555555555555555555",50,2026-12-17T11:07:00Z,0xdddddddddddddddddddddddddddddddddddddddd`;

  // 3. Cluster of three wallets sharing funder and amount within 10 minutes – Remove
  const csv3 = `wallet,amount,claimed_at,funding_source\n"0x6666666666666666666666666666666666666666",200,2026-12-17T12:00:00Z,0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee\n"0x7777777777777777777777777777777777777777",200,2026-12-17T12:05:00Z,0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee\n"0x8888888888888888888888888888888888888888",200,2026-12-17T12:07:00Z,0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee\n"0x9999999999999999999999999999999999999999",300,2026-12-17T12:10:00Z,0xffffffffffffff000000000000000000000000`;

  // 4. Mixed list with duplicate row – duplicate should be Remove, isolated kept, malformed counted invalid
  const csv4 = `wallet,amount,claimed_at,funding_source\n"0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",150,2026-12-17T13:00:00Z,0x1111111111111111111111111111111111111111\n"0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",150,2026-12-17T13:00:00Z,0x1111111111111111111111111111111111111111\n"0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",400,2026-12-17T13:05:00Z,0x2222222222222222222222222222222222222222\n"0xcccccccccccccccccccccccccccccccccccccccc",invalid_amount,2026-12-17T13:10:00Z,0x3333333333333333333333333333333333333333`;

  // 5. One‑line semicolon separated format (client test request)
  const csv5 = `wallet,amount,claimed_at,funding_source;0xdddddddddddddddddddddddddddddddddddddddd,150,2026-12-17T14:00:00Z,0x4444444444444444444444444444444444444444`;

  // 6. Empty input – should throw a clear error
  const csvEmpty = ``;

  // ---- Assertions ----
  // 1. Shared funder cluster appears in Review, not Remove
  const report1 = await logReport("Shared funder – Review", csv1);
  const { keep: keep1, review: review1, remove: remove1, totals: totals1 } = extractReport(report1);
  assert.equal(review1.length, 2, "Both wallets should be listed under Review");
  assert.equal(remove1.length, 0, "No wallets should be listed under Remove");
  assert.equal(totals1.Review, 2, "Review total should be 2");

  // 2. Burst same amount within 10 minutes appears in Review, not Remove
  const report2 = await logReport("Burst same amount – Review", csv2);
  const { review: review2, remove: remove2, totals: totals2 } = extractReport(report2);
  assert.equal(review2.length, 3, "All three wallets should be under Review");
  assert.equal(remove2.length, 0, "No wallets should be under Remove");
  assert.equal(totals2.Review, 3, "Review total should be 3");

  // 3. Cluster of three wallets sharing funder & amount within 10 minutes should be Remove
  const report3 = await logReport("Cluster removal", csv3);
  const { remove: remove3, keep: keep3, totals: totals3 } = extractReport(report3);
  assert.equal(remove3.length, 3, "Three clustered wallets must be listed for removal");
  assert.ok(!keep3.includes("0x6666666666666666666666666666666666666666"), "Clustered wallets must not be in Keep");
  assert.equal(totals3.Remove, 3, "Remove total should be 3");

  // 4. Mixed list – duplicate removed, isolated kept, malformed counted invalid
  const report4 = await logReport("Mixed list with duplicate and invalid", csv4);
  const { keep: keep4, remove: remove4, invalid: invalid4, totals: totals4 } = extractReport(report4);
  // isolated wallet
  assert.ok(keep4.includes("0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"), "Isolated wallet must be in Keep");
  // duplicate wallet removed
  assert.ok(remove4.includes("0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), "Duplicate wallet should be in Remove");
  // malformed row counted as invalid
  assert.ok(invalid4.length > 0, "There should be at least one invalid entry");
  assert.equal(totals4.Invalid, 1, "Invalid total should be 1");

  // 5. One‑line semicolon format parses and keeps the single wallet
  const report5 = await logReport("Semicolon one‑line format", csv5);
  const { keep: keep5, totals: totals5 } = extractReport(report5);
  assert.equal(keep5.length, 1, "Single wallet from one‑line input should be kept");
  assert.ok(keep5[0].includes("0xdddddddddddddddddddddddddddddddddddddddd"), "Correct wallet address should appear in Keep list");
  assert.equal(totals5.Keep, 1, "Keep total should be 1");

  // 6. Re‑running the same CSV yields identical output
  const dup1 = await run(csv1);
  const dup2 = await run(csv1);
  assert.equal(dup1, dup2, "Repeated runs must produce identical reports");

  // 7. Empty CSV should throw a clear error
  try {
    await run(csvEmpty);
    assert.fail("Empty CSV should have thrown an error");
  } catch (e: any) {
    assert.match(e.message, /no claim csv found/i, "Error message should indicate missing CSV");
  }

  console.log("\nAll assertions passed.");
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
