/*
 * METHOD · the heart of your agent: what it does with the data.
 * Implements the deterministic audit described in the specification.
 */
import { fetchData, type ClaimRow, type Data } from "./data.js";
import { render, type Findings } from "./report.js";

/** Simple union‑find structure */
class UnionFind {
  parent: Map<string, string> = new Map();
  rank: Map<string, number> = new Map();

  makeSet(x: string) {
    this.parent.set(x, x);
    this.rank.set(x, 0);
  }

  find(x: string): string {
    if (this.parent.get(x) !== x) {
      this.parent.set(x, this.find(this.parent.get(x)!));
    }
    return this.parent.get(x)!;
  }

  union(x: string, y: string) {
    const rx = this.find(x);
    const ry = this.find(y);
    if (rx === ry) return;
    const rankX = this.rank.get(rx)!;
    const rankY = this.rank.get(ry)!;
    if (rankX < rankY) {
      this.parent.set(rx, ry);
    } else if (rankX > rankY) {
      this.parent.set(ry, rx);
    } else {
      this.parent.set(ry, rx);
      this.rank.set(rx, rankX + 1);
    }
  }
}

/** Evidence codes */
const EVIDENCE = {
  SHARED_FUNDER: "SHARED_FUNDER",
  SHARED_DEVICE: "SHARED_DEVICE",
  DUPLICATE_WALLET: "DUPLICATE_WALLET",
  BURST_SAME_AMOUNT: "BURST_SAME_AMOUNT",
} as const;

type EvidenceCode = keyof typeof EVIDENCE;

type WalletInfo = {
  row: ClaimRow;
  evidence: Set<EvidenceCode>;
  recommendation?: "keep" | "review" | "remove";
  confidence?: number; // 0‑100 deterministic score
};

/** Helper to add evidence and union wallets */
function addLink(
  uf: UnionFind,
  a: ClaimRow,
  b: ClaimRow,
  code: EvidenceCode,
  evidenceMap: Map<string, Set<EvidenceCode>>
) {
  uf.union(a.wallet, b.wallet);
  if (!evidenceMap.has(a.wallet)) evidenceMap.set(a.wallet, new Set());
  if (!evidenceMap.has(b.wallet)) evidenceMap.set(b.wallet, new Set());
  evidenceMap.get(a.wallet)!.add(code);
  evidenceMap.get(b.wallet)!.add(code);
}

/** Star‑shaped linking: link every member to the first element only */
function addStarLinks(
  uf: UnionFind,
  rows: ClaimRow[],
  code: EvidenceCode,
  evidenceMap: Map<string, Set<EvidenceCode>>
) {
  if (rows.length < 2) return;
  const first = rows[0];
  for (let i = 1; i < rows.length; i++) {
    addLink(uf, first, rows[i], code, evidenceMap);
  }
}

/** Deterministic confidence score (0‑100) */
function computeConfidence(
  wallet: string,
  info: WalletInfo,
  clusterSize: number
): number {
  // Base score from evidence types
  let score = 0;
  if (info.evidence.has("DUPLICATE_WALLET")) score += 40;
  if (info.evidence.has("SHARED_DEVICE")) score += 30;
  if (info.evidence.has("BURST_SAME_AMOUNT")) score += 20;
  // Shared funder adds only a small amount because it never alone triggers removal
  if (info.evidence.has("SHARED_FUNDER")) score += 10;
  // Scale with cluster size (max +20)
  const sizeBonus = Math.min(clusterSize - 1, 5) * 4; // up to 20 for size 6+
  score += sizeBonus;
  // Clamp to 0‑100
  return Math.min(100, Math.max(0, score));
}

