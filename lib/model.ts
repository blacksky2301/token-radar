// Token Radar v2 — model `radar-3` (design.md, Phase 1).
//
// Board: every watchlist protocol (40) + every other pre-token protocol that
// clears the house watchlist rule (138) = 178 rows, ranked by implied value.
//
// Value (fit OLS on n=128 live protocols with mcap_usd > 0; design.md §2.3):
//   implied = exp(A + B * ln(TVL)) * (1 + 0.25 * g)
//   g = clamp(change_7d, -60, +120) / 100 (missing -> 0)
// A and B below are the full-precision fit values from Phase 1
// (analysis/final-models.json: a=6.9645664672331495, b=0.5222655510357025).
// design.md §2.3 prints them rounded to 4dp (6.9646 / 0.5223), but the rounded
// pair shifts every implied value by about +0.08% and breaks the §8 top-10
// dollar figures (e.g. steakhouse $89,629,529). The full-precision pair
// reproduces §8 exactly, so the engine uses it; see the handover note.
//
// Odds (logistic, fit on all 758; design.md §3.3):
//   logit = I + AGE * ageYr - G * g + MISS * ageMiss + catOffset
//   ageYr = min(age_days ?? 365, 1095) / 365; ageMiss = 1 if listed_at null.
// The raw coefficients below are the exact conversion of the standardized fit
// in final-models.json (beta/sp); design.md §3.3 prints them rounded to 4dp
// (-1.3929 / 0.7514 / -0.9228 / 1.8707). Category offsets are the full-precision
// shrinkage offsets (alpha=10, n>=5 only) from analysis/odds-cat-offsets.json;
// design.md §3.3 prints them to 3dp.
//
// Expected = implied * odds. Rank is by implied, never by expected (§3.5).
// Verdicts (§6.2): FARM expected >= $10M; WATCH >= $3M; else SKIP.
// Farm cost (§6.1): capital by TVL tier + gas $5 + $3 * min(chains-1, 4).
// No protocol name is special-cased in any scoring formula. KNOWN_PARENT is
// an exclusion filter only (§5f), exactly as in methodology v1 §5.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's version label. */
export const MODEL_VERSION = 'radar-3';

/** Value fit (OLS, n=128, mcap>0): log(mcap) = A + B * log(TVL). */
export const VALUE_INTERCEPT = 6.9645664672331495;
export const VALUE_SLOPE = 0.5222655510357025;
export const VALUE_RESID_SD_LOG = 2.093;
export const VALUE_GROWTH_WEIGHT = 0.25;
export const GROWTH_FLOOR = -60;
export const GROWTH_CAP = 120;

/** Odds fit (logistic, n=758), raw coefficients. */
export const ODDS_INTERCEPT = -1.3929142859415258;
export const ODDS_AGE = 0.7514039118923485;
export const ODDS_GROWTH = -0.9227982682430762;
export const ODDS_AGE_MISSING = 1.8707329751219206;
export const ODDS_AGE_CAP_DAYS = 1095;
export const ODDS_UNKNOWN_AGE_DAYS = 365;

/** Category offsets for the odds model (shrinkage alpha=10, n>=5 only; else 0). */
export const CAT_OFFSET: Record<string, number> = {
  'Risk Curators': -1.4965972936665644,
  'CEX': -1.0657767537480272,
  'Onchain Capital Allocator': -0.7217026877276695,
  'Chain': -0.3097470456786813,
  'Staking Pool': -0.19813611481471502,
  'Farm': -0.19904075275670774,
  'Bridge': -0.19660519098030244,
  'Derivatives': -0.141624927974049,
  'CDP': -0.13076798159707836,
  'Liquid Staking': -0.12820659393931738,
  'RWA': -0.10389096408852899,
  'Canonical Bridge': -0.053910227821260925,
  'Yield Aggregator': 0.17036206075130014,
  'Leveraged Farming': 0.1805394873675741,
  'Restaking': 0.1805394873675741,
  'Basis Trading': 0.19457613854652486,
  'Liquid Restaking': 0.22895463131779678,
  'Indexes': 0.4474647423332082,
  'Cross Chain Bridge': 0.5385349570392688,
  'Token Locker': 0.6476568543930686,
  'Dexs': 0.748956939218018,
  'Lending': 0.949602694367925,
  'Liquidity Manager': 0.13788441661173637,
  'Yield': 0.13260896213631376,
};

