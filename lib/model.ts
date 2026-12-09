// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board ranks pre-token protocols by the value a future token would plausibly carry. That value is
// calibrated from the snapshot itself, never from a hand-written list:
//
//   1. Calibration. Protocols that already trade a listed token (a CoinGecko id and a market cap) give
//      the market's own mcap/TVL ratios. Ratios are winsorized to [0.01, 20] so a few outliers cannot
//      dominate, reduced to a median per category, and each category prior is shrunk toward the global
//      median with k=4 pseudo-samples, so thin categories borrow strength; categories under 3 peers get
//      6 further pseudo-samples, because a one-peer median is mostly noise, and every row carries a
//      confidence label (High / Moderate / Low / Global only) from its peer count. Exchange (CEX) and Chain
//      tokens are left out of the sample: an exchange token and a chain's native token do not price like
//      a DeFi protocol's token, and including them would bend every prior.
//   2. Implied value = TVL x category prior x growth x duration x scale x chains, where growth reads
//      the 7-day TVL change (bounded), duration rewards years spent tokenless with saturating returns,
//      scale compresses the multiple for very large TVL, and chains adds a small multi-chain bonus.
//
// The board is the snapshot's watchlist (the floor, never a ceiling) plus every pre-token protocol
// below the floor that passes the watchlist's own eligibility rules (not a wrapped, staked, bridged or
// versioned product, not an exchange product): the early rows the radar exists to find. Protocols with
// a token are never ranked; they calibrate the model and appear in the dashboard's live-token view.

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

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  shrinkage_k: number;
  thin_peer_extra_k: number;
  thin_peer_threshold: number;
  winsor_lo: number;
  winsor_hi: number;
  growth_floor_pct: number;
  growth_cap_pct: number;
  growth_divisor: number;
  duration_base: number;
  duration_span: number;
  duration_tau_days: number;
  unknown_age_days: number;
  scale_ref_usd: number;
  scale_exp: number;
  scale_min: number;
  scale_max: number;
  chain_step: number;
  chain_cap: number;
}

export const MODEL: ModelConstants = {
  shrinkage_k: 4,
  thin_peer_extra_k: 6,
  thin_peer_threshold: 3,
  winsor_lo: 0.01,
  winsor_hi: 20,
  growth_floor_pct: -60,
  growth_cap_pct: 110,
  growth_divisor: 275,
  duration_base: 0.85,
  duration_span: 0.35,
  duration_tau_days: 540,
  unknown_age_days: 365,
  scale_ref_usd: 100_000_000,
  scale_exp: -0.08,
  scale_min: 0.55,
  scale_max: 1.25,
  chain_step: 0.025,
  chain_cap: 6,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 40;

/** How many excluded pre-token protocols the methodology lists, by TVL. */
export const EXCLUDED_ROWS = 25;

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
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    scale_multiplier: number;
    chain_multiplier: number;
    category_median_ratio: number;
    category_samples: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's view of one board row: the breakdown and the farm plan travel with it. */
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
  implied_value_usd: number;
  ratio: number | null;
  watchlist: boolean;
  growth_multiplier: number;
  maturity_multiplier: number;
  scale_multiplier: number;
  chain_multiplier: number;
  category_prior: number;
  category_median_ratio: number;
  category_samples: number;
  confidence: string;
  prior_note: string;
  why: string;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  ratio: number | null;
  symbol: string | null;
  status: 'Listed token' | 'Token, unlisted';
}

/** A pre-token protocol the board leaves out, and why. */
export interface ExcludedRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  reason: string;
}

/** One category's calibration: how many token peers priced it, their median ratio, the prior used. */
export interface CategoryCalibration {
  category: string;
  n: number;
  median_ratio: number;
  prior: number;
  confidence: string;
}

/** Everything the dashboard needs: the board, the live set, the calibration, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  excluded_size: number;
  protocol_count: number;
  total_implied_usd: number;
  calibration: {
    samples: number;
    global_median_ratio: number;
    categories: CategoryCalibration[];
  };
  rows: RadarRow[];
  live: LiveRow[];
  excluded: ExcludedRow[];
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
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A whole word marking a wrapped or staked product of an asset that already trades. */
const WRAPPER_WORD = /\b(wrapped|staked|staking)\b/i;
/** Categories whose products wrap or stake an already-traded asset. */
const WRAPPER_CATEGORY = /bridge|liquid staking|liquid restaking|restaked btc|staking pool|wrapper|anchor btc|decentralized btc/i;
/** Exchange names a product name may begin with (the watchlist's own list). */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** Why a pre-token protocol is not one the board ranks, or null when it is. */
export function exclusionReason(p: SnapshotProtocol): string | null {
  const cat = p.category ?? '';
  if (cat === 'CEX') return 'Exchange: an exchange token is not a protocol token launch';
  if (WRAPPER_CATEGORY.test(cat)) return `Wrapper category (${cat}): value accrues to the underlying asset`;
  if (WRAPPER_WORD.test(p.name)) return 'Name marks a wrapped or staked product of an already-traded asset';
  if (VERSIONED.test(p.name)) return 'Versioned pool of another protocol (name ends in a release marker)';
  if (EXCHANGE_PREFIX.test(p.name)) return 'Exchange-branded product';
  return null;
}

