// method.ts – core auditing logic
// Updated to handle duplicate wallet addresses case‑insensitively and to return a clear
// "no audit possible" report when the input CSV is empty or contains no valid rows.

import { parseCsv } from "./data.js";
import { generateReport } from "./report.js";

// Union‑Find structure for clustering wallets
class UnionFind {
  parent: Map<string, string> = new Map();
  size: Map<string, number> = new Map();
  constructor(public items: string[]) {
    for (const i of items) {
      this.parent.set(i, i);
      this.size.set(i, 1);
    }
  }
  find(x: string): string {
    const p = this.parent.get(x)!;
    if (p !== x) {
      const root = this.find(p);
      this.parent.set(x, root);
      return root;
    }
    return p;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;
    const sa = this.size.get(ra)!;
    const sb = this.size.get(rb)!;
    if (sa < sb) {
      this.parent.set(ra, rb);
      this.size.set(rb, sa + sb);
    } else {
      this.parent.set(rb, ra);
      this.size.set(ra, sa + sb);
    }
  }
}

/**
 * Run the full audit on a CSV string.
 * Returns a markdown report.
 */
export async function run(csvText: string): Promise<string> {
  // Parse CSV and obtain normalized rows
  const rows = parseCsv(csvText);

  // If parsing produced no rows (empty input or only malformed rows), return a short verdict‑first report.
  if (rows.length === 0) {
    return `# ClaimGraph Auditor Report\n\n**Verdict:** No audit possible – the input does not contain any valid claim rows.\n\n*Please provide a CSV with at least one valid claim entry (wallet, amount, claimed_at, funding_source).*`;
  }

  // Normalise wallet addresses to lowercase for case‑insensitive handling
  for (const r of rows) {
    r.wallet = r.wallet.toLowerCase();
  }

  // Build clusters using union‑find
  const wallets = rows.map((r) => r.wallet);
  const uf = new UnionFind(wallets);

  // Helper maps for linking criteria
  const funderMap = new Map<string, string[]>();
  const deviceMap = new Map<string, string[]>();
  const ipMap = new Map<string, string[]>();
  const amountTimeMap = new Map<string, { wallet: string; time: number }[]>();

  rows.forEach((row, idx) => {
    const w = row.wallet;
    if (row.funding_source) {
      const key = row.funding_source.toLowerCase();
      (funderMap.get(key) ?? []).push(w);
      funderMap.set(key, funderMap.get(key) ?? []).concat(w);
    }
    if (row.device_hash) {
      const key = row.device_hash.toLowerCase();
      (deviceMap.get(key) ?? []).push(w);
      deviceMap.set(key, deviceMap.get(key) ?? []).concat(w);
    }
    if (row.ip_hash) {
      const key = row.ip_hash.toLowerCase();
      (ipMap.get(key) ?? []).push(w);
      ipMap.set(key, ipMap.get(key) ?? []).concat(w);
    }
    // Group by amount for burst detection
    const amtKey = row.amount.toString();
    const entry = { wallet: w, time: new Date(row.claimed_at).getTime() };
    const list = amountTimeMap.get(amtKey) ?? [];
    list.push(entry);
    amountTimeMap.set(amtKey, list);
  });

  // Link wallets sharing the same funding source, device, or IP
  for (const list of funderMap.values()) {
    for (let i = 1; i < list.length; i++) uf.union(list[0], list[i]);
  }
  for (const list of deviceMap.values()) {
    for (let i = 1; i < list.length; i++) uf.union(list[0], list[i]);
  }
  for (const list of ipMap.values()) {
    for (let i = 1; i < list.length; i++) uf.union(list[0], list[i]);
  }

  // Detect burst same‑amount claims within 10 minutes (600,000 ms)
  const BURST_WINDOW = 10 * 60 * 1000;
  for (const entries of amountTimeMap.values()) {
    // Sort by time for efficient sliding window
    entries.sort((a, b) => a.time - b.time);
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length && entries[j].time - entries[i].time <= BURST_WINDOW; j++) {
        uf.union(entries[i].wallet, entries[j].wallet);
      }
    }
  }

  // Detect exact duplicate rows (same wallet, amount, time, funder, etc.) – case‑insensitive wallet already handled
  const seen = new Set<string>();
  rows.forEach((row) => {
    const key = `${row.wallet}|${row.amount}|${row.claimed_at}|${row.funding_source?.toLowerCase() ?? ""}|${row.device_hash?.toLowerCase() ?? ""}|${row.ip_hash?.toLowerCase() ?? ""}`;
    if (seen.has(key)) {
      // duplicate wallet already part of same cluster, but we mark it for removal later via evidence codes
    } else {
      seen.add(key);
    }
  });

  // Assemble clusters
  const clusters: Record<string, string[]> = {};
  for (const w of wallets) {
    const root = uf.find(w);
    (clusters[root] ??= []).push(w);
  }

  // Compute evidence codes, confidence, and recommendation per wallet
  const walletInfo: Record<string, { evidence: Set<string>; confidence: number; recommendation: string }> = {};
  for (const clusterWallets of Object.values(clusters)) {
    const clusterSize = clusterWallets.length;
    // Determine which evidence types apply within this cluster
    const evidenceTypes = new Set<string>();
    // Shared funder
    const funders = new Set<string>();
    // Shared device
    const devices = new Set<string>();
    // Shared IP
    const ips = new Set<string>();
    // Burst same amount (we already linked via union‑find, but we need to note it)
    const amountMap = new Map<string, number>();
    for (const w of clusterWallets) {
      const row = rows.find((r) => r.wallet === w)!;
      if (row.funding_source) funders.add(row.funding_source.toLowerCase());
      if (row.device_hash) devices.add(row.device_hash.toLowerCase());
      if (row.ip_hash) ips.add(row.ip_hash.toLowerCase());
      const amt = row.amount.toString();
      amountMap.set(amt, (amountMap.get(amt) ?? 0) + 1);
    }
    if (funders.size > 1) evidenceTypes.add("SHARED_FUNDER");
    if (devices.size > 1) evidenceTypes.add("SHARED_DEVICE");
    if (ips.size > 1) evidenceTypes.add("SHARED_IP");
    if ([...amountMap.values()].some((c) => c > 1)) evidenceTypes.add("BURST_SAME_AMOUNT");

    // Assign evidence and recommendation per wallet
    for (const w of clusterWallets) {
      const ev = new Set<string>();
      const row = rows.find((r) => r.wallet === w)!;
      // Duplicate wallet detection – compare count of this exact row key
      const dupKey = `${w}|${row.amount}|${row.claimed_at}|${row.funding_source?.toLowerCase() ?? ""}|${row.device_hash?.toLowerCase() ?? ""}|${row.ip_hash?.toLowerCase() ?? ""}`;
      const isDuplicate = rows.filter((r) => {
        const k = `${r.wallet}|${r.amount}|${r.claimed_at}|${r.funding_source?.toLowerCase() ?? ""}|${r.device_hash?.toLowerCase() ?? ""}|${r.ip_hash?.toLowerCase() ?? ""}`;
        return k === dupKey;
      }).length > 1;
      if (isDuplicate) ev.add("DUPLICATE_WALLET");
      if (funders.size > 1 && row.funding_source) ev.add("SHARED_FUNDER");
      if (devices.size > 1 && row.device_hash) ev.add("SHARED_DEVICE");
      if (ips.size > 1 && row.ip_hash) ev.add("SHARED_IP");
      if (amountMap.get(row.amount.toString())! > 1) ev.add("BURST_SAME_AMOUNT");

      // Confidence: simple linear scale (example)
      const confidence = Math.min(100, ev.size * 25 + (clusterSize - 1) * 5);

      // Recommendation logic
      let recommendation = "keep";
      if (ev.has("DUPLICATE_WALLET")) {
        recommendation = "remove";
      } else if (clusterSize >= 3 && ev.size >= 2) {
        recommendation = "remove";
      } else if (clusterSize >= 2 && ev.size >= 1) {
        recommendation = "review";
      }

      walletInfo[w] = { evidence: ev, confidence, recommendation };
    }
  }

  // Generate the final markdown report using the existing helper
  return generateReport(walletInfo, rows);
}

// Exported for testing purposes
export { UnionFind };