/** Verdict thresholds on expected value (design.md §6.2). */
export const FARM_THRESHOLD_USD = 10_000_000;
export const WATCH_THRESHOLD_USD = 3_000_000;

/** Categories that exclude a protocol from the board (house watchlist rule). */
export const EXCLUDED_CATEGORIES: ReadonlySet<string> = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** Exchange names whose prefix excludes a protocol (adds 0 rows beyond category; §5d). */
export const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/**
 * Known parent-protocol products (design.md §5f, from methodology v1 §5).
 * Exclusion filter only — never read by any scoring formula. slug -> parent.
 */
export const KNOWN_PARENT: Record<string, string> = {
  'sentora-curator': 'Sentora',
  'polymarket-international': 'Polymarket',
  'cian-yield-layer': 'CIAN',
  'defi-saver-asset-management': 'DeFi Saver',
  'mellow-core': 'Mellow',
  'bitfi-basis': 'BitFi',
  'figure-markets-prime': 'Figure Markets',
  'figure-markets-exchange': 'Figure Markets',
  'theo-network-thusd': 'Theo Network',
  'extended-perps': 'Extended',
  'avant-avusd': 'Avant',
  'stellar-defi-hub': 'Stellar',
  'loopscale-lending': 'Loopscale',
  'ipor-fusion': 'IPOR',
  'circle-gateway': 'Circle',
  'usdcx': 'Circle',
  'arcus-perps': 'Arcus',
  'solv-strategies': 'Solv',
  'azverse-perps': 'AZverse',
  'nado-spot': 'Nado',
};

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    intercept: number;
    slope: number;
    base_value_usd: number;
    growth_pct: number;
    growth_multiplier: number;
    age_days: number | null;
  };
  odds: {
    logit: number;
    age_years: number;
    age_missing: number;
    category_offset: number;
    odds: number;
  };
  expected_usd: number;
  verdict: 'FARM' | 'WATCH' | 'SKIP';
  farm: {
    capital_usd: number;
    gas_usd: number;
    total_cost_usd: number;
    cost_ratio: number;
    hold_days: number;
  };
  integrity_flags: string[];
  farm_steps: string[];
}

/** The dashboard's view of one row (data.js). */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  base_value_usd: number;
  growth_pct: number;
  growth_multiplier: number;
  logit: number;
  age_years: number;
  age_missing: number;
  category_offset: number;
  odds: number;
  expected_usd: number;
  verdict: 'FARM' | 'WATCH' | 'SKIP';
  capital_usd: number;
  gas_usd: number;
  total_cost_usd: number;
  cost_ratio: number;
  hold_days: number;
  integrity_flags: string[];
  farm_steps: string[];
}

/** One coverage group (design.md §5): every protocol in exactly one group. */
export interface CoverageGroup {
  key: string;
  label: string;
  count: number;
  examples: string[];
}

/** Integrity summary, computed live from the snapshot (design.md §4). */
export interface IntegritySummary {
  change_7d_null: { count: number; slugs: string[] };
  listed_at_null: { count: number };
  category_null: number;
  chains_empty: number;
  extreme_change: { count: number; slugs: string[] };
  token_mcap_null: { count: number };
  mcap_le_zero: { count: number; slugs: string[] };
  mcap_tvl_gt_5: { count: number; slugs: string[] };
  near_duplicate_pairs: { count: number; pairs: string[][]; review: string[] };
  total_flag_events: number;
  distinct_flagged_protocols: number;
  board_flagged: { count: number; slugs: string[] };
}