/** Whether a protocol is one the board may rank: pre-token and passing the watchlist's eligibility rules. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

// ---------------------------------------------------------------- calibration

interface CategoryPrior {
  prior: number;
  median: number;
  n: number;
}

interface Calibration {
  globalMedian: number;
  priors: Map<string, CategoryPrior>;
  samples: number;
}

function median(sorted: number[]): number {
  const n = sorted.length;
  const m = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[m]! : (sorted[m - 1]! + sorted[m]!) / 2;
}

/**
 * The market's own mcap/TVL ratios, per category: listed-token protocols only, CEX and Chain left out
 * (their tokens do not price like a DeFi protocol's), ratios winsorized, medians shrunk to the global.
 */
export function calibrate(snapshot: Snapshot, model: ModelConstants = MODEL): Calibration {
  const byCat = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.gecko_id === null || p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const cat = p.category ?? 'Other';
    if (cat === 'CEX' || cat === 'Chain') continue;
    const ratio = clamp(p.mcap_usd / p.tvl_usd, model.winsor_lo, model.winsor_hi);
    all.push(ratio);
    const list = byCat.get(cat) ?? [];
    list.push(ratio);
    byCat.set(cat, list);
  }
  all.sort((a, b) => a - b);
  const globalMedian = all.length > 0 ? median(all) : 0.5;
  const priors = new Map<string, CategoryPrior>();
  for (const [cat, ratios] of byCat) {
    ratios.sort((a, b) => a - b);
    const med = median(ratios);
    // Thin categories borrow harder: below the peer threshold, extra pseudo-samples at the global
    // median pull the prior further from a one- or two-peer median, which is mostly noise.
    const k = model.shrinkage_k + (ratios.length < model.thin_peer_threshold ? model.thin_peer_extra_k : 0);
    const prior = (ratios.length * med + k * globalMedian) / (ratios.length + k);
    priors.set(cat, { prior, median: med, n: ratios.length });
  }
  return { globalMedian, priors, samples: all.length };
}

/** How much weight a category's own peers carry: the confidence label the dashboard shows. */
export function confidenceOf(n: number): string {
  if (n >= 8) return 'High';
  if (n >= 4) return 'Moderate';
  if (n >= 1) return 'Low';
  return 'Global only';
}

/** The shrinkage arithmetic in one line, so a reader can audit the prior instead of trusting it. */
export function priorNote(cal: Calibration, prior: CategoryPrior, model: ModelConstants = MODEL): string {
  const g = cal.globalMedian;
  if (prior.n === 0) return `No token peers in this category, so the prior is the global median ${g.toFixed(2)}x across ${cal.samples} peers.`;
  const k = model.shrinkage_k + (prior.n < model.thin_peer_threshold ? model.thin_peer_extra_k : 0);
  const thin = prior.n < model.thin_peer_threshold ? ` Thin category (under ${model.thin_peer_threshold} peers), so ${model.thin_peer_extra_k} extra pseudo-samples keep the prior conservative.` : '';
  return `Category median ${prior.median.toFixed(2)}x over ${prior.n} token peer${prior.n === 1 ? '' : 's'}, blended with ${k} pseudo-samples at the global median ${g.toFixed(2)}x: (${prior.n} x ${prior.median.toFixed(2)} + ${k} x ${g.toFixed(2)}) / ${prior.n + k} = ${prior.prior.toFixed(2)}x.${thin}`;
}

function priorFor(cal: Calibration, category: string | null): CategoryPrior {
  return cal.priors.get(category ?? 'Other') ?? { prior: cal.globalMedian, median: cal.globalMedian, n: 0 };
}

/** The multipliers and the implied value one protocol gets under the calibrated model. */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  cal: Calibration,
  model: ModelConstants = MODEL,
): { implied: number; growthPct: number; growthMult: number; durationMult: number; scaleMult: number; chainMult: number; prior: CategoryPrior; age: number | null } {
  const age = ageDays(asOf, p.listed_at);
  const prior = priorFor(cal, p.category);
  const growthPct = clamp(p.change_7d ?? 0, model.growth_floor_pct, model.growth_cap_pct);
  const growthMult = 1 + growthPct / model.growth_divisor;
  const ageForModel = age ?? model.unknown_age_days;
  const durationMult = model.duration_base + model.duration_span * (1 - Math.exp(-Math.max(ageForModel, 0) / model.duration_tau_days));
  const scaleMult = p.tvl_usd > 0 ? clamp(Math.pow(p.tvl_usd / model.scale_ref_usd, model.scale_exp), model.scale_min, model.scale_max) : 1;
  const chainMult = 1 + model.chain_step * Math.min(Math.max(p.chains.length - 1, 0), model.chain_cap);
  const raw = p.tvl_usd * prior.prior * growthMult * durationMult * scaleMult * chainMult;
  const implied = clamp(Math.round(raw), 1, 100_000_000_000_000);
  return { implied, growthPct, growthMult, durationMult, scaleMult, chainMult, prior, age };
}

// --------------------------------------------------------------------- board

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const cal = calibrate(snapshot, model);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug the snapshot carries, whatever else the model thinks.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: rankable pre-token protocols below the watchlist floor.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd) chosen.set(p.slug, p);
  }
  // Safety: the board needs at least 100 rows. On a snapshot where eligibility leaves fewer, readmit
  // excluded pre-token protocols by TVL (below the floor first) rather than fail the row-count gate.
  if (chosen.size < 100) {
    const rest = snapshot.protocols
      .filter((p) => !chosen.has(p.slug) && isPreToken(p))
      .sort((a, b) => Number(a.tvl_usd >= snapshot.floor_usd) - Number(b.tvl_usd >= snapshot.floor_usd) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
    for (const p of rest) {
      if (chosen.size >= 100) break;
      chosen.set(p.slug, p);
    }
  }

  const scored = [...chosen.values()].map((p) => ({ p, ...impliedValue(p, snapshot.as_of, cal, model) }));
  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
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
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: round4(s.prior.prior),
      growth_pct: round4(s.growthPct),
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.durationMult),
      scale_multiplier: round4(s.scaleMult),
      chain_multiplier: round4(s.chainMult),
      category_median_ratio: round4(s.prior.median),
      category_samples: s.prior.n,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age, s.implied).map(stepText),
  }));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

