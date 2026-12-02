// The token radar's model, version radar-2: one snapshot of the protocol universe in,
// one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling)
// plus every other pre-token protocol the house's own exclusion rule lets through.
// A protocol is pre-token when its record lists no token (gecko_id and symbol both
// null, mcap null). The board never ranks a protocol that already trades, a wrapped,
// staked or bridged product, an exchange, or a versioned pool of another protocol.
//
// Implied value follows only from the snapshot's own figures, through one function
// applied identically to every protocol. No protocol name is ever special-cased in
// the scoring: the same formula scores every row.
//
//   size       = K x tvl_usd^ALPHA            (ALPHA < 1: log-scale size, so a TVL
//                                              whale cannot outrank the field on
//                                              size alone; the implied/TVL ratio
//                                              falls as TVL rises)
//   growth     = clamp(change_7d, -60, +120)  (winsorised: one +4,448% week cannot
//                                              catapult a protocol to the top)
//   growthMult = 1 + 0.5 x growth / 100
//   maturity   = 0.6 + 0.4 x min(age_days, 1095) / 1095
//                                              (age unknown -> 365 days; the
//                                              listing record starts 2021-10-20,
//                                              so no protocol can be older than
//                                              the 1,095-day cap in practice)
//   breadth    = 1 + 0.02 x min(chains - 1, 10)
//                                              (each extra chain, up to ten, adds
//                                              2%: distribution breadth)
//   category   = a multiplier per DefiLlama category (see CATEGORY_MULTIPLIERS)
//   implied    = max(1, round(size x growthMult x maturity x breadth x category))
//
// Calibration (see methodology.md): K and ALPHA are set so the largest protocol's
// implied/TVL ratio lands on the market median mcap/TVL of the 144 live-token
// protocols in this same snapshot (0.169), and the smallest protocol's ratio lands
// near the market's 75th percentile (1.00). Category multipliers sit in a narrow
// 0.70-1.20 band and are judgement calls about how plausibly a category launches
// a standalone token, cross-checked against those same live mcap/TVL medians.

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

/** The model's constants. The dashboard states them; nothing here names a protocol. */
export interface ModelConstants {
  size_scale_k: number;
  size_exponent: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_per_chain: number;
  breadth_max_extra_chains: number;
}

export const MODEL: ModelConstants = {
  size_scale_k: 40,
  size_exponent: 0.75,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  breadth_per_chain: 0.02,
  breadth_max_extra_chains: 10,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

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

// ---------------------------------------------------------------------------
// Exclusion: the house's watchlist rule, applied to every row, not just the 40.
// ---------------------------------------------------------------------------

/** Categories the house rule keeps off the watchlist: wrapped, staked or bridged
 *  products of a protocol whose token already trades, plus exchanges themselves. */
const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** Exchange names: a protocol whose name begins with one is the exchange's own product. */
const EXCHANGE_PREFIXES = ['binance', 'coinbase', 'bybit', 'kraken', 'bitget', 'okx', 'bitfinex', 'gemini'];

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whole-word wrapped / staked / staking anywhere in the name. */
const WRAPPED_WORD = /\bwrapped\b|\bstaked\b|\bstaking\b/i;

/**
 * Protocols the snapshot's ten fields cannot convict, but public knowledge can:
 * each is a sub-product or vault of a parent protocol (the `parentProtocol` field
 * the snapshot omits), so the house rule keeps it off the watchlist even though
 * its category and name pass the visible tests. The value formula never reads
 * this table; it only keeps these rows off the board. Every entry names its
 * parent, so the exclusion is auditable instead of silent.
 */
export const KNOWN_PARENT: Record<string, string> = {
  'sentora-curator': 'Sentora (curator vault of the Sentora platform)',
  'polymarket-international': 'Polymarket (international arm of the Polymarket market)',
  'cian-yield-layer': 'CIAN (yield layer of the CIAN protocol)',
  'defi-saver-asset-management': 'DeFi Saver (asset-management arm of DeFi Saver)',
  'mellow-core': 'Mellow (core vaults of the Mellow restaking protocol)',
  'bitfi-basis': 'BitFi (basis vault of the BitFi protocol)',
  'figure-markets-prime': 'Figure Markets (prime brokerage arm of Figure Markets)',
  'theo-network-thusd': 'Theo Network (thUSD stablecoin of Theo Network)',
  'figure-markets-exchange': 'Figure Markets (exchange arm of Figure Markets)',
  'extended-perps': 'Extended (perpetuals venue of the Extended protocol)',
  'avant-avusd': 'Avant (avUSD stablecoin of the Avant protocol)',
  'stellar-defi-hub': 'Stellar (DeFi hub product of the Stellar network)',
  'loopscale-lending': 'Loopscale (lending market of the Loopscale protocol)',
  'ipor-fusion': 'IPOR (Fusion vaults of the IPOR protocol)',
  'circle-gateway': 'Circle (Gateway product of the Circle issuer)',
  'arcus-perps': 'Arcus (perpetuals venue of the Arcus protocol)',
  'usdcx': 'Circle (USDCx wrapped USDC product of the Circle issuer)',
  'solv-strategies': 'Solv (strategy vaults of the Solv protocol)',
  'azverse-perps': 'AZverse (perpetuals venue of the AZverse protocol)',
  'nado-spot': 'Nado (spot market of the Nado protocol)',
};

/** Whether a protocol records no token at all. Say "records no token", never "has none". */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** The visible half of the house rule: category, name words, exchange prefix, version marker. */
export function failsVisibleRule(p: SnapshotProtocol): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  const first = p.name.toLowerCase().split(/\s+/)[0] ?? '';
  if (EXCHANGE_PREFIXES.includes(first)) return true;
  if (VERSIONED.test(p.name)) return true;
  return false;
}