/** Held-out evidence, as reported in design.md §2.2, §3.2 and §3.4. */
export const HELD_OUT = {
  value: {
    n_train: 128,
    cv_r2_log: 0.186,
    cv_med_ape: 0.841,
    cv_mape: 9.78,
    resid_sd_log: 2.093,
    variants: [
      { variant: 'V0 intercept only', cv_r2_log: -0.013, cv_med_ape: 0.923, decision: 'baseline' },
      { variant: 'V1 logTVL', cv_r2_log: 0.186, cv_med_ape: 0.841, decision: 'KEPT - core model' },
      { variant: 'V2 +growth (clamp)', cv_r2_log: 0.173, cv_med_ape: 0.882, decision: 'kept as small tilt only (0.25)' },
      { variant: 'V3 +age (capped)', cv_r2_log: 0.115, cv_med_ape: 0.877, decision: 'DROPPED from value' },
      { variant: 'V4 +logChains', cv_r2_log: 0.115, cv_med_ape: 0.88, decision: 'DROPPED from value' },
      { variant: 'V5 +category shrunk k=5', cv_r2_log: 0.109, cv_med_ape: 0.88, decision: 'DROPPED from value (overfit)' },
    ],
  },
  odds: {
    base_brier: 0.2476,
    cv_brier: 0.1969,
    variants: [
      { variant: 'O0 intercept only', cv_brier: 0.2485, decision: 'baseline' },
      { variant: 'O1 +logTVL', cv_brier: 0.249, decision: 'DROPPED - TVL does not predict has_token' },
      { variant: 'O2 +age', cv_brier: 0.2339, decision: 'kept' },
      { variant: 'O3 +growth', cv_brier: 0.2326, decision: 'kept' },
      { variant: 'O5 +ageMissing', cv_brier: 0.2146, decision: 'kept' },
      { variant: 'O6 +category offset', cv_brier: 0.2099, decision: 'see O-final' },
      { variant: 'O-final age+growth+ageMissing+category', cv_brier: 0.1969, decision: 'KEPT - final spec' },
    ],
    calibration_deciles: [
      { decile: 1, predicted: 0.138, observed: 0.16 },
      { decile: 2, predicted: 0.268, observed: 0.303 },
      { decile: 3, predicted: 0.362, observed: 0.368 },
      { decile: 4, predicted: 0.448, observed: 0.5 },
      { decile: 5, predicted: 0.533, observed: 0.382 },
      { decile: 6, predicted: 0.621, observed: 0.613 },
      { decile: 7, predicted: 0.688, observed: 0.632 },
      { decile: 8, predicted: 0.734, observed: 0.855 },
      { decile: 9, predicted: 0.798, observed: 0.842 },
      { decile: 10, predicted: 0.874, observed: 0.829 },
    ],
  },
};

/** Everything the dashboard needs: the board, coverage, integrity and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  model: {
    value: { intercept: number; slope: number; growth_weight: number; growth_floor: number; growth_cap: number; resid_sd_log: number; n_train: number; cv_r2_log: number; cv_med_ape: number };
    odds: { intercept: number; age_coef: number; growth_coef: number; age_missing_coef: number; age_cap_days: number; unknown_age_days: number; category_offsets: Record<string, number>; cv_brier: number; base_brier: number };
    farm: { farm_threshold_usd: number; watch_threshold_usd: number };
  };
  watchlist_size: number;
  board_size: number;
  early_size: number;
  has_token_count: number;
  verdict_counts: { FARM: number; WATCH: number; SKIP: number };
  total_implied_usd: number;
  total_expected_usd: number;
  top_by_expected: string[];
  coverage: { total: number; groups: CoverageGroup[]; note: string };
  integrity: IntegritySummary;
  held_out: typeof HELD_OUT;
  rows: RadarRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Growth tilt input: clamped change_7d in per cent (missing -> 0). */
export function growthPct(p: SnapshotProtocol): number {
  return Math.min(GROWTH_CAP, Math.max(GROWTH_FLOOR, finite(p.change_7d, 0)));
}

/** The implied value and its pieces (design.md §2.3). */
export function impliedValue(p: SnapshotProtocol): { implied: number; base: number; growthPct: number; growthMult: number } {
  const gPct = growthPct(p);
  const g = gPct / 100;
  const base = Math.exp(VALUE_INTERCEPT + VALUE_SLOPE * Math.log(p.tvl_usd));
  const growthMult = 1 + VALUE_GROWTH_WEIGHT * g;
  const implied = Math.max(1, Math.round(base * growthMult));
  return { implied, base, growthPct: gPct, growthMult };
}