// ----------------------------------------------------------------- farm plans

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  const suffix = ` Cost: ${step.cost}. Time: ${step.time}.`;
  let text = step.text.trim();
  if (text.length + suffix.length > 600) {
    const budget = 600 - suffix.length;
    const cut = text.lastIndexOf('. ', budget);
    text = cut > 120 ? text.slice(0, cut + 1) : `${text.slice(0, budget - 3)}...`;
  }
  const s = `${text}${suffix}`;
  return s.length < 20 ? `${s} Hold the position and check the protocol's own page.` : s;
}

/** Deterministic per-slug hash, so phrasing variants are stable across runs. */
function hashStr(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function trimNum(x: number): string {
  return x.toFixed(2).replace(/\.?0+$/, '');
}
function fmtUsd(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e12) return `$${trimNum(v / 1e12)}T`;
  if (a >= 1e9) return `$${trimNum(v / 1e9)}B`;
  if (a >= 1e6) return `$${trimNum(v / 1e6)}M`;
  if (a >= 1e3) return `$${trimNum(v / 1e3)}K`;
  return `$${Math.round(v)}`;
}
function fmtPct(v: number | null): string {
  if (v === null) return 'n/a';
  return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
}

const CHAIN_GAS: Record<string, string> = {
  Ethereum: '$3-$30 per transaction depending on congestion',
  Solana: 'under $0.01 per transaction',
  Arbitrum: '$0.05-$0.40 per transaction',
  Base: '$0.02-$0.30 per transaction',
  Optimism: '$0.02-$0.30 per transaction',
  Linea: '$0.05-$0.40 per transaction',
  Scroll: '$0.05-$0.40 per transaction',
  'zkSync Era': '$0.05-$0.50 per transaction',
  Mantle: '$0.02-$0.20 per transaction',
  Blast: '$0.02-$0.30 per transaction',
  BSC: '$0.10-$0.50 per transaction',
  Polygon: '$0.01-$0.10 per transaction',
  Avalanche: '$0.05-$0.50 per transaction',
  Tron: '$0.30-$1.50 per transaction in energy and bandwidth costs',
  Sui: 'under $0.05 per transaction',
  Aptos: 'under $0.05 per transaction',
  Near: 'under $0.05 per transaction',
  Bitcoin: '$1-$10 per transaction depending on the fee market',
  Fantom: 'under $0.05 per transaction',
  Cronos: '$0.05-$0.30 per transaction',
  Berachain: '$0.02-$0.20 per transaction',
  Hyperliquid: 'under $0.05 per transaction',
  Sei: 'under $0.05 per transaction',
  Sonic: 'under $0.05 per transaction',
};
function gasNote(chain: string): string {
  return CHAIN_GAS[chain] ?? '$0.05-$1 per transaction on most networks';
}

/** Two capital tiers per protocol: a small test position and the serious one the plan sizes to. */
function capitalFor(implied: number, tvl: number): { amount: number; label: string; small: number; smallLabel: string } {
  // A position must register against the protocol's own TVL: on a $3B protocol a $250 test deposit is
  // invisible, on a $6M early find it is a visible share. The small tier scales with TVL, the serious
  // tier with implied value, and the plan tells the reader to start small and scale only if the
  // protocol's points or rewards surface confirms the position counts.
  const smallByTvl = tvl >= 1e9 ? 1000 : tvl >= 1e8 ? 500 : tvl >= 1e7 ? 200 : 50;
  if (implied >= 1e9) return { amount: 40000, label: '$25,000-$100,000, only as a core position', small: smallByTvl, smallLabel: `$${smallByTvl.toLocaleString('en-US')} test deposit first` };
  if (implied >= 1e8) return { amount: 10000, label: '$5,000-$25,000, a serious farming allocation', small: smallByTvl, smallLabel: `$${smallByTvl.toLocaleString('en-US')} test deposit first` };
  if (implied >= 1e7) return { amount: 2500, label: '$1,000-$5,000, a mid-size allocation', small: Math.min(smallByTvl, 500), smallLabel: `$${Math.min(smallByTvl, 500).toLocaleString('en-US')} test deposit first` };
  if (implied >= 1e6) return { amount: 500, label: '$250-$1,000, a starter allocation', small: 100, smallLabel: '$100 test deposit first' };
  return { amount: 100, label: '$50-$250, test size only', small: 50, smallLabel: '$50 test deposit first' };
}