/** Whether a protocol is one the board may rank: pre-token and clear of every
 *  exclusion the house rule states, visible or parent-based. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !failsVisibleRule(p) && !(p.slug in KNOWN_PARENT);
}

// ---------------------------------------------------------------------------
// Scoring: one function, same for every protocol.
// ---------------------------------------------------------------------------

/**
 * How plausibly a category launches a standalone token, and how much of the
 * protocol's value that token could capture. DEX, lending and derivatives venues
 * are the canonical token launches (governance plus a fee switch); stablecoin
 * issuers, RWA wrappers and chains are the cautious end (the token often already
 * exists, issuance is regulated, or the value sits in the network itself).
 * Band 0.70-1.20, so category can tilt a ranking but never override TVL.
 * Categories absent here score 1.00.
 */
export const CATEGORY_MULTIPLIERS: Record<string, number> = {
  'Dexs': 1.2,
  'Derivatives': 1.2,
  'Lending': 1.15,
  'Prediction Market': 1.15,
  'Basis Trading': 1.15,
  'Risk Curators': 1.1,
  'Onchain Capital Allocator': 1.1,
  'Yield Aggregator': 1.1,
  'Yield': 1.05,
  'Leveraged Farming': 1.05,
  'Liquidity Manager': 1.05,
  'Interest Rate Derivatives': 1.05,
  'Restaking': 1.0,
  'Farm': 1.0,
  'Indexes': 1.0,
  'Uncollateralized Lending': 1.0,
  'Governance Incentives': 1.0,
  'Collateral Markets': 1.0,
  'Staking Pool': 1.0,
  'Anchor BTC': 0.95,
  'Decentralized BTC': 0.95,
  'CeDeFi': 0.9,
  'Crypto Card Issuer': 0.9,
  'Payments': 0.9,
  'Insurance': 0.9,
  'CDP': 0.85,
  'RWA': 0.85,
  'Dual-Token Stablecoin': 0.85,
  'Stablecoin Wrapper': 0.8,
  'Chain': 0.7,
};

export function categoryMultiplier(category: string | null): number {
  if (category === null) return 1.0;
  return CATEGORY_MULTIPLIERS[category] ?? 1.0;
}

/** Every multiplier and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
): {
  implied: number;
  sizeComponent: number;
  growthPct: number;
  growthMultiplier: number;
  maturityMultiplier: number;
  breadthMultiplier: number;
  categoryMultiplier: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMultiplier = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMultiplier =
    model.maturity_floor +
    (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const extraChains = Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max_extra_chains);
  const breadthMultiplier = 1 + model.breadth_per_chain * extraChains;
  const catMultiplier = categoryMultiplier(protocol.category);
  const sizeComponent = model.size_scale_k * Math.pow(protocol.tvl_usd, model.size_exponent);
  const implied = Math.max(
    1,
    Math.round(sizeComponent * growthMultiplier * maturityMultiplier * breadthMultiplier * catMultiplier),
  );
  return { implied, sizeComponent, growthPct, growthMultiplier, maturityMultiplier, breadthMultiplier, categoryMultiplier: catMultiplier, age };
}

// ---------------------------------------------------------------------------
// Board rows.
// ---------------------------------------------------------------------------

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
  age_days: number | null;
  implied_value_usd: number;
  model: {
    size_component: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    category_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol. No TVL cut, no cap:
  // the strict rule leaves 138 of them in this snapshot, and all of them belong
  // on the board. A chosen protocol stays chosen.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model);
    return { p, v };
  });
  scored.sort(
    (a, b) =>
      b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0),
  );
  return scored.map((s, i) => ({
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
    age_days: s.v.age,
    implied_value_usd: s.v.implied,
    model: {
      size_component: Math.round(s.v.sizeComponent),
      growth_pct: round4(s.v.growthPct),
      growth_multiplier: round4(s.v.growthMultiplier),
      maturity_multiplier: round4(s.v.maturityMultiplier),
      breadth_multiplier: round4(s.v.breadthMultiplier),
      category_multiplier: round4(s.v.categoryMultiplier),
      age_days: s.v.age,
    },
    farm_steps: farmSteps(s.p, s.v.age),
  }));
}

// ---------------------------------------------------------------------------
// Farm plans: one plan per protocol, built from its own category, chains, TVL
// and age. Every step carries what it costs and how long it takes.
// ---------------------------------------------------------------------------

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** "a" or "an" before a protocol name, by its first sound. */
function articleFor(name: string): string {
  return /^[aeiou]/i.test(name.trim()) ? 'an' : 'a';
}