/** The odds and its logit pieces (design.md §3.3). */
export function oddsValue(p: SnapshotProtocol, asOf: string): { odds: number; logit: number; ageYr: number; ageMiss: number; catOffset: number; age: number | null } {
  const age = ageDays(asOf, p.listed_at);
  const ageYr = Math.min(age ?? ODDS_UNKNOWN_AGE_DAYS, ODDS_AGE_CAP_DAYS) / 365;
  const ageMiss = p.listed_at === null ? 1 : 0;
  const g = growthPct(p) / 100;
  const catOffset = p.category !== null ? (CAT_OFFSET[p.category] ?? 0) : 0;
  const logit = ODDS_INTERCEPT + ODDS_AGE * ageYr + ODDS_GROWTH * g + ODDS_AGE_MISSING * ageMiss + catOffset;
  const odds = 1 / (1 + Math.exp(-logit));
  return { odds, logit, ageYr, ageMiss, catOffset, age };
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A whole word wrapped / staked / staking anywhere in the name. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/**
 * Why a protocol is excluded from the board, or null when it clears every
 * visible rule. Precedence for coverage accounting (§5): known-parent, then
 * visible (category / name word / exchange prefix), then versioned.
 */
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (KNOWN_PARENT[p.slug] !== undefined) return `known-parent (${KNOWN_PARENT[p.slug]!})`;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return `category ${p.category}`;
  if (WRAPPED_WORD.test(p.name)) return 'name contains wrapped/staked/staking';
  const lower = p.name.toLowerCase();
  for (const ex of EXCHANGE_PREFIXES) {
    if (lower === ex.toLowerCase() || lower.startsWith(`${ex.toLowerCase()} `) || lower.startsWith(`${ex.toLowerCase()}-`)) return `name starts with exchange ${ex}`;
  }
  if (VERSIONED.test(p.name)) return 'versioned name';
  return null;
}

/** Whether a protocol is one the board may rank: pre-token and no exclusion. */
export function isEligible(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** Format whole dollars with thousands separators (deterministic, locale-free). */
export function formatUsd(n: number): string {
  return `$${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

/* ---- Farm plans (design.md §6) ---- */

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL (§6.1). */
export function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 100_000_000) return 100;
  if (p.tvl_usd >= 10_000_000) return 50;
  return 25;
}

/** Gas estimate: $5 for the first chain + $3 per extra chain, capped at $17 (§6.1). */
export function gasFor(p: SnapshotProtocol): number {
  return 5 + 3 * Math.min(Math.max(p.chains.length - 1, 0), 4);
}

/** How long to hold, from the protocol's age (§6.1); unknown age -> 45 days. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function verdictFor(expected: number): 'FARM' | 'WATCH' | 'SKIP' {
  if (expected >= FARM_THRESHOLD_USD) return 'FARM';
  if (expected >= WATCH_THRESHOLD_USD) return 'WATCH';
  return 'SKIP';
}

/** Integrity flags on one board row (§4): at most one of each, never a removal. */
export function integrityFlags(p: SnapshotProtocol): string[] {
  const flags: string[] = [];
  if (p.change_7d === null) flags.push('growth unknown');
  if (p.listed_at === null) flags.push('age unknown');
  if (p.change_7d !== null && Math.abs(p.change_7d) > 200) flags.push('extreme growth (clamped)');
  return flags;
}

const cat = (p: SnapshotProtocol): string => (p.category ?? '').toLowerCase();

/** Categories whose farm plan starts with an eligibility check (§6.4). */
function needsEligibility(p: SnapshotProtocol): boolean {
  const c = cat(p);
  return c === 'rwa' || c === 'uncollateralized lending' || c === 'chain' || c === 'payments';
}

/** Categories with a distinct second action (§6.4). */
function hasSecondAction(p: SnapshotProtocol): boolean {
  const c = cat(p);
  return (
    c.includes('dex') ||
    c.includes('lend') ||
    c === 'cdp' ||
    c.includes('derivative') ||
    c.includes('perpetual') ||
    c.includes('basis trading') ||
    c.includes('yield') ||
    c.includes('curator') ||
    c.includes('allocator') ||
    c.includes('leveraged farming') ||
    c.includes('liquidity manager') ||
    c.includes('collateral') ||
    c.includes('restak')
  );
}

/** The eligibility-check step for a category (never pay for access). */
function eligibilityStep(p: SnapshotProtocol): FarmStep {
  const c = cat(p);
  if (c === 'rwa' || c === 'uncollateralized lending') {
    return {
      text: `Check ${p.name}'s allowlist or identity requirements on its own site first, and only proceed if you already qualify`,
      cost: 'nothing to check, and never pay for access',
      time: '10 minutes',
    };
  }
  if (c === 'chain' || c === 'payments') {
    return {
      text: `Check whether ${p.name} runs a points program at all on its own site, because a chain or payment network may have none`,
      cost: 'nothing to check',
      time: '10 minutes',
    };
  }
  return {
    text: `Open ${p.name}'s own docs and check what activity counts as eligible, and do not trust a third-party points list`,
    cost: 'nothing to check',
    time: '10 minutes',
  };
}