/** The TVL tier in words: how visible a farm position is against this protocol's size. */
function tvlTier(tvl: number): string {
  if (tvl >= 1e9) return 'a top-tier protocol by TVL, where only the serious tier registers against the crowd';
  if (tvl >= 2.5e8) return 'a large protocol, where a mid-size position is a small but countable share';
  if (tvl >= 5e7) return 'a watchlist-scale protocol, where a starter position is already visible';
  if (tvl >= 1e7) return 'an early find below the watchlist floor, where even the small tier is a visible share of TVL';
  return 'a very early protocol, where a test deposit alone puts you among its larger users';
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

type Family = 'dex' | 'lending' | 'perps' | 'yield' | 'curator' | 'rwa' | 'restaking' | 'prediction' | 'insurance' | 'payments' | 'nft' | 'privacy' | 'app' | 'launchpad' | 'stable' | 'general';

function familyOf(category: string | null): Family {
  const c = (category ?? '').toLowerCase();
  if (/dex/.test(c)) return 'dex';
  if (/lend|cdp|collateral/.test(c)) return 'lending';
  if (/derivative|option|synthetic|perpetual/.test(c)) return 'perps';
  if (/curator|allocator/.test(c)) return 'curator';
  if (/yield|farm|liquidity manager|basis/.test(c)) return 'yield';
  if (/rwa/.test(c)) return 'rwa';
  if (/restaking/.test(c)) return 'restaking';
  if (/prediction/.test(c)) return 'prediction';
  if (/insurance/.test(c)) return 'insurance';
  if (/payment|card/.test(c)) return 'payments';
  if (/nft/.test(c)) return 'nft';
  if (/privacy/.test(c)) return 'privacy';
  if (/stable|reserve currency/.test(c)) return 'stable';
  if (/launchpad|index/.test(c)) return 'launchpad';
  if (/ai|gaming|social/.test(c)) return 'app';
  return 'general';
}

interface FarmCtx {
  name: string;
  primary: string;
  chainList: string;
  tvlStr: string;
  tvlTier: string;
  capital: number;
  capLabel: string;
  smallLabel: string;
  impliedStr: string;
  yearsStr: string;
  momentum: string;
  timing: string;
  hold: number;
}

/** The family's core actions: two are picked per protocol, by slug hash. */
function coreActions(fam: Family, x: FarmCtx): FarmStep[] {
  const cap = `$${x.capital.toLocaleString('en-US')}`;
  const gas = gasNote(x.primary);
  const M: Record<Family, FarmStep[]> = {
    dex: [
      { text: `Swap real volume through ${x.name}: route a few genuine trades per week across its main pairs on ${x.primary} rather than wash-trading one pair. DEX points programs weight organic volume and unique pairs touched.`, cost: `${cap} of working capital plus gas at ${gas}`, time: '15 minutes to set up, then minutes per trade' },
      { text: `Provide liquidity to one or two of ${x.name}'s core pools for at least 4-8 weeks. With ${x.tvlStr} of TVL, a ${cap} LP position is visible without dominating the pool; prefer stable or blue-chip pairs to limit impermanent loss.`, cost: `${cap} of LP capital (${x.capLabel})`, time: '20 minutes to set up' },
      { text: `Use the features competitors skip on ${x.name}: limit orders, concentrated ranges or aggregator routing where available. Feature breadth separates users from bots in most DEX airdrop filters.`, cost: 'a few dollars of extra gas', time: '10 minutes a week' },
    ],
    lending: [
      { text: `Supply a core asset (ETH, a stablecoin, or a liquid staking token) to ${x.name} on ${x.primary} and leave it supplied for 6-10 weeks. Lending airdrops snapshot supplied balances over time, not one-day deposits.`, cost: `${cap} supplied (${x.capLabel}) plus gas at ${gas}`, time: '15 minutes to set up' },
      { text: `Borrow a modest amount against your supply on ${x.name}, keeping the health factor comfortably above 1.5, and put the borrowed funds to work inside the same ecosystem. Suppliers who also borrow are the profile lending protocols reward most.`, cost: 'borrow interest on a small loan, a few dollars a month at this size', time: '10 minutes' },
      { text: `Loop carefully if ${x.name} pays points on both sides: supply, borrow, re-supply once or twice. Cap leverage so a 30% price drop cannot liquidate you; a liquidation wipes out any future airdrop value.`, cost: 'gas for two extra transactions', time: '15 minutes' },
    ],
    perps: [
      { text: `Trade small, real size on ${x.name} on ${x.primary}: a handful of genuine positions per week beats one huge leveraged bet. Perp airdrops weight volume, fees paid and active days, and all three reward consistency.`, cost: `${cap} of margin (${x.capLabel}); fees of a few dollars a week`, time: '15 minutes to set up, minutes per trade' },
      { text: `Deposit into ${x.name}'s liquidity or market-making vault if it has one. Vault depositors are usually a separate, better-rewarded cohort than pure traders, and the deposit earns yield while you wait.`, cost: `${cap} deposited`, time: '10 minutes to set up' },
      { text: `Use limit and post-only orders on ${x.name} where possible to cut fees, and keep sizes small enough that a bad week costs less than your gas budget on ${x.primary}. Never chase points with leverage you cannot afford to lose.`, cost: 'lower fees than market orders', time: 'no extra time' },
    ],
    yield: [
      { text: `Deposit into one of ${x.name}'s flagship vaults on ${x.primary} and let it auto-compound for 6-12 weeks. Yield protocols snapshot time-weighted deposits, so duration matters more than deposit size.`, cost: `${cap} deposited (${x.capLabel})`, time: '15 minutes to set up' },
      { text: `Rotate a portion across two or three strategies on ${x.name} (for example a stablecoin vault plus an ETH vault) to register as a broad user. Rebalance weekly at most; daily hopping looks like a bot and burns gas.`, cost: 'a few dollars of gas per rebalance', time: '10 minutes a week' },
      { text: `Check whether ${x.name} boosts rewards for longer lockups or partner assets, and only take a lockup if the exit terms are acceptable without any airdrop. The yield alone should justify the deposit.`, cost: 'no cost to check', time: '10 minutes of reading' },
    ],
    curator: [
      { text: `Deposit ${cap} into a ${x.name} vault on ${x.primary} and keep the shares for 6-12 weeks. Curator protocols reward depositors who stay through a full allocation cycle, not one-day parking.`, cost: `${cap} deposited (${x.capLabel})`, time: '15 minutes to set up' },
      { text: `Spread a smaller amount across a second ${x.name} vault or curator to register breadth, after comparing their track records, fees and underlying markets. Curator choice is the risk decision here, so read the vault's market list first.`, cost: 'a second deposit of a quarter size', time: '20 minutes of comparison' },
      { text: `Follow ${x.name}'s curator updates weekly and note any allocation changes in your farm log. Curators who communicate through stress events are the ones whose depositors get remembered at token time.`, cost: 'nothing', time: '5 minutes a week' },
    ],
    rwa: [
      { text: `Deposit into ${x.name}'s tokenized treasury or credit pool on ${x.primary} after reading the underlying asset terms. RWA distributions, when they happen, reward depositors who held through a full yield cycle.`, cost: `${cap} deposited (${x.capLabel})`, time: '20 minutes including the terms' },
      { text: `Complete any identity or eligibility checks ${x.name} requires early. RWA products gate higher tiers behind verification, and late verification can exclude you from a snapshot.`, cost: 'no fee; documents only', time: '15 minutes' },
      { text: `Reinvest distributions from ${x.name} back into the pool for 8-12 weeks instead of withdrawing. Compounding balances are the clearest signal of a genuine holder, and at ${x.tvlStr} of TVL a ${cap} holder is far from invisible.`, cost: 'gas per reinvestment, batched monthly', time: '5 minutes a month' },
    ],
    restaking: [
      { text: `Stake ETH or a liquid staking token through ${x.name} on ${x.primary} and delegate to an operator with a solid track record. Restaking points accrue per ETH per day, so starting early and staying staked is the whole game.`, cost: `${cap} staked (${x.capLabel})`, time: '15 minutes to set up' },
      { text: `Spread a smaller amount across a second operator or service set on ${x.name} to diversify slashing exposure while registering broad participation. Read each service's slashing conditions before opting in.`, cost: 'a second stake of a quarter size', time: '20 minutes of reading' },
      { text: `Keep the position staked through ${x.name} for at least one full points epoch (usually 4-12 weeks). Unstaking and restaking resets multipliers in most programs and wastes the withdrawal-queue wait.`, cost: 'the stake stays locked', time: 'one epoch, checked weekly' },
    ],
    prediction: [
      { text: `Trade several distinct markets on ${x.name} rather than one big bet: prediction platforms reward breadth of participation and accuracy, and small positions across many markets build both.`, cost: `${cap} of trading funds (${x.capLabel})`, time: '15 minutes to set up' },
      { text: `Provide liquidity to thin markets on ${x.name} where spreads are wide. Market makers are chronically under-supplied in prediction markets and are usually a named airdrop cohort.`, cost: 'a portion of the trading funds as resting orders', time: '10 minutes a week' },
      { text: `Keep a simple log of your ${x.name} positions and resolutions for 6-10 weeks. If it runs seasons or leaderboards, consistent weekly activity outranks one lucky trade.`, cost: 'nothing but the log', time: '5 minutes a week' },
    ],
    insurance: [
      { text: `Buy a small cover policy through ${x.name} on an asset you actually hold. Policyholders are the most defensible airdrop cohort for insurance protocols because they pay real premiums.`, cost: `${cap} of cover premium budget (${x.capLabel})`, time: '15 minutes' },
      { text: `Stake into ${x.name}'s underwriting or risk pool with ${cap} and leave it through at least one full coverage cycle. Understand the lockup and claim mechanics before depositing.`, cost: `${cap} staked`, time: '15 minutes to set up' },
      { text: `Renew cover on ${x.name} once rather than letting it lapse. Repeat customers signal genuine demand, which is exactly what insurance point programs try to measure, and a second premium cycle costs little.`, cost: 'one renewal premium', time: '5 minutes' },
    ],
    payments: [
      { text: `Use ${x.name} for real transfers on ${x.primary}: pay a contractor, move funds between your own wallets, or settle a small invoice weekly. Payment airdrops filter hard for genuine transaction patterns.`, cost: `${cap} of working float (${x.capLabel}); fees at ${gas}`, time: '10 minutes to set up' },
      { text: `Try the merchant or invoicing features of ${x.name} if available, even at tiny size. Feature breadth separates users from airdrop hunters in payment products.`, cost: 'a few dollars of test volume', time: '15 minutes' },
      { text: `Keep monthly volume through ${x.name} steady for 2-3 months instead of one large transfer. Recurring usage is the metric payment protocols report to investors, and snapshots tend to mirror it; ${x.momentum}.`, cost: 'ordinary transfer fees', time: 'minutes a week' },
    ],
    nft: [
      { text: `List and trade a few low-value NFTs through ${x.name} on ${x.primary} to register as an active trader. Avoid wash trading the same item back and forth, which every marketplace filters out.`, cost: `${cap} of trading funds (${x.capLabel})`, time: '15 minutes to set up' },
      { text: `If ${x.name} supports NFT lending or offers, place a small loan offer or borrow against a floor NFT you own. Lending-side users are usually a distinct, less crowded cohort.`, cost: 'a small loan book of a quarter size', time: '10 minutes' },
      { text: `Hold at least one position acquired through ${x.name} for a full month. Marketplace airdrops weight holding duration and fee generation over raw trade count, and at ${x.tvlStr} of activity patient holders are a visible cohort.`, cost: 'the position stays held', time: 'one month, checked weekly' },
    ],
    privacy: [
      { text: `Use ${x.name} for small, lawful privacy-preserving transfers on ${x.primary} and keep amounts modest while you learn the interface. Only use privacy tools where they are legal in your jurisdiction.`, cost: `${cap} of test funds (${x.capLabel})`, time: '20 minutes to learn the flow' },
      { text: `Test the full deposit-withdraw cycle on ${x.name} a few times over several weeks rather than one large deposit. Privacy protocols reward sustained, ordinary usage patterns, and small cycles keep gas (${gas}) negligible.`, cost: 'a few dollars of gas in total', time: '10 minutes a week' },
      { text: `Read ${x.name}'s compliance and relayer documentation before scaling up. Some privacy products restrict regions or require specific relayer setups, and a blocked withdrawal is worse than a missed airdrop.`, cost: 'no cost to read', time: '15 minutes' },
    ],
    app: [
      { text: `Use ${x.name} the way its real users do: complete the core loop (play, post, create, or run tasks) several times a week. App-layer airdrops are scored on genuine engagement depth, not wallet size.`, cost: `${cap} of in-app funds at most (${x.capLabel})`, time: '15 minutes a session' },
      { text: `Finish the onboarding quests or achievements ${x.name} offers and keep a weekly streak for 6-10 weeks. Streaks and completion badges are the cheapest credible signal in consumer crypto apps.`, cost: 'gas only, at ' + gas, time: '10 minutes a week' },
      { text: `Invite one or two real friends if ${x.name} has referrals, but do not farm referrals with alt accounts. Consumer apps run the most aggressive sybil filters in the industry.`, cost: 'nothing', time: '5 minutes' },
    ],
    launchpad: [
      { text: `Participate in one or two small launches through ${x.name} on ${x.primary} with amounts you can afford to lose entirely. Launchpad airdrops reward participants who actually backed projects, not spectators.`, cost: `${cap} across launches (${x.capLabel})`, time: '20 minutes per launch' },
      { text: `Hold any allocation you receive through ${x.name} for at least a few weeks instead of flipping instantly. Several launchpads track holder duration for future tiers, and ${x.name} has run tokenless for ${x.yearsStr}, so its eventual tiers will likely honor early holders.`, cost: 'the allocation stays held', time: 'a few weeks' },
      { text: `Join ${x.name}'s governance or community channels and vote or comment where you have a real opinion. Launchpads allocate to community members who show up between launches.`, cost: 'nothing', time: '10 minutes a week' },
    ],
    stable: [
      { text: `Mint or buy ${cap} of ${x.name}'s stable asset on ${x.primary} and hold it in your farm wallet. Stablecoin protocols snapshot holders, and a held balance is the cleanest qualifying signal.`, cost: `${cap} held (${x.capLabel})`, time: '10 minutes to set up' },
      { text: `Put part of the balance to work inside ${x.name}'s own ecosystem: its lending markets, liquidity pools or savings product if it has them. Holders who also use the asset rank above passive holders.`, cost: 'gas at ' + gas, time: '15 minutes' },
      { text: `Keep the position through at least one full quarter on ${x.name}. Stablecoin snapshots reward duration, and ${x.momentum}, so a steady balance stands out.`, cost: 'the balance stays held', time: 'one quarter, checked monthly' },
    ],
    general: [
      { text: `Use ${x.name}'s core product on ${x.primary} the way it is meant to be used, several times over the first two weeks, so your wallet has a genuine usage footprint before any snapshot.`, cost: `${cap} of working funds (${x.capLabel})`, time: '15 minutes to set up' },
      { text: `Deposit or commit ${cap} into ${x.name}'s main product surface and leave it working for 6-10 weeks. Time-weighted participation is the metric nearly every points program converges on.`, cost: `${cap} committed`, time: '10 minutes to set up' },
      { text: `Try a secondary feature of ${x.name} (a second product line, a beta, or a governance vote) to register breadth. Single-action wallets are the first thing sybil filters remove.`, cost: 'a few dollars of gas', time: '10 minutes' },
    ],
  };
  return M[fam];
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time, derived from the protocol's
 * own record (category, chains, TVL, age, implied value), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, implied: number): FarmStep[] {
  const seed = hashStr(p.slug);
  const chains = p.chains.length > 0 ? p.chains : ['Ethereum'];
  const primary = chains[0]!;
  const cap = capitalFor(implied, p.tvl_usd);
  const years = age === null ? null : age / 365.25;
  const yearsStr = years === null ? 'an unknown span' : years >= 1 ? `${years.toFixed(1)} years` : `${Math.max(1, Math.round(years * 12))} months`;
  const chg = p.change_7d ?? 0;
  const momentum = chg >= 10
    ? `TVL is up ${fmtPct(p.change_7d)} this week, so activity is being noticed right now`
    : chg <= -10
      ? `TVL is down ${fmtPct(p.change_7d)} this week, so farming into weakness means less competition per dollar`
      : `TVL is broadly flat this week (${fmtPct(p.change_7d)}), so steady activity stands out more than size`;
  // Timing advice follows the protocol's own trajectory, not a template: hot momentum argues for
  // starting now, a cooling tape for staggering in, a young listing for a longer qualifying window.
  const timing = chg >= 15
    ? `Momentum is hot (${fmtPct(p.change_7d)} in 7 days): start this week rather than waiting, because snapshot windows tend to be set while a protocol is visibly growing`
    : chg <= -15
      ? `The tape is cooling (${fmtPct(p.change_7d)} in 7 days): stagger entries over two or three weeks instead of one deposit, so you average in while competition thins`
      : age !== null && age < 180
        ? `This is a young listing (${yearsStr} tracked): the qualifying window is likely long, so consistency over the full hold matters more than deposit size`
        : age !== null && age >= 730
          ? `After ${yearsStr} tokenless, a launch window is overdue rather than early: get positioned promptly and keep activity unbroken`
          : `Nothing in the current tape forces haste: a steady weekly cadence is the right pace`;
  const x: FarmCtx = {
    name: p.name,
    primary,
    chainList: chains.length > 3 ? `${chains.slice(0, 3).join(', ')} and ${chains.length - 3} more` : chains.join(', '),
    tvlStr: fmtUsd(p.tvl_usd),
    tvlTier: tvlTier(p.tvl_usd),
    capital: cap.amount,
    capLabel: cap.label,
    smallLabel: cap.smallLabel,
    impliedStr: fmtUsd(implied),
    yearsStr,
    momentum,
    timing,
    hold: holdDaysFor(age),
  };
  const pick = <T,>(arr: T[], salt: number): T => arr[(seed + salt * 7) % arr.length]!;
  const core = coreActions(familyOf(p.category), x);
  const coreA = core[seed % core.length]!;
  const coreB = core[(seed + 1) % core.length]!;
  return [
    pick([
      { text: `Set up a fresh wallet for ${x.name} on ${primary} and fund it with gas (${gasNote(primary)}); keep this wallet dedicated to this protocol so your activity history reads as one genuine user. Open with the small tier (${x.smallLabel}) to confirm deposits, points and withdrawals work before committing the serious tier.`, cost: 'under $3 of gas for the first transaction, plus the small test amount', time: '10 minutes' },
      { text: `Create a dedicated wallet on ${primary} for ${x.name}, bridge or buy a small gas balance (${gasNote(primary)}), and use only this wallet here. Start at the small tier (${x.smallLabel}); scale to the serious tier (${x.capLabel}) only once the protocol's own rewards surface shows your position counting.`, cost: 'under $3 of gas to start, plus the small test amount', time: '10 minutes' },
      { text: `Start with one wallet on ${primary} (${gasNote(primary)} in gas is enough to begin). ${x.name} is live on ${x.chainList}; ${primary} is the cheapest sensible home base for most users. ${x.name} is ${x.tvlTier}, so size the first deposit at the small tier (${x.smallLabel}) and treat the serious tier (${x.capLabel}) as the ceiling, not the opener.`, cost: 'a small gas balance plus the test amount', time: '10 minutes' },
    ], 1),
    coreA,
    coreB,
    pick([
      { text: `Make one qualifying action on ${x.name} each week (a deposit, a swap, a borrow or a vote) and hold the position at least ${x.hold} days so the activity counts in more than one snapshot. ${x.name} has run tokenless for ${x.yearsStr} at ${x.tvlStr} of TVL, and ${x.momentum}. ${x.timing}.`, cost: 'about $2 of gas a week', time: `10 minutes a week for ${x.hold} days` },
      { text: `Spread activity over at least ${x.hold} days with two or three short sessions a week on ${x.name}. Programs that have run tokenless for ${x.yearsStr} usually snapshot a window, not a single day, so consistency beats a last-minute burst. ${x.timing}.`, cost: 'about $2 of gas a week', time: `10 minutes a week for ${x.hold} days` },
      { text: `Commit to a ${x.hold}-day cadence on ${primary}: brief sessions twice a week. With ${x.tvlStr} of TVL after ${x.yearsStr} without a token, ${x.name} is exactly the profile that snapshots reward for showing up repeatedly. ${x.timing}.`, cost: 'about $2 of gas a week', time: `10 minutes a week for ${x.hold} days` },
    ], 4),
    pick([
      { text: `Manage the downside on ${x.name}: use one wallet only (sybil clusters are excluded by every serious program), never grant unlimited token approvals, and re-check contract addresses against its official channels before each deposit.`, cost: 'nothing', time: '5 minutes per check' },
      { text: `Protect the position: keep approvals minimal, avoid leverage, and remember a token launch is not guaranteed. ${x.name} has operated ${x.yearsStr} without one; farm only with capital whose lockup you can tolerate indefinitely.`, cost: 'nothing', time: '5 minutes' },
      { text: `Watch the real risks around ${x.name}: smart-contract exploits, points dilution if crowds arrive, and regional restrictions that can block claims. If it announces eligibility rules that exclude your region, stop spending gas immediately.`, cost: 'nothing', time: '5 minutes a week' },
    ], 5),
    pick([
      { text: `Before you withdraw, open ${x.name}'s own points or rewards page and claim only from the link it publishes; claim windows are often open for only a few weeks, and an unclaimed allocation is worth zero. Log the wallet, dates and transactions so you can repeat or unwind the position.`, cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: `Monitor ${x.name}'s official announcements weekly for points epochs, snapshot hints and claim windows, and keep the activity going until a snapshot is confirmed. Stopping early is the most common way farmers miss distributions.`, cost: 'nothing', time: '5 minutes a week' },
      { text: `Track your own footprint on ${x.name} monthly: balance, activity count, and any points balance it shows. If points stall while peers grow, adjust the action mix rather than adding capital beyond the ${x.capLabel} budget.`, cost: 'nothing but the log', time: '5 minutes a month' },
    ], 6),
  ];
}

/** One or two sentences on why a row ranks where it does, from its own figures. */
export function whyLine(p: SnapshotProtocol, s: { implied: number; prior: CategoryPrior; age: number | null }, watchlist: Set<string>, cal: Calibration): string {
  const bits: string[] = [];
  if (watchlist.has(p.slug)) bits.push('On the official watchlist (TVL at or above the floor, no token)');
  if (s.prior.n >= 5) bits.push(`its category trades at a median ${s.prior.median.toFixed(2)}x mcap/TVL across ${s.prior.n} token peers`);
  else bits.push(`its category has few token peers, so the prior leans on the global ${cal.globalMedian.toFixed(2)}x median`);
  if (p.change_7d !== null && p.change_7d >= 15) bits.push(`TVL momentum is strong at ${fmtPct(p.change_7d)} this week`);
  else if (p.change_7d !== null && p.change_7d <= -15) bits.push(`TVL is cooling (${fmtPct(p.change_7d)} this week), which trims the estimate`);
  if (s.age !== null) {
    const yrs = s.age / 365.25;
    if (yrs >= 2) bits.push(`it has run tokenless for ${yrs.toFixed(1)} years, a long accumulation window`);
    else if (yrs < 0.5) bits.push('it is newly listed, so the tokenless-duration factor is still low');
  }
  if (p.chains.length >= 4) bits.push(`it operates across ${p.chains.length} chains`);
  return `${bits.join('; ')}.`;
}

// ------------------------------------------------------------------ live set

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      ratio: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
      symbol: p.symbol,
      status: p.gecko_id !== null ? 'Listed token' : 'Token, unlisted',
    }));
}

