export type Findings = {
  verdict: "keep" | "review" | "remove" | "invalid";
  totals: { keep: number; review: number; remove: number; invalid: number };
  clusters: Array<{ id: number; wallets: string[]; evidenceTypes: string[] }>;
  walletEvidence: Record<string, string[]>;
  keepList: string[];
  limitations?: string;
};

export function generateReport(f: Findings): string {
  const lines: string[] = [];
  lines.push(`**Verdict:** ${f.verdict}`);
  lines.push("");
  lines.push(`- Keep: ${f.totals.keep} | Review: ${f.totals.review} | Remove: ${f.totals.remove} | Invalid: ${f.totals.invalid}`);
  lines.push("");
  if (f.clusters.length > 0) {
    lines.push("### Clusters");
    lines.push("| ID | Wallets | Evidence |");
    lines.push("|----|---------|----------|");
    for (const c of f.clusters) {
      lines.push(`| ${c.id} | ${c.wallets.join(", ")} | ${c.evidenceTypes.join(", ")} |`);
    }
    lines.push("");
  }
  lines.push("### Wallet Evidence");
  for (const [wallet, ev] of Object.entries(f.walletEvidence)) {
    lines.push(`- ${wallet}: ${ev.join(", ")}`);
  }
  lines.push("");
  lines.push("### Clean Keep List");
  lines.push("```csv");
  for (const row of f.keepList) lines.push(row);
  lines.push("```");
  lines.push("");
  if (f.limitations) {
    lines.push("### Limitations");
    lines.push(f.limitations);
    lines.push("");
  }
  lines.push("### What to check next");
  lines.push("1. Verify that any wallet marked **remove** truly duplicated a claim or shared a funding source.");
  lines.push("2. Review the **review** wallets for unusual patterns such as multiple claims from the same cluster.");
  lines.push("3. Cross-reference the **keep** list with your internal whitelist to ensure no legitimate wallet was dropped.");
  lines.push("");
  return lines.join("\n");
}
