// ClaimGraph Auditor — markdown report the client can publish or appeal against.

import type { AuditResult, Recommendation } from "./method.ts";

const TITLES: Record<Recommendation, string> = { keep: "Keep", review: "Review", remove: "Remove" };

export function renderReport(result: AuditResult): string {
  const { totals } = result;
  const lines: string[] = [
    "# ClaimGraph audit",
    "",
    totals.remove > 0
      ? `Verdict: ${totals.remove} claim(s) recommended for removal, ${totals.review} for review, ${totals.keep} kept.`
      : totals.review > 0
        ? `Verdict: no removals; ${totals.review} claim(s) need review, ${totals.keep} kept.`
        : "Verdict: no Sybil clusters found; every valid claim is kept.",
    "",
    "## Totals",
    `- Input: ${totals.input}`,
    `- Keep: ${totals.keep}`,
    `- Review: ${totals.review}`,
    `- Remove: ${totals.remove}`,
    `- Invalid: ${totals.invalid}`,
    "",
    "## Clusters",
  ];
  if (result.clusters.length === 0) lines.push("None.");
  for (const cluster of result.clusters) {
    lines.push(`- Cluster ${cluster.id} (${cluster.wallets.length} wallets, evidence: ${cluster.evidence.join(", ")}): ${cluster.wallets.join(", ")}`);
  }
  for (const recommendation of ["keep", "review", "remove"] as Recommendation[]) {
    lines.push("", `## ${TITLES[recommendation]}`);
    const wallets = result.verdicts.filter((v) => v.recommendation === recommendation);
    if (wallets.length === 0) lines.push("None.");
    for (const v of wallets) {
      const evidence = v.evidence.length > 0 ? v.evidence.join(", ") : "no evidence";
      lines.push(`- ${v.wallet} — cluster ${v.clusterId} (${v.clusterSize} wallets), ${evidence}, confidence ${v.confidence}/100`);
    }
  }
  lines.push(
    "",
    "## Clean list",
    result.keepList.length > 0 ? result.keepList.join("\n") : "None.",
    "",
    "## Limitations",
    "A shared funding source alone is not proof of one operator: exchange hot wallets and public faucets can link honest users, so a single signal only earns review. Identical amounts are weak evidence when an airdrop pays everyone the same amount. This audit sees only the columns provided; funding history beyond the funding_source column and claims split across chains are out of scope.",
  );
  return lines.join("\n");
}
