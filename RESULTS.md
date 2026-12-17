# Results

2026-12-18, first version. `npm test` runs the assertion suite in test.ts.
GitHub Actions runs the same command on every push; a successful run:
https://github.com/DeeLea/claimgraph-auditor/actions/runs/50114788509

Sample: three wallets sharing one funding source and claiming the same amount
within two minutes, plus one unrelated wallet. Result: Input 4, Keep 1,
Review 0, Remove 3, Invalid 0. The three linked wallets form Cluster 1 with
evidence BURST_SAME_AMOUNT and SHARED_FUNDER at confidence 80/100; the
unrelated wallet is kept and is the clean list.

The suite also asserts: shared funder alone is review, burst alone is review,
duplicate rows are remove with row-based totals, the one-line semicolon client
format parses, malformed rows are counted, missing CSV is a clear error, and
repeated runs are identical. It ends with: All ClaimGraph Auditor tests passed.