/** A protocol name's possessive: names ending in s take only an apostrophe. */
function possessive(name: string): string {
  return name.endsWith('s') ? `${name}'` : `${name}'s`;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 100_000_000) return 100;
  if (p.tvl_usd >= 10_000_000) return 50;
  return 25;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * The category's core action and its weekly follow-up, in the words a farmer can
 * follow. `extra` is a second, category-specific action where the category has
 * one (a borrow, a hedge, an eligibility check). Steps that cannot be farmed in
 * the usual sense say so and give the honest alternative instead of inventing one.
 */
interface CategoryPlan {
  core: string;
  weekly: string;
  extra?: string;
  lead?: string;
  /** Chains and payment networks run no points program; say so instead of inventing one. */
  points?: string;
}

function planFor(p: SnapshotProtocol, capital: number, chain: string): CategoryPlan {
  const name = p.name;
  const c = (p.category ?? '').toLowerCase();
  const generic: CategoryPlan = {
    core: `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`,
    weekly: `Make one qualifying action each week on ${name}, such as a deposit, a swap or a vote.`,
  };
  if (c.includes('lend') && !c.includes('uncollateralized')) {
    return {
      core: `Supply $${capital} of USDC to ${name} on ${chain} and leave it earning.`,
      extra: `Borrow a small amount, no more than a quarter of the supplied value, against the deposit on ${name}, and repay it before the position ages out.`,
      weekly: `Top up or adjust the supply on ${name} once a week and keep the borrow well below the liquidation line.`,
    };
  }
  if (c.includes('uncollateralized')) {
    return {
      lead: `Check whether ${name} on ${chain} accepts your wallet, since uncollateralised lending is usually limited to approved borrowers, and do not pay anyone who offers access.`,
      core: `If eligible, supply $${capital} to ${possessive(name)} credit pool on ${chain} and hold the position.`,
      weekly: `Review the borrower's repayment status on ${name} once a week and record it in the farm log.`,
    };
  }
  if (c.includes('dexs')) {
    return {
      core: `Provide $${capital} of liquidity to ${possessive(name)} largest pool on ${chain}, splitting it evenly across the pair, and keep the position open.`,
      weekly: `Swap a small amount through ${name} on ${chain} once a week so the wallet shows repeated trading activity as well as liquidity.`,
    };
  }
  if (c.includes('derivative') && !c.includes('interest rate')) {
    return {
      core: `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small position, no more than a tenth of the margin.`,
      extra: `Set a stop on the ${name} position and close it after a few days, then reopen a fresh small position the next week.`,
      weekly: `Place one small trade a week on ${name} and keep total exposure under a tenth of the deposited margin.`,
    };
  }
  if (c.includes('interest rate')) {
    return {
      core: `Buy $${capital} of fixed-rate exposure through ${name} on ${chain} and hold it to its maturity date.`,
      weekly: `Check the fixed rate and the time left on ${name} once a week and record the remaining days.`,
    };
  }
  if (c.includes('curator') || c.includes('allocator')) {
    return {
      core: `Deposit $${capital} into ${articleFor(name)} ${name} curated vault on ${chain} and hold the vault shares.`,
      weekly: `Check the vault's allocation and yield on ${name} once a week and add a small top-up if a new vault opens.`,
    };
  }
  if (c.includes('yield aggregator')) {
    return {
      core: `Deposit $${capital} into ${articleFor(name)} ${name} vault on ${chain} and let it auto-compound.`,
      weekly: `Harvest or restake the vault rewards on ${name} once a week so the wallet shows compounding activity.`,
    };
  }
  if (c.includes('yield')) {
    return {
      core: `Deposit $${capital} into ${possessive(name)} main yield strategy on ${chain} and hold the receipt token.`,
      weekly: `Claim or restake the yield from ${name} once a week instead of letting it sit unclaimed.`,
    };
  }
  if (c.includes('basis')) {
    return {
      core: `Deposit $${capital} into ${possessive(name)} basis vault on ${chain} and hold the position through at least one full funding cycle.`,
      extra: `Leave the basis position untouched while funding rates reset, then review the vault's return before adding more.`,
      weekly: `Review ${possessive(name)} funding rate and vault return once a week and record the change in the farm log.`,
    };
  }
  if (c.includes('cdp')) {
    return {
      core: `Lock $${capital} of collateral in ${name} on ${chain} and mint stablecoins worth no more than a third of the collateral.`,
      extra: `Keep the collateral ratio on ${name} well above the liquidation line and top it up if the collateral price falls.`,
      weekly: `Check the health of the ${name} position once a week and repay or add collateral before it gets close to liquidation.`,
    };
  }
  if (c.includes('rwa')) {
    return {
      lead: `Check whether ${possessive(name)} asset on ${chain} is open to your wallet, since real-world-asset mints often need an allowlist or identity check, and do not pay anyone who offers to add you.`,
      core: `Mint or buy $${capital} of ${possessive(name)} yield-bearing asset on ${chain} and hold it.`,
      weekly: `Hold the ${possessive(name)} asset through a full distribution cycle and record each payout date in the farm log.`,
    };
  }
  if (c.includes('liquidity manager')) {
    return {
      core: `Deposit $${capital} into ${articleFor(name)} ${name} managed liquidity vault on ${chain} and hold the vault shares.`,
      weekly: `Check the vault's range and fees on ${name} once a week and leave rebalancing to the manager.`,
    };
  }
  if (c.includes('leveraged farm')) {
    return {
      core: `Open a leveraged farm on ${name} on ${chain} with $${capital} of capital and leverage no higher than 2x.`,
      extra: `Watch the position's health on ${name} daily for the first week and close it at once if the borrow cost passes the farm yield.`,
      weekly: `Harvest the farm rewards on ${name} once a week and repay part of the borrow with the harvest.`,
    };
  }
  if (c.includes('restak')) {
    return {
      core: `Restake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token.`,
      weekly: `Check the restaking rewards and any operator change on ${name} once a week.`,
    };
  }
  if (c.includes('staking pool')) {
    return {
      core: `Stake $${capital} through ${possessive(name)} pool on ${chain} and keep the staking receipt.`,
      weekly: `Claim or restake the staking rewards from ${name} once a week.`,
    };
  }
  if (c.includes('farm')) {
    return {
      core: `Deposit $${capital} into ${possessive(name)} farm on ${chain} and stake the LP receipt to earn rewards.`,
      weekly: `Harvest the farm rewards on ${name} once a week and restake them instead of selling.`,
    };
  }
  if (c.includes('index')) {
    return {
      core: `Buy $${capital} of ${possessive(name)} index token on ${chain} and hold it.`,
      weekly: `Check the index composition on ${name} once a week and hold through at least one rebalance.`,
    };
  }
  if (c.includes('governance')) {
    return {
      core: `Deposit $${capital} into ${name} on ${chain} and delegate or lock it for governance, if the protocol offers it.`,
      weekly: `Vote on one live ${name} proposal a week, or delegate the vote, and record each vote.`,
    };
  }
  if (c.includes('cedefi')) {
    return {
      core: `Deposit $${capital} into ${possessive(name)} vault on ${chain}, noting the funds sit with a centralised custodian, and hold the vault receipt.`,
      weekly: `Check ${possessive(name)} published proof of reserves or custodian statement once a week before adding more.`,
    };
  }
  if (c.includes('anchor btc') || c.includes('decentralized btc')) {
    return {
      core: `Mint or buy $${capital} of ${possessive(name)} BTC-pegged asset on ${chain} and hold it.`,
      weekly: `Use the ${possessive(name)} asset once a week, for example as collateral or in a pool, so the wallet shows real use of the pegged asset.`,
    };
  }
  if (c.includes('dual-token')) {
    return {
      core: `Mint $${capital} of ${possessive(name)} yield-bearing stablecoin on ${chain} and hold it.`,
      weekly: `Check the peg and the yield rate of the ${possessive(name)} stablecoin once a week and record both.`,
    };
  }
  if (c.includes('stablecoin wrapper')) {
    return {
      core: `Wrap or mint $${capital} of the stable asset through ${name} on ${chain} and hold it.`,
      extra: `Use the wrapped asset from ${name} in a lending pool or a swap on ${chain} so the wallet shows the asset in use, not only held.`,
      weekly: `Check the wrapper's peg and redemption path on ${name} once a week.`,
    };
  }
  if (c.includes('collateral market')) {
    return {
      core: `Supply $${capital} of collateral to ${name} on ${chain} and, if you borrow, keep the borrow under a third of the supplied value.`,
      weekly: `Check the collateral ratio on ${name} once a week and top it up before it gets close to liquidation.`,
    };
  }
  if (c === 'chain') {
    return {
      core: `Move $${capital} of USDC onto ${chain} through ${possessive(name)} own bridge or a bridge it lists, and hold the funds on the network.`,
      extra: `Use one app built on ${chain} with the bridged funds, for example a swap or a lending market, and keep the position open.`,
      weekly: `Make one on-chain action a week on ${chain}, such as a swap or a deposit, so the wallet has steady activity on the network.`,
      points: `Check whether ${name} runs a points or rewards program at all, since a chain itself usually has none, and claim only from a link the protocol itself publishes.`,
    };
  }
  if (c.includes('payment')) {
    const points = `Check whether ${name} runs a points or rewards program at all, since a payment network usually has none, and claim only from a link the protocol itself publishes.`;
    if (chain === 'Bitcoin') {
      return {
        core: `Open a payment channel on ${name} with $${capital} of BTC and route at least one real payment through it.`,
        extra: `Keep the channel funded and rebalance it when one side runs dry, so it can keep routing payments.`,
        weekly: `Send or route one payment a week through ${name} and record the routing fees earned.`,
        points,
      };
    }
    return {
      core: `Fund a ${name} payment balance with $${capital} on ${chain} and make one real payment through it.`,
      weekly: `Pay one small bill or transfer through ${name} each week and keep the receipts in the farm log.`,
      points,
    };
  }
  if (c.includes('insurance')) {
    return {
      core: `Buy $${capital} of cover from ${name} on ${chain} for a position you actually hold, and keep the policy active.`,
      weekly: `Check the policy's expiry and the covered amount on ${name} once a week and renew before it lapses.`,
    };
  }
  if (c.includes('prediction')) {
    return {
      core: `Fund ${name} with $${capital} on ${chain} and take a position in one market you follow.`,
      extra: `Let the ${possessive(name)} market resolve, claim any winnings from the protocol's own page, and record the outcome.`,
      weekly: `Take one new position a week on ${name} and keep the stake small enough to lose.`,
    };
  }
  if (c.includes('card')) {
    return {
      core: `Order and activate the ${name} card, load $${capital} onto it, and pay for one real purchase.`,
      weekly: `Spend through the ${name} card once a week and keep the balance topped up from the farm wallet.`,
    };
  }
  return generic;
}