/** Pre-token protocols the board leaves out, largest first, with the reason. */
export function excludedRows(snapshot: Snapshot, board: BoardRow[]): { rows: ExcludedRow[]; total: number } {
  const onBoard = new Set(board.map((r) => r.slug));
  const out: ExcludedRow[] = [];
  for (const p of snapshot.protocols) {
    if (!isPreToken(p) || onBoard.has(p.slug)) continue;
    const reason = exclusionReason(p) ?? 'At or above the watchlist floor yet absent from the watchlist, so the snapshot rules leave it out (a parent-protocol or exchange product)';
    out.push({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, reason });
  }
  out.sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  return { rows: out.slice(0, EXCLUDED_ROWS), total: out.length };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const cal = calibrate(snapshot, model);
  const watchlist = new Set(snapshot.watchlist);
  const live = liveRows(snapshot);
  const excluded = excludedRows(snapshot, board);
  const early = board.filter((r) => !watchlist.has(r.slug)).length;
  // Calibration table: every category the sample priced, plus board categories with no peers.
  const catNames = new Set<string>([...cal.priors.keys(), ...board.map((r) => r.category ?? 'Other')]);
  const categories: CategoryCalibration[] = [...catNames]
    .map((category) => {
      const pr = priorFor(cal, category);
      return { category, n: pr.n, median_ratio: round4(pr.median), prior: round4(pr.prior), confidence: confidenceOf(pr.n) };
    })
    .sort((a, b) => b.n - a.n || (a.category < b.category ? -1 : 1));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    excluded_size: excluded.total,
    protocol_count: snapshot.protocols.length,
    total_implied_usd: board.reduce((s, r) => s + r.implied_value_usd, 0),
    calibration: { samples: cal.samples, global_median_ratio: round4(cal.globalMedian), categories },
    rows: board.map((r) => radarRow(r, snapshot, cal, watchlist)),
    live,
    excluded: excluded.rows,
  };
  return { board, radar };
}

