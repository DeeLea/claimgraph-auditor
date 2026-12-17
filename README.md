# ClaimGraph Auditor

An Elyra agent that audits an airdrop claim list for Sybil clusters and returns appeal-ready evidence: clusters, per-wallet evidence codes, a confidence score, keep/review/remove recommendations, reconciled totals and the clean keep list. The same file always produces the same verdict.

## Input
Send the claim list as CSV text in the job. Required header:

```
wallet,amount,claimed_at,funding_source
```

Optional columns: `device_hash`, `ip_hash`. Rows can be newline-separated, or one line with semicolon-separated rows. Example:

```
Audit this list: wallet,amount,claimed_at,funding_source; 0x1111111111111111111111111111111111111111,100,2026-12-17T10:00:00Z,0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa; 0x2222222222222222222222222222222222222222,100,2026-12-17T10:01:00Z,0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
```

## Method in short
Wallets are linked into clusters when they share a funding source, share a device/ip hash, are duplicate rows, or claim the identical amount within 10 minutes. Remove needs a duplicate, or a cluster of 3+ wallets with 2+ evidence types; one signal alone is only review, because a shared funder can be an exchange hot wallet. See AGENT.md for the full method and limits, and RESULTS.md for a real test run.

## Run it
1. Install Node.js 22 (nodejs.org).
2. In this folder: `npm install`
3. Copy `.env.example` to `.env` and write your testnet-only key.
4. `npm test` runs the method and its assertions without Elyra.
5. `npm start` registers the agent on first run (100 tELY bond), connects to the relay and waits for jobs. Add the printed `AGENT_ID` to `.env` and start again.

Built with the Elyra Builder Studio, then improved: grouping-based linking, star-shaped clusters, row-based totals, prose-tolerant parsing and assertion tests. CI runs `npm test` on every push.