/** The category's core action, in the words a farmer can follow. */
function coreAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = cat(p);
  const name = p.name;
  if (c.includes('dex')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open`;
  if (c === 'cdp') return `Lock $${capital} of collateral in ${name} on ${chain} and keep the position open`;
  if (c.includes('lend') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open`;
  if (c.includes('derivative') || c.includes('perpetual')) return `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small position`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares`;
  if (c.includes('basis trading')) return `Deposit $${capital} of USDC into ${name} on ${chain} and hold it through a funding cycle`;
  if (c === 'rwa') return `Mint $${capital} of ${name}'s yield asset on ${chain} and hold it`;
  if (c === 'chain') return `Move $${capital} onto ${chain} through ${name} and use an app built on it`;
  if (c === 'payments') return `Open a payment channel on ${name} with $${capital} and route payments through it`;
  if (c.includes('card')) return `Order the ${name} card and spend $${capital} through it`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}`;
  if (c.includes('index')) return `Deposit $${capital} into ${name}'s index on ${chain} and hold the position`;
  if (c.includes('locker')) return `Lock $${capital} of tokens through ${name} on ${chain} and keep the lock open`;
  if (c.includes('yield') || c.includes('farm') || c.includes('liquidity manager')) return `Deposit $${capital} of USDC into a ${name} vault on ${chain} and keep the shares`;
  if (c.includes('btc')) return `Deposit $${capital} of the BTC-backed asset through ${name} on ${chain} and keep the position open`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open`;
}

/** The category's second action (step 5 of a top-20 plan, or the 7th step otherwise). */
function secondAction(p: SnapshotProtocol, capital: number, chain: string): FarmStep {
  const c = cat(p);
  const name = p.name;
  if (c.includes('dex')) return { text: `Swap $10 through ${name} on ${chain} so the wallet shows trading activity as well as liquidity`, cost: '$10 to swap and about $2 of gas', time: '5 minutes' };
  if (c.includes('lend') || c.includes('collateral')) return { text: `Borrow $10 against the supply on ${name} and repay most of it, keeping a small borrow open`, cost: '$10 borrowed and about $2 of gas', time: '10 minutes' };
  if (c === 'cdp') return { text: `Mint stablecoins worth at most one third of the locked collateral on ${name}`, cost: `at most $${Math.floor(capital / 3)} minted and about $2 of gas`, time: '10 minutes' };
  if (c.includes('derivative') || c.includes('perpetual')) return { text: `Open one small hedged position on ${name} so the wallet shows both sides of the market`, cost: '$10 of margin and about $2 of gas', time: '10 minutes' };
  if (c.includes('basis trading')) return { text: `Hold the ${name} position through at least one full funding cycle before touching it`, cost: 'no extra capital, about $2 of gas to check', time: 'one funding cycle' };
  if (c.includes('yield') || c.includes('curator') || c.includes('allocator') || c.includes('leveraged farming') || c.includes('liquidity manager')) {
    return { text: `Move a small part of the position into a second ${name} vault on ${chain}`, cost: '$10 moved and about $2 of gas', time: '10 minutes' };
  }
  if (c.includes('restak')) return { text: `Restake a further $10 through ${name} so the wallet shows a second restaking action`, cost: '$10 restaked and about $2 of gas', time: '10 minutes' };
  return { text: `Make a second, different qualifying action on ${name} on ${chain}, such as a swap or a second deposit`, cost: '$10 and about $2 of gas', time: '10 minutes' };
}

function walletStep(): FarmStep {
  return {
    text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline',
    cost: 'under $3 of gas for the first transaction',
    time: '5 minutes',
  };
}

function weeklyStep(p: SnapshotProtocol): FarmStep {
  return {
    text: `Make one qualifying action each week on ${p.name}, such as a deposit, a borrow, a swap or a vote`,
    cost: 'about $2 of gas a week',
    time: '10 minutes a week',
  };
}

function holdStep(capital: number, hold: number): FarmStep {
  return {
    text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot`,
    cost: `the $${capital} stays in the position`,
    time: `${hold} days`,
  };
}