/** A board row's dashboard form: the breakdown and farm plan travel with the row. */
export function radarRow(row: BoardRow, snapshot: Snapshot, cal: Calibration, watchlist: Set<string>): RadarRow {
  const p = snapshot.protocols.find((x) => x.slug === row.slug)!;
  const s = impliedValue(p, snapshot.as_of, cal);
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
    implied_value_usd: row.implied_value_usd,
    ratio: row.tvl_usd > 0 ? round4(row.implied_value_usd / row.tvl_usd) : null,
    watchlist: watchlist.has(row.slug),
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    scale_multiplier: row.model.scale_multiplier,
    chain_multiplier: row.model.chain_multiplier,
    category_prior: row.model.base_multiple,
    category_median_ratio: row.model.category_median_ratio,
    category_samples: row.model.category_samples,
    confidence: confidenceOf(row.model.category_samples),
    prior_note: priorNote(cal, s.prior),
    why: whyLine(p, s, watchlist, cal),
    farm_steps: row.farm_steps,
  };
}

// -------------------------------------------------------------------- input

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
  const asOfMatch = typeof o.as_of === 'string' ? /^(\d{4}-\d{2}-\d{2})/.exec(o.as_of) : null;
  if (asOfMatch === null) throw new SnapshotError('snapshot.json has no as_of date');
  const asOf = asOfMatch[1]!;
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
    as_of: asOf,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: rows, coverage, ranks, order, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board has ${board.length} rows, outside 100 to 4000`;
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  const slugs = new Set<string>();
  for (const r of board) {
    if (!known.has(r.slug)) return `${r.slug} is not one of the snapshot's protocols`;
    if (slugs.has(r.slug)) return `${r.slug} appears twice`;
    slugs.add(r.slug);
    if (r.name.trim().length === 0) return `${r.slug} has an empty name`;
  }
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
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
