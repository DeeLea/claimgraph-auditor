// ClaimGraph Auditor — input parsing.
// The client sends the claim list as CSV text inside the job. It may be
// preceded by prose and rows may be separated by newlines or semicolons.
// Nothing is invented: a row that does not validate is counted malformed.

export interface ClaimRow {
  wallet: string;
  amount: number;
  claimedAt: string;
  timestampMs: number;
  fundingSource: string;
  deviceHash: string;
  ipHash: string;
}

export interface ParsedClaims {
  rows: ClaimRow[];
  malformed: number;
  totalInput: number;
}

const ADDRESS = /^0x[0-9a-f]{40}$/;
const HEADER = /wallet\s*,\s*amount\s*,\s*claimed_at\s*,\s*funding_source/i;

function clean(value: string): string {
  return value.trim().replace(/^"|"$/g, "").trim();
}

export function parseClaims(input: string): ParsedClaims {
  const match = HEADER.exec(input);
  if (!match) {
    throw new Error(
      "No claim CSV found. Send the list with header " +
        "wallet,amount,claimed_at,funding_source (device_hash and ip_hash optional).",
    );
  }
  const body = input.slice(match.index);
  const lines = body
    .split(/\r?\n|;/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const header = lines[0].split(",").map((field) => clean(field).toLowerCase());
  const column = (name: string) => header.indexOf(name);
  const rows: ClaimRow[] = [];
  let malformed = 0;

  for (const line of lines.slice(1)) {
    const fields = line.split(",").map(clean);
    if (fields.length !== header.length) {
      malformed++;
      continue;
    }
    const wallet = fields[column("wallet")].toLowerCase();
    const amount = Number(fields[column("amount")]);
    const claimedAt = fields[column("claimed_at")];
    const timestampMs = Date.parse(claimedAt);
    const fundingSource = fields[column("funding_source")].toLowerCase();
    const deviceHash = column("device_hash") >= 0 ? fields[column("device_hash")].toLowerCase() : "";
    const ipHash = column("ip_hash") >= 0 ? fields[column("ip_hash")].toLowerCase() : "";
    const valid =
      ADDRESS.test(wallet) &&
      Number.isFinite(amount) &&
      amount > 0 &&
      Number.isFinite(timestampMs) &&
      (fundingSource === "" || ADDRESS.test(fundingSource));
    if (!valid) {
      malformed++;
      continue;
    }
    rows.push({ wallet, amount, claimedAt, timestampMs, fundingSource, deviceHash, ipHash });
  }
  if (rows.length === 0) {
    throw new Error("No parseable claim rows found after the CSV header. Check the wallet, amount and claimed_at values.");
  }
  return { rows, malformed, totalInput: rows.length + malformed };
}
