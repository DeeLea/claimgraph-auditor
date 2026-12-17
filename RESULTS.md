# Results

`npm test` runs the assertion suite in test.ts and prints the report below.
GitHub Actions runs the same command on every push; a successful run:
https://github.com/DeeLea/claimgraph-auditor/actions/runs/50114788509

Sample input: three wallets sharing one funding source and claiming the same
amount within two minutes, plus one unrelated wallet.

```
# ClaimGraph audit

Verdict: 3 claim(s) recommended for removal, 0 for review, 1 kept.

## Totals
- Input: 4
- Keep: 1
- Review: 0
- Remove: 3
- Invalid: 0

## Clusters
- Cluster 1 (3 wallets, evidence: BURST_SAME_AMOUNT, SHARED_FUNDER): 0x1111111111111111111111111111111111111111, 0x2222222222222222222222222222222222222222, 0x3333333333333333333333333333333333333333

## Keep
- 0x4444444444444444444444444444444444444444 — cluster 2 (1 wallets), no evidence, confidence 0/100

## Review
None.

## Remove
- 0x1111111111111111111111111111111111111111 — cluster 1 (3 wallets), BURST_SAME_AMOUNT, SHARED_FUNDER, confidence 80/100
- 0x2222222222222222222222222222222222222222 — cluster 1 (3 wallets), BURST_SAME_AMOUNT, SHARED_FUNDER, confidence 80/100
- 0x3333333333333333333333333333333333333333 — cluster 1 (3 wallets), BURST_SAME_AMOUNT, SHARED_FUNDER, confidence 80/100

## Clean list
0x4444444444444444444444444444444444444444
```

The suite also asserts: shared funder alone is review, burst alone is
review, duplicate rows are remove with row-based totals, the one-line
semicolon client format parses, malformed rows are counted, missing CSV is a
clear error, and repeated runs are identical. It ends with:
`All ClaimGraph Auditor tests passed.`
