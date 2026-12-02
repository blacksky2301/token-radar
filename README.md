# Token Radar — model radar-3

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/blacksky2301/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/blacksky2301/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for the [make.fun bounty "Build the best token launch radar"](https://make.fun/bounty/token-radar-01) (`token-radar-01`).

## What it is

A radar over the 758 protocols in the sealed DefiLlama snapshot (as of
2026-11-14, floor $50M). It ranks the 178 protocols that record no token —
40 on the house watchlist plus 138 early finds below the floor — by an
implied value, estimates each one's odds of resembling a token-having
protocol, and gives every row a concrete farm plan with cost and time.

## The model (radar-3)

**Value — a power law fit on the data, not a hand-set formula.**
`implied = exp(6.9646 + 0.5223 × ln(TVL)) × (1 + 0.25 × g)`, with `g` the
7-day TVL change clamped to −60%/+120%. Fit by OLS on the 128 protocols
with a market cap above zero. 5-fold CV R² (log scale) **0.186**, median
error 84% — an order-of-magnitude estimate, stated as one on the page.
Age, chain count and category were all tested and **dropped from value**:
each cut CV R² from 0.186 to about 0.11.

**Odds — a cross-sectional logistic.** Age, growth, a missing-listing-date
flag and a shrunk category offset; 5-fold CV Brier **0.1969** vs a 0.2476
base rate. Odds are a cross-sectional probability on the snapshot, not a
forecast of whether or when a token is issued. Expected value = implied ×
odds. Verdicts: FARM at expected ≥ $10M (16 rows), WATCH $3M–$10M
(60 rows), SKIP below $3M (102 rows).

**Board:** 178 rows, total implied **$1,837,549,504**, total expected
$664,911,124. Top 3 by implied: Steakhouse Financial $89,629,529 (FARM),
Gauntlet $68,323,189 (WATCH), Veda $65,663,800 (FARM). Top by expected:
USDD $23,881,707. Rank is by implied value, never by expected — nonce-capital
is #6 by implied but a SKIP (odds 0.063), while lightning-network is #14 by
implied but a FARM (odds 0.790).

## The dashboard

`dashboard/` is a self-contained page (no network, no framework): a sortable,
filterable board (verdict / category / chain / watchlist / search), a detail
view for every protocol that recomputes implied value and odds on the page
from the snapshot figures and says whether the recomputation matches the
board (178/178 on both), a methodology panel with the held-out tables, an
integrity strip (414 flag events, 9 board rows flagged, none removed), and
a coverage panel accounting for all 758 protocols. Deep-links work through
`location.hash` (`#detail=<slug>`, `#verdict=FARM`, …). Full write-up in
`dashboard/METHODOLOGY.md`.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Node 22, standard library only. Two runs produce byte-identical
`board.json`, `data.js` and `dossier.json`.

## License

MIT — see [LICENSE](LICENSE).
