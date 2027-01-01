/*
 * REPORT · what the client receives.
 * This file turns the Findings object into a concise Markdown report.
 * The report now starts with the verdict, then shows the key totals,
 * followed by a brief cluster summary (if any), wallet evidence and the
 * clean keep list. Unnecessary headings and blank lines are removed to
 * keep the output short and easy to read for non‑technical users.
 */

export type Findings = {
  title: string;
  verdict: "keep" | "review" | "remove" | "invalid";
  totals: {
    keep: number;
    review: number;
    remove: number;
    invalid: number;
  };
  clusters: Array<{
    id: number;
    wallets: string[];
    evidenceTypes: string[];
  }>;
  walletEvidence: Record<string, string[]>; // wallet => evidence codes
  keepList: string[]; // clean keep list as CSV rows
  limitations?: string;
};

/**
 * Render a Findings object into a concise Markdown string.
 * Layout:
 * 1. Verdict (bold)
 * 2. Key totals (keep / review / remove / invalid)
 * 3. Optional cluster summary
 * 4. Wallet evidence
 * 5. Clean keep list
 * 6. Optional limitations
 * 7. What to check next (new section)
 */
export function render(f: Findings): string {
  const lines: string[] = [];

  // Verdict – most important information first
  lines.push(`**Verdict:** ${f.verdict}`);
  lines.push('');

  // Key totals – presented as a compact list
  lines.push(`- Keep: ${f.totals.keep} | Review: ${f.totals.review} | Remove: ${f.totals.remove} | Invalid: ${f.totals.invalid}`);
  lines.push('');

  // Cluster summary – only if clusters exist
  if (f.clusters.length > 0) {
    lines.push('### Clusters');
    lines.push('| ID | Wallets | Evidence |');
    lines.push('|----|---------|----------|');
    f.clusters.forEach(c => {
      const wallets = c.wallets.join(', ');
      const evidence = c.evidenceTypes.join(', ');
      lines.push(`| ${c.id} | ${wallets} | ${evidence} |`);
    });
    lines.push('');
  }

  // Per‑wallet evidence
  lines.push('### Wallet Evidence');
  Object.entries(f.walletEvidence).forEach(([wallet, ev]) => {
    lines.push(`- ${wallet}: ${ev.join(', ')}`);
  });
  lines.push('');

  // Clean keep list
  lines.push('### Clean Keep List');
  lines.push('```csv');
  f.keepList.forEach(row => lines.push(row));
  lines.push('```');
  lines.push('');

  // Optional limitations note
  if (f.limitations) {
    lines.push('### Limitations');
    lines.push(f.limitations);
    lines.push('');
  }

  // New: What to check next
  lines.push('### What to check next');
  lines.push('1. Verify that any wallet marked **remove** truly duplicated a claim or shared a funding source with another wallet.');
  lines.push('2. Review the **review** wallets for unusual patterns such as multiple claims from the same device or IP address.');
  lines.push('3. Cross‑reference the **keep** list with your internal whitelist to ensure no legitimate participants were mistakenly flagged.');
  lines.push('');

  return lines.join('\n');
}
