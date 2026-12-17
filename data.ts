/*
 * DATA · parses the claim list supplied in the client request.
 * The request is free‑form text that contains a CSV fragment. We locate the
 * first occurrence of a header line that includes the required columns
 * (wallet,amount,claimed_at,funding_source) and parse everything after it.
 *
 * No external APIs are used – the agent works entirely on the supplied data.
 * The function returns a structured object with the parsed rows, a count of
 * malformed rows and the original request for debugging.
 */

export type ClaimRow = {
  wallet: string; // lower‑cased address
  amount: number;
  claimed_at: string; // ISO‑8601 timestamp string
  funding_source: string; // lower‑cased address or identifier
  device_hash?: string;
  ip_hash?: string;
};

export type Data = {
  request: string;
  fetchedAt: string;
  rows: ClaimRow[];
  malformedCount: number;
};

/**
 * Split a CSV string into rows, handling both newline and semicolon separators.
 */
function splitRows(csv: string): string[] {
  // The client may separate rows with newlines or semicolons.
  // Replace semicolons that are not inside quotes with newlines, then split.
  const normalized = csv.replace(/;(?![^"]*\")/g, "\n");
  return normalized
    .trim()
    .split(/\r?\n/)
    .map(r => r.trim())
    .filter(r => r.length > 0);
}

/**
 * Parse a single CSV line into fields, respecting quoted commas.
 */
function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        // escaped quote
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

/**
 * Validate and normalize a row. Returns the ClaimRow or null if the row is malformed.
 */
function validateRow(
  fields: string[],
  headerMap: Map<string, number>,
  expectedLen: number
): ClaimRow | null {
  // Reject rows with wrong number of fields.
  if (fields.length !== expectedLen) return null;

  // Required columns
  const walletIdx = headerMap.get("wallet");
  const amountIdx = headerMap.get("amount");
  const claimedAtIdx = headerMap.get("claimed_at");
  const fundingIdx = headerMap.get("funding_source");
  if (
    walletIdx === undefined ||
    amountIdx === undefined ||
    claimedAtIdx === undefined ||
    fundingIdx === undefined
  ) {
    // Should never happen because we check header first.
    return null;
  }

  const walletRaw = fields[walletIdx] ?? "";
  const amountRaw = fields[amountIdx] ?? "";
  const claimedAtRaw = fields[claimedAtIdx] ?? "";
  const fundingRaw = fields[fundingIdx] ?? "";

  // Basic validation
  if (!walletRaw || !fundingRaw) return null;
  const wallet = walletRaw.toLowerCase();
  const funding_source = fundingRaw.toLowerCase();
  const amount = Number(amountRaw);
  if (Number.isNaN(amount) || amount <= 0) return null;
  // claimed_at must be a valid ISO date string
  if (isNaN(Date.parse(claimedAtRaw))) return null;

  const result: ClaimRow = { wallet, amount, claimed_at: claimedAtRaw, funding_source };

  // Optional columns
  if (headerMap.has("device_hash")) {
    const idx = headerMap.get("device_hash")!;
    const val = fields[idx];
    if (val) result.device_hash = val;
  }
  if (headerMap.has("ip_hash")) {
    const idx = headerMap.get("ip_hash")!;
    const val = fields[idx];
    if (val) result.ip_hash = val;
  }
  return result;
}

/**
 * Main entry point used by method.ts.
 */
export async function fetchData(request: string): Promise<Data> {
  // Locate the header substring anywhere in the text.
  const headerRegex = /wallet\s*,\s*amount\s*,\s*claimed_at\s*,\s*funding_source/i;
  const match = request.match(headerRegex);
  if (!match) {
    throw new Error(
      "No claim list CSV header found in the request. Expected columns: wallet,amount,claimed_at,funding_source"
    );
  }
  // Start parsing from the beginning of the matched header.
  const csvStart = request.slice(match.index!);

  const rawRows = splitRows(csvStart);
  if (rawRows.length === 0) {
    throw new Error("CSV fragment contains no rows after the header.");
  }

  const headerFields = parseCsvLine(rawRows[0]).map(f => f.trim().toLowerCase());
  const required = ["wallet", "amount", "claimed_at", "funding_source"];
  for (const col of required) {
    if (!headerFields.includes(col)) {
      throw new Error(`Missing required column "${col}" in CSV header.`);
    }
  }
  const headerMap = new Map<string, number>();
  headerFields.forEach((name, idx) => headerMap.set(name, idx));

  const rows: ClaimRow[] = [];
  let malformedCount = 0;
  const expectedLen = headerFields.length;
  for (let i = 1; i < rawRows.length; i++) {
    const fields = parseCsvLine(rawRows[i]);
    const row = validateRow(fields, headerMap, expectedLen);
    if (row) {
      rows.push(row);
    } else {
      malformedCount++;
    }
  }

  return {
    request,
    fetchedAt: new Date().toISOString(),
    rows,
    malformedCount,
  };
}
