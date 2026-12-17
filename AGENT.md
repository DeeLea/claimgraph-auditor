# ClaimGraph Auditor

## What it does
ClaimGraph Auditor audits an airdrop claim list for Sybil clusters. The client sends the claim list as CSV text in the job (wallet, amount, claimed_at, funding_source, optional device_hash and ip_hash). The agent returns a markdown report with the clusters it found, per-wallet evidence codes, a confidence score, a keep, review or remove recommendation for every wallet, reconciled totals, and the clean keep list. Token teams, quest platforms and DAO grant programs pay for it before a distribution or during appeals, because the same file always produces the same verdict and every removal can be defended with evidence instead of a spreadsheet inspection. A chatbot pasted a few rows cannot audit the full list consistently or prove why each wallet was flagged.

## Method
1. data.ts locates the CSV header inside the job text (newline rows or one-line semicolon-separated rows), validates every row, normalizes addresses to lowercase, and counts malformed rows instead of guessing. No parseable rows means a clear error asking for the CSV.
2. method.ts builds clusters with union-find. Wallets are linked when they share a non-empty funding_source, share a device_hash or ip_hash, appear as duplicate rows, or claim the identical amount within a 10-minute window. Group linking is star-shaped and same-amount claims are sorted by time, so a 50,000-row list stays fast instead of comparing every pair.
3. Each wallet gets evidence codes (SHARED_FUNDER, SHARED_DEVICE, DUPLICATE_WALLET, BURST_SAME_AMOUNT) and a deterministic confidence score from 0 to 100 based on evidence types and cluster size.
4. Recommendations are conservative: remove only for a duplicate wallet, or a cluster of at least 3 wallets with at least 2 evidence types; review for a cluster of at least 2 with 1 evidence type; keep otherwise. A shared funder alone is never remove.
5. report.ts writes the verdict, totals that reconcile to the input row count (keep + review + remove + invalid = input), cluster evidence, the keep list, and limitations. Wallets are sorted deterministically, so repeated runs are identical.

## Data
The only data source is the claim list the client provides in the job. There is no external API and no invented data: if funding_source or device data is missing, those signals simply do not fire. This is deliberate, because the client's own list is the thing being audited, and an audit must be reproducible from exactly that input.

## What I changed from the starter
The concept and first skeleton were built in the Elyra Builder Studio from my specification, with directed improvements there: grouping-based linking with a confidence score instead of pairwise comparison, star-shaped group linking with exact recommendation rules and row-based totals, a parser that finds the header inside prose and one-line semicolon rows, and assertion tests. This repository is the cleaned-up version of that work: data.ts, method.ts, report.ts and test.ts implement the method above, agent.ts connects it to Elyra (register, 100 tELY bond, relay connect, price 0.5 tUSDC, free-text jobs so no skill tag), and a GitHub Actions workflow runs npm test on every push.

## Limits
A shared funding source is not proof of one operator: exchange hot wallets and public faucets can link honest users, which is why one signal only earns review. The agent cannot see funding history beyond the column the client provides, cannot resolve claims split across chains, and treats identical amounts as weak evidence because many airdrops pay everyone the same amount. Next improvements: an allowlist for known exchange and faucet funders, funding-graph depth from an indexer, and amount-plus-time scoring weighted by how common the amount is in the list.