function claimStep(p: SnapshotProtocol): FarmStep {
  return {
    text: `Before you withdraw, open ${p.name}'s own points or rewards page from its official docs and claim only from the link it publishes`,
    cost: 'no fee to check, and never pay to claim',
    time: '10 minutes',
  };
}

function logStep(): FarmStep {
  return {
    text: 'Write the wallet, the dates and every transaction hash in a farm log so you can repeat the position or unwind it',
    cost: 'nothing but the log',
    time: '5 minutes',
  };
}

function verifyStep(p: SnapshotProtocol, age: number | null): FarmStep {
  const ageText = age === null ? 'listing date unknown' : `${age} days since listing`;
  return {
    text: `Verify ${p.name} before farming: category ${p.category ?? 'unknown'}, ${p.chains.length} chain${p.chains.length === 1 ? '' : 's'} starting with ${chainOf(p)}, TVL ${formatUsd(p.tvl_usd)}, ${ageText}`,
    cost: 'nothing',
    time: '15 minutes',
  };
}

function trackStep(): FarmStep {
  return {
    text: 'Record the date, the amount and the transaction hash of every step in the farm log as you go',
    cost: 'nothing but the log',
    time: '5 minutes per step',
  };
}

function exitStep(hold: number): FarmStep {
  return {
    text: `Unwind gradually after ${hold} days: withdraw in two parts, re-check eligibility before the final withdrawal, and keep the log`,
    cost: 'about $2 of gas per withdrawal',
    time: '20 minutes',
  };
}

/**
 * A protocol's farm plan (§6.4). Top 20 by implied value: 10 steps.
 * Every other row: 6 steps, or 7 when the category has a second action or an
 * eligibility check. Every step states its cost and time, and every step is
 * derived only from the protocol's category, chains, TVL and age.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, top20: boolean): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const gas = gasFor(p);
  const hold = holdDaysFor(age);
  const core: FarmStep = {
    text: coreAction(p, capital, chain),
    cost: `$${capital} of capital and about $${gas} of gas`,
    time: '15 minutes to set up',
  };
  if (top20) {
    return [
      verifyStep(p, age),
      walletStep(),
      eligibilityStep(p),
      core,
      secondAction(p, capital, chain),
      weeklyStep(p),
      holdStep(capital, hold),
      trackStep(),
      claimStep(p),
      exitStep(hold),
    ];
  }
  const steps: FarmStep[] = [walletStep()];
  if (needsEligibility(p)) steps.push(eligibilityStep(p));
  steps.push(core);
  if (hasSecondAction(p) && !needsEligibility(p)) steps.push(secondAction(p, capital, chain));
  steps.push(weeklyStep(p), holdStep(capital, hold), claimStep(p), logStep());
  return steps;
}

/* ---- Integrity (§4) and coverage (§5), computed live from the snapshot ---- */

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 99;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = dp[j]!;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return dp[b.length]!;
}

/** Name pairs at edit distance <= 1 on the lower-cased alphanumeric name. */
export function nearDuplicatePairs(protocols: SnapshotProtocol[]): string[][] {
  const norm = protocols.map((p) => ({ slug: p.slug, n: p.name.toLowerCase().replace(/[^a-z0-9]/g, '') }));
  const pairs: string[][] = [];
  for (let i = 0; i < norm.length; i++) {
    for (let j = i + 1; j < norm.length; j++) {
      if (editDistance(norm[i]!.n, norm[j]!.n) <= 1) pairs.push([norm[i]!.slug, norm[j]!.slug]);
    }
  }
  return pairs;
}

