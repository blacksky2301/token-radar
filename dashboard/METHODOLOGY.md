# Token Radar — model radar-3: methodology

Snapshot: DefiLlama, as of 2026-11-14, fetched 2026-11-14T01:18:33.201Z,
floor $50M. 758 protocols at or above $5M TVL. Board: 178 rows =
40 watchlist + 138 early finds below the floor, ranked by implied value.

## 1. Value — a power law fit on the data

Ground truth: the market cap of protocols that already record a token.
Only the 128 with `mcap_usd > 0` are used; the 16 with market cap at or
below zero (15 zeros and autofinance at −1, whose gecko_id names tokemak —
a plain source error) are excluded, because log(0) and log(−1) are
undefined and they corrupted the earlier correlation.

```
implied = exp(6.9646 + 0.5223 * ln(TVL)) * (1 + 0.25 * g)
g = clamp(change_7d, -60%, +120%) / 100   (missing -> 0)
```

Fit by OLS on log market cap vs log TVL (n=128). Full-precision
coefficients live in data.js; the page recomputes every row from them and
reports 178/178 implied values matching the board at dollar precision.
Slope below 1 means implied/TVL falls as TVL grows: about 0.67 at $5M,
0.22 at $50M, 0.053 at $1B. The slope is 0.52–0.65 under every cut tried
(outliers removed, TVL >= $50M, TVL >= $100M) and the top of the board
moves under 5% between cuts.

Held-out (5-fold CV, log scale): intercept only R² −0.013; logTVL alone
R² **0.186**, median error 84%; +growth 0.173; +age 0.115; +logChains
0.115; +category shrunk 0.109. **Age, chain count and category were all
dropped from value** — each cut CV R² from 0.186 to about 0.11, in CV and
in ten repeated 80/20 splits alike. The growth tilt is kept small (0.25,
halved from v1) at a measured cost of about 0.013 of CV R²; it is a
judgement call, stated as one.

**Read the numbers straight.** The best model is still weak: CV R² 0.186,
median error 84%, residual SD (log) 2.093, 95% interval about ±60×. A
typical implied value is off by about 2×. Two adjacent rows are not
statistically different. Implied values are order-of-magnitude estimates;
the board ranks by the point estimate and never presents them as exact.
The one extreme growth, shift-defi at +4,448%, is clamped to +120%
(tilt ×1.30, rank #33, $14.07M); unclamped it would have reached about
$345M and rank #2. Board implied/TVL: median 0.345, inside the observed
mcap/TVL range (median 0.214, p75 1.047). Total implied $1.84B
(v1: $4.20B); top $89.6M (v1: $501M).

## 2. Odds — a cross-sectional logistic, not a launch forecast

The label is "records a token today" (416 of 758). Odds estimate which
pre-token protocols resemble token-having ones. They do **not** predict
whether or when a token is issued — there is no token-issue date in the
snapshot and no time panel.

```
logit = -1.3929 + 0.7514 * ageYr - 0.9228 * g + 1.8707 * ageMiss + catOffset
odds  = 1 / (1 + exp(-logit))
ageYr = min(age_days, 1095) / 365   (listed_at null -> 365 days)
```

Held-out (5-fold CV Brier, base rate 0.2476): intercept 0.2485; +logTVL
0.2490 (dropped — TVL does not predict the label, the token rate is
nearly flat across TVL); +age 0.2339; +growth 0.2326; +ageMissing 0.2146;
+category offset 0.2099; **final spec 0.1969** (about 20% better than
base rate). Category offsets are shrunk (alpha 10, only when n >= 5):
Risk Curators −1.497 (5 of 39 record a token), Lending +0.950 (59 of 75).
Calibration is close to the diagonal across deciles; worst is decile 5
(predicted 0.533, observed 0.382).

A missing listing date is a missingness signal: protocols without a
recorded listing date are usually older and already tokenised in
DefiLlama's records. It is used because the Brier score improves in CV,
not because it means a protocol launches faster.

Expected value = implied × odds. Rank is by implied, never by expected.
Verdicts: FARM when expected >= $10M (16 rows), WATCH $3M–$10M
(60 rows), SKIP below $3M (102 rows). The expected/cost ratio is shown
but never used as a verdict: its board median is about 48,705×, so every
row would "profit" thousands of times over if read as personal ROI.
Expected value is a protocol-level figure; a farmer receives only an
unknown share of it.

## 3. Farm plans

Capital by TVL tier ($200 / $100 / $50 / $25) plus a gas estimate of $5
for the first chain + $3 per extra chain, capped at $17 (total $30–$217).
Gas is an estimate, not a measured fee — the snapshot carries no gas,
yield or points-program data, so no airdrop, yield or points figure is
ever stated as fact. Hold: 60 days if age < 180 days, 45 days if
< 365 days, else 30 days; unknown age -> 45 days. Top 20 rows by implied
value get 10 steps (verify, wallet, eligibility, core action, second
action, weekly action, hold, tracking, claim, exit); other rows get 6–7
steps. Every step states its cost and time. Steps that cannot be farmed
in the usual sense (Chain, Payments) say to check whether a points
program exists at all, instead of inventing one.

## 4. Coverage — all 758 protocols

40 watchlist + 138 eligible below the floor + 416 records a token +
133 wrapped / staked / bridged / CEX by the visible rule + 11 versioned
names + 20 known-parent products + 0 unexplained = 758. Precedence:
records a token, then watchlist, then known-parent, then visible rule,
then versioned, then eligible. The 20 known-parent slugs come from the
v1 methodology, not from the snapshot. Residual risk: a parent product
below the $50M floor cannot be detected — no snapshot field reveals it —
so the 138 early rows carry that risk.

## 5. Integrity

414 flag events on 354 distinct protocols; 9 board rows flagged, none
removed. change_7d null: 4. listed_at null: 113. Extreme change: 1
(shift-defi). Records a token but market cap null: 272. Market cap at or
below zero: 16. mcap/TVL above 5: 8 (rain 400×, nexo 69× — the reason
MAPE tops 1,000% and median error is the metric that decides).
Near-duplicate names: 35 pairs, mostly valid version families; two need
a human eye (gain ~ rain, vena-finance ~ veno-finance). One check was
removed outright: "TVL abnormal vs category" flags 59 of the 63
protocols over $1B, because TVL is lognormal inside every category — it
cannot discriminate, so the page says so instead of pretending to check.

## 6. What v2 changed from v1

v1 set its value formula by hand (exponent 0.75, a K=40 anchor,
maturity/breadth/category tables) with no held-out check; v2 fits the
power law and drops every extra term the CV rejects. v1 had no odds,
expected value or verdict; v2 adds all three. v1's top implied value was
$501M and its board total $4.20B; the fit puts them at $89.6M and
$1.84B, while the ranking barely moves. v1's calibration used 144
protocols including 16 with market cap at or below zero; the clean n=128
gives median mcap/TVL 0.214.