/** Main run function */
export async function run(request: string): Promise<string> {
  const data = await fetchData(request);

  const uf = new UnionFind();
  const walletMap: Map<string, ClaimRow[]> = new Map(); // wallet -> rows (duplicate detection)
  const allRows: ClaimRow[] = data.rows;

  // Initialise union‑find and wallet map
  for (const row of allRows) {
    uf.makeSet(row.wallet);
    const list = walletMap.get(row.wallet) ?? [];
    list.push(row);
    walletMap.set(row.wallet, list);
  }

  const evidenceMap: Map<string, Set<EvidenceCode>> = new Map();

  // 1. Duplicate wallet detection (already covered by walletMap)
  for (const [wallet, rows] of walletMap.entries()) {
    if (rows.length > 1) {
      // link every pair within the same wallet (they are the same address)
      for (let i = 0; i < rows.length; i++) {
        for (let j = i + 1; j < rows.length; j++) {
          addLink(uf, rows[i], rows[j], "DUPLICATE_WALLET", evidenceMap);
        }
      }
    }
  }

  // Helper to group rows by a key
  const groupBy = (key: keyof ClaimRow) => {
    const map = new Map<string, ClaimRow[]>();
    for (const row of allRows) {
      const val = row[key];
      if (val) {
        const list = map.get(val) ?? [];
        list.push(row);
        map.set(val, list);
      }
    }
    return map;
  };

  // 2. Group by funding_source, device_hash, ip_hash using star‑shaped links
  const funderGroups = groupBy("funding_source");
  for (const rows of funderGroups.values()) {
    addStarLinks(uf, rows, "SHARED_FUNDER", evidenceMap);
  }

  const deviceGroups = groupBy("device_hash");
  for (const rows of deviceGroups.values()) {
    addStarLinks(uf, rows, "SHARED_DEVICE", evidenceMap);
  }

  const ipGroups = groupBy("ip_hash");
  for (const rows of ipGroups.values()) {
    addStarLinks(uf, rows, "SHARED_DEVICE", evidenceMap);
  }

  // 3. Burst same amount within 10‑minute window – star‑shaped linking
  const amountMap = new Map<string, ClaimRow[]>(); // amount as string -> rows
  for (const row of allRows) {
    const key = row.amount.toString();
    const list = amountMap.get(key) ?? [];
    list.push(row);
    amountMap.set(key, list);
  }
  for (const rows of amountMap.values()) {
    if (rows.length < 2) continue;
    rows.sort((a, b) => Date.parse(a.claimed_at) - Date.parse(b.claimed_at));
    // sliding window to collect rows within 10 minutes
    let left = 0;
    for (let right = 1; right < rows.length; right++) {
      while (
        Date.parse(rows[right].claimed_at) - Date.parse(rows[left].claimed_at) > 10 * 60 * 1000
      ) {
        left++;
      }
      // Instead of linking every pair, link each row in window to the first row (rows[left])
      for (let i = left + 1; i <= right; i++) {
        addLink(uf, rows[left], rows[i], "BURST_SAME_AMOUNT", evidenceMap);
      }
    }
  }

  // Build clusters: root -> wallets (deterministic order later)
  const clusters: Map<string, Set<string>> = new Map();
  for (const wallet of uf.parent.keys()) {
    const root = uf.find(wallet);
    const set = clusters.get(root) ?? new Set();
    set.add(wallet);
    clusters.set(root, set);
  }

  // Assemble wallet info with evidence
  const walletInfo: Map<string, WalletInfo> = new Map();
  for (const row of allRows) {
    const ev = evidenceMap.get(row.wallet) ?? new Set();
    walletInfo.set(row.wallet, { row, evidence: ev });
  }

  // Determine recommendation and confidence per wallet using exact rules
  for (const [wallet, info] of walletInfo.entries()) {
    const cluster = clusters.get(uf.find(wallet))!;
    const evCount = info.evidence.size;
    // Confidence score stays the same
    info.confidence = computeConfidence(wallet, info, cluster.size);
    // Recommendation rules (exact as requested)
    if (info.evidence.has("DUPLICATE_WALLET")) {
      info.recommendation = "remove";
    } else if (cluster.size >= 3 && evCount >= 2) {
      info.recommendation = "remove";
    } else if (cluster.size >= 2 && evCount >= 1) {
      info.recommendation = "review";
    } else {
      info.recommendation = "keep";
    }
  }

  // Summarise totals counting each input row
  const malformed = data.malformedCount;
  const totalRows = allRows.length + malformed;
  let keep = 0,
    review = 0,
    remove = 0;
  for (const row of allRows) {
    const rec = walletInfo.get(row.wallet)!.recommendation!;
    if (rec === "keep") keep++;
    else if (rec === "review") review++;
    else if (rec === "remove") remove++;
  }
  // malformed rows are counted separately

  // Build markdown points with deterministic ordering
  const points: string[] = [];
  points.push(`Input rows: ${totalRows}`);
  points.push(`- Keep: ${keep}`);
  points.push(`- Review: ${review}`);
  points.push(`- Remove: ${remove}`);
  points.push(`- Invalid / malformed: ${malformed}`);

  // Clusters sorted by smallest wallet address for determinism
  points.push("\n### Clusters");
  const sortedClusters = Array.from(clusters.values())
    .filter((c) => c.size >= 2)
    .map((c) => Array.from(c).sort()) // sort wallets inside cluster
    .sort((a, b) => a[0].localeCompare(b[0])); // sort clusters by first wallet
  let clusterIdx = 1;
  for (const cluster of sortedClusters) {
    const wallets = cluster.join(", ");
    points.push(`- Cluster ${clusterIdx++}: ${wallets}`);
  }

  // Per‑wallet evidence, recommendation and confidence, sorted by wallet address
  points.push("\n### Wallet details");
  const sortedWallets = Array.from(walletInfo.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  for (const [wallet, info] of sortedWallets) {
    const evList = Array.from(info.evidence).sort().join(", ") || "none";
    const conf = info.confidence?.toString() ?? "-";
    const rec = info.recommendation;
    points.push(`- ${wallet}: ${rec} (confidence ${conf}) – evidence: ${evList}`);
  }

  return render(points.join("\n"));
}