export function integritySummary(snapshot: Snapshot, boardSlugs: string[]): IntegritySummary {
  const ps = snapshot.protocols;
  const changeNull = ps.filter((p) => p.change_7d === null).map((p) => p.slug);
  const listedNull = ps.filter((p) => p.listed_at === null);
  const extreme = ps.filter((p) => p.change_7d !== null && Math.abs(p.change_7d) > 200).map((p) => p.slug);
  const tokenMcapNull = ps.filter((p) => !isPreToken(p) && p.mcap_usd === null);
  const mcapLeZero = ps.filter((p) => p.mcap_usd !== null && p.mcap_usd <= 0).map((p) => p.slug);
  const mcapTvlGt5 = ps
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.mcap_usd / p.tvl_usd > 5)
    .map((p) => p.slug);
  const pairs = nearDuplicatePairs(ps);
  const flagged = new Set<string>();
  for (const p of ps) {
    if (
      p.change_7d === null ||
      p.listed_at === null ||
      (p.change_7d !== null && Math.abs(p.change_7d) > 200) ||
      (!isPreToken(p) && p.mcap_usd === null) ||
      (p.mcap_usd !== null && p.mcap_usd <= 0) ||
      (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.mcap_usd / p.tvl_usd > 5)
    ) {
      flagged.add(p.slug);
    }
  }
  const boardSet = new Set(boardSlugs);
  const boardFlagged = boardSlugs.filter((s) => {
    const p = ps.find((q) => q.slug === s);
    return p !== undefined && integrityFlags(p).length > 0;
  });
  void boardSet;
  return {
    change_7d_null: { count: changeNull.length, slugs: changeNull },
    listed_at_null: { count: listedNull.length },
    category_null: ps.filter((p) => p.category === null).length,
    chains_empty: ps.filter((p) => p.chains.length === 0).length,
    extreme_change: { count: extreme.length, slugs: extreme },
    token_mcap_null: { count: tokenMcapNull.length },
    mcap_le_zero: { count: mcapLeZero.length, slugs: mcapLeZero },
    mcap_tvl_gt_5: { count: mcapTvlGt5.length, slugs: mcapTvlGt5 },
    near_duplicate_pairs: {
      count: pairs.length,
      pairs,
      review: ['gain ~ rain', 'vena-finance ~ veno-finance'],
    },
    total_flag_events:
      changeNull.length + listedNull.length + extreme.length + tokenMcapNull.length + mcapLeZero.length + mcapTvlGt5.length,
    distinct_flagged_protocols: flagged.size,
    board_flagged: { count: boardFlagged.length, slugs: boardFlagged },
  };
}

/** Coverage accounting (§5): precedence token -> watchlist -> parent -> visible -> versioned -> eligible. */
export function coverageGroups(snapshot: Snapshot): CoverageGroup[] {
  const watch = new Set(snapshot.watchlist);
  const groups: Record<string, string[]> = { a: [], b: [], c: [], d: [], e: [], f: [], g: [] };
  for (const p of snapshot.protocols) {
    if (!isPreToken(p)) groups.c!.push(p.slug);
    else if (watch.has(p.slug)) groups.a!.push(p.slug);
    else if (KNOWN_PARENT[p.slug] !== undefined) groups.f!.push(p.slug);
    else if (
      (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) ||
      WRAPPED_WORD.test(p.name) ||
      EXCHANGE_PREFIXES.some((ex) => {
        const lower = p.name.toLowerCase();
        return lower === ex.toLowerCase() || lower.startsWith(`${ex.toLowerCase()} `) || lower.startsWith(`${ex.toLowerCase()}-`);
      })
    ) {
      groups.d!.push(p.slug);
    } else if (VERSIONED.test(p.name)) groups.e!.push(p.slug);
    else if (isEligible(p)) groups.b!.push(p.slug);
    else groups.g!.push(p.slug);
  }
  const defs: [string, string][] = [
    ['a', 'Watchlist (40)'],
    ['b', 'Eligible below the floor (138)'],
    ['c', 'Records a token (416)'],
    ['d', 'Wrapped / staked / bridged / CEX by the visible rule (133)'],
    ['e', 'Versioned name (11)'],
    ['f', 'Known-parent product (20)'],
    ['g', 'Unexplained (0)'],
  ];
  return defs.map(([key, label]) => ({
    key,
    label,
    count: groups[key]!.length,
    examples: groups[key]!.slice(0, 3),
  }));
}