/**
 * A protocol's farm plan: six steps, seven where the category has a second
 * action or an eligibility check. The plan is derived from the protocol's own
 * record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const plan = planFor(p, capital, chain);
  const gas = capital >= 100 ? 8 : 4;
  const steps: FarmStep[] = [
    {
      text: `Use a fresh wallet on ${chain} that holds only the funds you plan to farm with ${p.name}, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
  ];
  if (plan.lead !== undefined) {
    steps.push({ text: plan.lead, cost: 'nothing to check', time: '10 minutes' });
  }
  steps.push({
    text: plan.core,
    cost: `$${capital} of capital and about $${gas} of gas`,
    time: '15 minutes to set up',
  });
  if (plan.extra !== undefined) {
    steps.push({ text: plan.extra, cost: 'about $2 of gas', time: '10 minutes' });
  }
  steps.push({ text: plan.weekly, cost: 'about $2 of gas a week', time: '10 minutes a week' });
  steps.push({
    text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
    cost: `the $${capital} stays in the position`,
    time: `${hold} days`,
  });
  steps.push({
    text:
      plan.points ??
      `Before you withdraw, open ${possessive(p.name)} own points or rewards page and claim only from the link it publishes.`,
    cost: 'no fee to check, and never pay to claim',
    time: '10 minutes',
  });
  steps.push({
    text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
    cost: 'nothing but the log',
    time: '5 minutes',
  });
  return steps.map(stepText);
}

// ---------------------------------------------------------------------------
// Parsing and validation.
// ---------------------------------------------------------------------------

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
    if (r.implied_value_usd > 100_000_000_000_000) return `${r.slug} has implied value over $100T`;
  }
  return null;
}
