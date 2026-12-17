// ClaimGraph Auditor — deterministic cluster method.
// Wallets are linked into clusters (union-find) by shared funding source,
// shared device/ip hash, duplicate rows, or identical-amount claims inside
// a 10-minute window. Group linking is star-shaped and same-amount claims
// are time-sorted, so a 50,000-row list stays fast. Same input, same verdict.

import { parseClaims, type ClaimRow } from "./data.js";
import { renderReport } from "./report.js";

export type Recommendation = "keep" | "review" | "remove";

export interface WalletVerdict {
  wallet: string;
  clusterId: number;
  clusterSize: number;
  evidence: string[];
  confidence: number;
  recommendation: Recommendation;
}

export interface AuditResult {
  totals: { input: number; keep: number; review: number; remove: number; invalid: number };
  clusters: { id: number; wallets: string[]; evidence: string[] }[];
  verdicts: WalletVerdict[];
  keepList: string[];
}

const BURST_WINDOW_MS = 10 * 60 * 1000;

class UnionFind {
  private parent: number[];
  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
  }
  find(x: number): number {
    while (this.parent[x] !== x) {
      this.parent[x] = this.parent[this.parent[x]];
      x = this.parent[x];
    }
    return x;
  }
  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent[Math.max(ra, rb)] = Math.min(ra, rb);
  }
}

export function auditClaims(input: string): AuditResult {
  const { rows, malformed, totalInput } = parseClaims(input);
  const uf = new UnionFind(rows.length);
  const evidence: Set<string>[] = rows.map(() => new Set<string>());

  const linkGroup = (indexes: number[], code: string) => {
    if (indexes.length < 2) return;
    for (const i of indexes) {
      evidence[i].add(code);
      uf.union(indexes[0], i);
    }
  };
  const groupBy = (key: (row: ClaimRow) => string, code: string) => {
    const groups = new Map<string, number[]>();
    rows.forEach((row, i) => {
      const k = key(row);
      if (!k) return;
      const list = groups.get(k) ?? [];
      list.push(i);
      groups.set(k, list);
    });
    for (const indexes of groups.values()) linkGroup(indexes, code);
  };

  groupBy((row) => row.wallet, "DUPLICATE_WALLET");
  groupBy((row) => row.fundingSource, "SHARED_FUNDER");
  groupBy((row) => row.deviceHash, "SHARED_DEVICE");
  groupBy((row) => row.ipHash, "SHARED_DEVICE");

  const byAmount = new Map<number, number[]>();
  rows.forEach((row, i) => {
    const list = byAmount.get(row.amount) ?? [];
    list.push(i);
    byAmount.set(row.amount, list);
  });
  for (const indexes of byAmount.values()) {
    const sorted = [...indexes].sort((a, b) => rows[a].timestampMs - rows[b].timestampMs);
    let anchor = sorted[0];
    for (let k = 1; k < sorted.length; k++) {
      if (rows[sorted[k]].timestampMs - rows[anchor].timestampMs <= BURST_WINDOW_MS) {
        evidence[anchor].add("BURST_SAME_AMOUNT");
        evidence[sorted[k]].add("BURST_SAME_AMOUNT");
        uf.union(anchor, sorted[k]);
      } else {
        anchor = sorted[k];
      }
    }
  }

  const members = new Map<number, number[]>();
  rows.forEach((_, i) => {
    const root = uf.find(i);
    const list = members.get(root) ?? [];
    list.push(i);
    members.set(root, list);
  });
  const ordered = [...members.values()].sort((a, b) =>
    rows[a[0]].wallet.localeCompare(rows[b[0]].wallet),
  );

  const verdicts: WalletVerdict[] = [];
  const clusters: AuditResult["clusters"] = [];
  ordered.forEach((indexes, position) => {
    const clusterId = position + 1;
    const wallets = [...new Set(indexes.map((i) => rows[i].wallet))].sort();
    const clusterEvidence = [...new Set(indexes.flatMap((i) => [...evidence[i]]))].sort();
    if (wallets.length >= 2) clusters.push({ id: clusterId, wallets, evidence: clusterEvidence });
    for (const wallet of wallets) {
      const codes = [...new Set(indexes.filter((i) => rows[i].wallet === wallet).flatMap((i) => [...evidence[i]]))].sort();
      const duplicate = codes.includes("DUPLICATE_WALLET");
      const recommendation: Recommendation =
        duplicate || (wallets.length >= 3 && codes.length >= 2)
          ? "remove"
          : wallets.length >= 2 && codes.length >= 1
            ? "review"
            : "keep";
      const confidence = Math.min(100, codes.length * 30 + Math.max(0, wallets.length - 1) * 10 + (duplicate ? 20 : 0));
      verdicts.push({ wallet, clusterId, clusterSize: wallets.length, evidence: codes, confidence, recommendation });
    }
  });
  verdicts.sort((a, b) => a.wallet.localeCompare(b.wallet));

  const byWallet = new Map(verdicts.map((v) => [v.wallet, v.recommendation]));
  const totals = { input: totalInput, keep: 0, review: 0, remove: 0, invalid: malformed };
  for (const row of rows) totals[byWallet.get(row.wallet) ?? "keep"]++;
  const keepList = verdicts.filter((v) => v.recommendation === "keep").map((v) => v.wallet);
  return { totals, clusters, verdicts, keepList };
}

/** Entry point used by agent.ts: one client job in, one markdown report out. */
export async function run(input: string): Promise<string> {
  return renderReport(auditClaims(input));
}