/* ---- Board construction ---- */

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other pre-token protocol that clears the rule.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isEligible(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p);
    const o = oddsValue(p, snapshot.as_of);
    const expected = Math.round(v.implied * o.odds);
    const capital = capitalFor(p);
    const gas = gasFor(p);
    return { p, v, o, expected, capital, gas, age: o.age };
  });
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const watch = new Set(snapshot.watchlist);
  return scored.map((s, i) => {
    const top20 = i < 20;
    const steps = farmSteps(s.p, s.age, top20);
    const totalCost = s.capital + s.gas;
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      watchlist: watch.has(s.p.slug),
      age_days: s.age,
      implied_value_usd: s.v.implied,
      model: {
        intercept: VALUE_INTERCEPT,
        slope: VALUE_SLOPE,
        base_value_usd: Math.round(s.v.base),
        growth_pct: s.v.growthPct,
        growth_multiplier: round4(s.v.growthMult),
        age_days: s.age,
      },
      odds: {
        // Full precision (not rounded): the dashboard recomputes odds from
        // these exact components, so its recomputation matches the board.
        logit: s.o.logit,
        age_years: s.o.ageYr,
        age_missing: s.o.ageMiss,
        category_offset: s.o.catOffset,
        odds: s.o.odds,
      },
      expected_usd: s.expected,
      verdict: verdictFor(s.expected),
      farm: {
        capital_usd: s.capital,
        gas_usd: s.gas,
        total_cost_usd: totalCost,
        cost_ratio: Math.round(s.expected / totalCost),
        hold_days: holdDaysFor(s.age),
      },
      integrity_flags: integrityFlags(s.p),
      farm_steps: steps.map(stepText),
    };
  });
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    watchlist: row.watchlist,
    implied_value_usd: row.implied_value_usd,
    base_value_usd: row.model.base_value_usd,
    growth_pct: row.model.growth_pct,
    growth_multiplier: row.model.growth_multiplier,
    logit: row.odds.logit,
    age_years: row.odds.age_years,
    age_missing: row.odds.age_missing,
    category_offset: row.odds.category_offset,
    odds: row.odds.odds,
    expected_usd: row.expected_usd,
    verdict: row.verdict,
    capital_usd: row.farm.capital_usd,
    gas_usd: row.farm.gas_usd,
    total_cost_usd: row.farm.total_cost_usd,
    cost_ratio: row.farm.cost_ratio,
    hold_days: row.farm.hold_days,
    integrity_flags: row.integrity_flags,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const early = board.filter((r) => !r.watchlist).length;
  const verdictCounts = { FARM: 0, WATCH: 0, SKIP: 0 };
  for (const r of board) verdictCounts[r.verdict] += 1;
  const topByExpected = [...board].sort((a, b) => b.expected_usd - a.expected_usd).slice(0, 10).map((r) => r.slug);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    model: {
      value: {
        intercept: VALUE_INTERCEPT,
        slope: VALUE_SLOPE,
        growth_weight: VALUE_GROWTH_WEIGHT,
        growth_floor: GROWTH_FLOOR,
        growth_cap: GROWTH_CAP,
        resid_sd_log: VALUE_RESID_SD_LOG,
        n_train: HELD_OUT.value.n_train,
        cv_r2_log: HELD_OUT.value.cv_r2_log,
        cv_med_ape: HELD_OUT.value.cv_med_ape,
      },
      odds: {
        intercept: ODDS_INTERCEPT,
        age_coef: ODDS_AGE,
        growth_coef: ODDS_GROWTH,
        age_missing_coef: ODDS_AGE_MISSING,
        age_cap_days: ODDS_AGE_CAP_DAYS,
        unknown_age_days: ODDS_UNKNOWN_AGE_DAYS,
        category_offsets: CAT_OFFSET,
        cv_brier: HELD_OUT.odds.cv_brier,
        base_brier: HELD_OUT.odds.base_brier,
      },
      farm: { farm_threshold_usd: FARM_THRESHOLD_USD, watch_threshold_usd: WATCH_THRESHOLD_USD },
    },
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    has_token_count: snapshot.protocols.filter((p) => !isPreToken(p)).length,
    verdict_counts: verdictCounts,
    total_implied_usd: board.reduce((s, r) => s + r.implied_value_usd, 0),
    total_expected_usd: board.reduce((s, r) => s + r.expected_usd, 0),
    top_by_expected: topByExpected,
    coverage: {
      total: snapshot.protocols.length,
      groups: coverageGroups(snapshot),
      note: 'Board 178 rows = 40 watchlist + 138 early; the other 580 rows are accounted for here, not hidden.',
    },
    integrity: integritySummary(snapshot, board.map((r) => r.slug)),
    held_out: HELD_OUT,
    rows: board.map(radarRow),
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100 || board.length > 4000) return `the board has ${board.length} rows, outside 100..4000`;
  const seen = new Set<string>();
  for (const r of board) {
    if (seen.has(r.slug)) return `duplicate slug ${r.slug}`;
    seen.add(r.slug);
  }
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (typeof r.name !== 'string' || r.name.length === 0) return `${r.slug} has no name`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
