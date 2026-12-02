# Token Launch Radar — model `radar-2`

[![make.fun — token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/c/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/blacksky2301/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/blacksky2301/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A radar that ranks protocols which **record no token** by the **implied value**
of the token they would have if they launched one with their record as it is —
and tells the reader how to farm each one. It does **not** predict whether or
when any protocol launches a token. Every implied value on the board is this
entry's own claim, never make.fun's.

Built for the make.fun competition
[`token-radar-01`](https://make.fun/c/token-radar-01) — "Build the best token
launch radar". Submission deadline: **14 December 2026, 10:00 UTC**.

## What it ranks

The board holds **178 rows**: all **40 protocols of the snapshot's watchlist**
plus all **138 other pre-token protocols** the house rule lets through. No row
is added or removed by hand.

A protocol is ranked only if it **records no token** (`gecko_id` and `symbol`
both null, `mcap_usd` null) **and** clears every exclusion in the house's
watchlist rule:

- category is not Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking,
  Restaked BTC or CEX;
- name carries no whole word `wrapped`, `staked` or `staking`;
- name does not begin with an exchange name (Binance, Coinbase, Bybit, Kraken,
  Bitget, OKX, Bitfinex, Gemini);
- name does not end in a version marker (`V2`, `v2`, `2.0`, …);
- it is not one of 20 known parent-protocol products (see below).

The same test applies to watchlist rows and to early rows alike. The starter
model's looser test let 39 ineligible rows onto its board; this model lets in
none. The strict test leaves only 138 early rows below the $50M floor, so the
board is 178 rows, not 200 — a 200-row board would require ranking protocols
the rule excludes.

**Language:** the board and the dashboard say a protocol "records no token",
never that it "has no token": DefiLlama's record is not proof, and a listed
protocol may in reality already have a token the record misses.

## The value model — `radar-2`

Every row is scored by one function of the snapshot's own figures. No protocol
name is ever special-cased in the scoring.

```
size       = 40 × tvl_usd^0.75
growth     = clamp(change_7d, −60%, +120%)          (missing → 0%)
growthMult = 1 + 0.5 × growth / 100
maturity   = 0.60 + 0.40 × min(age_days, 1095) / 1095   (age unknown → 365 days)
breadth    = 1 + 0.02 × min(chains − 1, 10)
category   = multiplier from the table below
implied    = max(1, round(size × growthMult × maturity × breadth × category))
```

- **Size is a power law, not a multiple.** `tvl^0.75` means the implied/TVL
  ratio falls as TVL rises: the largest protocol prices near the market median
  mcap/TVL, the smallest near the market's 75th percentile (see Calibration).
  A linear `TVL × 0.25` lets the TVL whales decide the whole board; the power
  law does not.
- **Growth is winsorised.** One week of +4,448% (Shift DeFi) is capped at
  +120%, so its growth multiplier is 1.60, not 23.24. Without the clamp Shift
  DeFi would rank #2 at ~$345M; with it, it ranks #34 at $23.7M.
- **Maturity rewards survival, capped.** A protocol listed 3+ years scores
  1.00, a newborn 0.60. The listing record starts 2021-10-20, so the 1,095-day
  cap binds for the oldest protocols. Unknown listing date scores as 365 days
  (0.73) — neither newborn nor veteran.
- **Breadth rewards distribution.** Each chain beyond the first adds 2%, up to
  ten extra chains (max 1.20). A protocol on 11 chains is genuinely more
  distributed than a single-chain one; a protocol on 176 chains is not 176×
  more distributed, hence the cap.
- **Category tilts, never overrides.** Multipliers live in a 0.70–1.20 band,
  so category can move a row a few places but cannot outrank TVL.

### Category multipliers

| Multiplier | Categories |
|---|---|
| 1.20 | Dexs, Derivatives |
| 1.15 | Lending, Prediction Market, Basis Trading |
| 1.10 | Risk Curators, Onchain Capital Allocator, Yield Aggregator |
| 1.05 | Yield, Leveraged Farming, Liquidity Manager, Interest Rate Derivatives |
| 1.00 | Restaking, Farm, Indexes, Uncollateralized Lending, Governance Incentives, Collateral Markets, Staking Pool (and any category not listed) |
| 0.95 | Anchor BTC, Decentralized BTC |
| 0.90 | CeDeFi, Crypto Card Issuer, Payments, Insurance |
| 0.85 | CDP, RWA, Dual-Token Stablecoin |
| 0.80 | Stablecoin Wrapper |
| 0.70 | Chain |

The table is a judgement call in a narrow band, cross-checked against the live
market's mcap/TVL medians — not copied from them, because several medians rest
on 3–5 protocols.

### Calibration against the live market

The snapshot's 144 live-token protocols (those with `mcap_usd`) give an
empirical anchor for what a token is worth relative to TVL: mcap/TVL median
**0.169**, 25th percentile 0.032, 75th percentile **1.001**. `K = 40` and the
exponent `0.75` are set so the board's implied/TVL ratios land inside that
observed distribution: the largest protocol (Steakhouse, $2.75B TVL) prices at
a ratio of **0.18**, essentially the market median; the smallest protocol
prices at **1.04**, essentially the market's 75th percentile; the board median
ratio is 0.48.

### The parent-protocol trap

The snapshot omits DefiLlama's `parentProtocol` field, so the visible rule
cannot reproduce the watchlist exactly. Twenty pre-token protocols above the
$50M floor pass every visible test yet are off the watchlist; the only
explanation is a parent protocol. The largest, **Sentora Curator ($2.76B
TVL)**, would top the board on TVL alone. All twenty are excluded, each with
its parent named in the model's `KNOWN_PARENT` table (`lib/model.ts`: Sentora,
Polymarket, CIAN, DeFi Saver, Mellow, BitFi, Figure Markets ×2, Theo Network,
Extended, Avant, Stellar, Loopscale, IPOR, Circle ×2, Arcus, Solv, AZverse,
Nado). The exclusion is a filter, not part of the value formula: the formula
never reads a protocol name. Below the $50M floor the same trap may hide
further parent products that no snapshot field can reveal; those are accepted
as a residual risk, stated here rather than hidden.

## Farm plans

Each row carries 6 steps (7 where the category has a second action or an
eligibility check). Plans are generated from the protocol's own category,
first chain, TVL and age — never from a hand-written list of names:

- **Capital** follows TVL: ≥$1B → $200; ≥$100M → $100; ≥$10M → $50; else $25.
- **Hold** follows age: <180 days → 60 days; <365 days → 45 days; older or
  unknown → 30 / 45 days.
- **Core action follows category**: DEX → provide liquidity + swap weekly;
  lending → supply + small borrow; derivatives → margin + one small hedged
  position; curators/allocators → deposit into a vault; CDP → lock collateral,
  mint ≤⅓; basis → hold through a funding cycle; RWA / uncollateralised
  lending → eligibility check first (allowlist / identity check, never pay for
  access); Chain → move funds onto the network and use an app built on it;
  Payments on Bitcoin (Lightning Network) → open a payment channel and route
  payments; card issuer → order the card and spend; insurance → buy cover.
- Every step states its **cost and time**. Steps that cannot be farmed in the
  usual sense say so: chains and payment networks get "check whether a points
  program exists at all" instead of an invented points page.
- No step invents facts outside the snapshot: no points program, airdrop or
  yield figure is claimed. The snapshot has no fees, revenue, volume or user
  counts, so the plans use only category, chain, TVL and age.

## The dashboard

A static page, no framework, no network, no fetch: `dashboard/index.html`,
`dashboard/app.css`, `dashboard/app.js` (37,746 bytes total, under the 64 KB
source cap). It reads `data.js` (`window.RADAR`) written beside it by `main.ts`.

- **Board**: all 178 rows, sortable by rank, name, TVL, implied value, score,
  chain or category. Score is a 0–100 log scale of implied value (rank 1 = 100);
  the top 10 rows are highlighted.
- **Detail view**: click any row (or open `#p=<slug>`). Shows the full model
  breakdown from that row's own record — size, growth, maturity, breadth and
  category multipliers — and recomputes the implied value on the page from the
  same formula, printing whether it matches the board. Then the farm plan,
  every step with its cost and time. Unknown listing dates show as "unknown"
  and are treated as 365 days, never invented.
- **Filters**: text search, multi-select chain chips, category dropdown, TVL
  range, minimum score, and a "records no token" toggle, with a live count of
  rows shown.

## Data source

The sealed snapshot is DefiLlama's protocol index, fetched
**2026-11-14T01:18:33.201Z** (`as_of` **2026-11-14**, source
`DefiLlama https://api.llama.fi/protocols`): **758 protocols** at or above
$5,000,000 TVL, each with exactly ten fields (`slug`, `name`, `category`,
`chains`, `tvl_usd`, `change_7d`, `mcap_usd`, `listed_at`, `gecko_id`,
`symbol`), and a **watchlist of 40** protocols at or above the **$50,000,000**
floor that record no token. The program reads the snapshot the grader mounts
at `/input/snapshot.json`; it never fetches anything.

## How to run

Requires Node.js 22.18 or later (standard library only, no install, no network).

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

This writes `out/board.json` (178 rows), `out/data.js`, `out/dashboard/`,
`out/screenshots/` and `out/dossier.json` (built with
`vendor/makefun-board.ts`, byte-for-byte the library the scorer runs).
Running it twice on the same snapshot writes byte-identical output.

## Repository layout

```
main.ts                  entrypoint: reads the snapshot, writes board.json,
                         data.js, dashboard/, screenshots/, dossier.json
lib/model.ts             model radar-2: scoring, exclusions, farm plans,
                         snapshot parsing, board validation
dashboard/               index.html, app.css, app.js (static, offline)
screenshots/             1-board.png, 2-detail.png, 3-filtered.png
vendor/makefun-board.ts  make.fun's dossier library, copied verbatim, unmodified
LICENSE                  MIT
```

## Results on this snapshot

- 178 rows (40 watchlist + 138 early), ranks 1–178, all 178 implied values
  distinct and strictly decreasing with rank.
- Top 10: Steakhouse Financial $501.2M, Gauntlet $343.1M, Veda $330.6M, USDD
  $168.1M, Upshift $157.8M, Nonce Capital $89.8M, RockawayX $78.5M,
  Bittensor dTAO $77.8M, Hyperithm $73.6M, Symbiotic $69.8M.
- Total implied value $4.20B; range $2.5M–$501.2M; 1,133 farm steps in total.

## License

MIT — see `LICENSE`.
