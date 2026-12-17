/*
 * REPORT · what the client receives.
 * This file turns the Findings object into a clear Markdown report.
 * The report starts with a verdict, followed by reconciled totals, a cluster table,
 * per‑wallet evidence, and a clean keep list.  It also includes a limitations
 * section explaining that a shared funder alone is not proof.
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
 * Render a Findings object into a Markdown string.
 * The structure is:
 * 1. Title
 * 2. Verdict
 * 3. Reconciled totals
 * 4. Cluster table
 * 5. Per‑wallet evidence
 * 6. Clean keep list
 * 7. Limitations
 */
export function render(f: Findings): string {
  const lines: string[] = [];

  // Title
  lines.push(`# ${f.title}`);
  lines.push('');

  // Verdict
  lines.push(`**Verdict:** ${f.verdict}`);
  lines.push('');

  // Totals
  lines.push('### Reconciled Totals');
  lines.push('');
  lines.push(`- Keep: ${f.totals.keep}`);
  lines.push(`- Review: ${f.totals.review}`);
  lines.push(`- Remove: ${f.totals.remove}`);
  lines.push(`- Invalid: ${f.totals.invalid}`);
  lines.push('');

  // Cluster table
  if (f.clusters.length > 0) {
    lines.push('### Cluster Summary');
    lines.push('');
    lines.push('| Cluster | Wallets | Evidence Types |');
    lines.push('|---------|---------|----------------|');
    f.clusters.forEach(c => {
      lines.push(`| ${c.id} | ${c.wallets.join(', ')} | ${c.evidenceTypes.join(', ')} |`);
    });
    lines.push('');
  }

  // Per‑wallet evidence
  lines.push('### Wallet Evidence');
  lines.push('');
  Object.entries(f.walletEvidence).forEach(([wallet, ev]) => {
    lines.push(`- ${wallet}: ${ev.join(', ')}`);
  });
  lines.push('');

  // Keep list
  lines.push('### Clean Keep List');
  lines.push('');
  lines.push('```csv');
  f.keepList.forEach(row => lines.push(row));
  lines.push('```');
  lines.push('');

  // Limitations
  if (f.limitations) {
    lines.push('### Limitations');
    lines.push('');
    lines.push(f.limitations);
    lines.push('');
  }

  return lines.join('\n');
}
