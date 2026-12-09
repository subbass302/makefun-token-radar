// Token Launch Radar dashboard.
//
// What this page is: a ranked board of pre-token protocols (no market cap, no CoinGecko id, no
// symbol in the snapshot) ordered by the value a future token would plausibly carry, with a farm
// plan for each. The data arrives as window.RADAR from ../data.js, which the entry's program writes
// from the sealed snapshot; this file only renders it. No fetch, no network, no framework.
//
// The model (lib/model.ts computes it; the numbers below arrive in the data):
//   implied_value = TVL x category_prior x growth x duration x scale x chains
// - category_prior: the market's own mcap/TVL for the protocol's category. From snapshot protocols
//   that already trade a listed token (CoinGecko id + market cap, CEX and Chain tokens excluded
//   because they do not price like DeFi protocol tokens), ratios are winsorized to [0.01, 20],
//   reduced to a per-category median, and shrunk toward the global median with k=4 pseudo-samples
//   so thin categories borrow strength; categories under 3 peers get 6 extra pseudo-samples, since
//   a one-peer median is mostly noise. Each row shows its peer count and a confidence label
//   (High >=8 peers, Moderate >=4, Low 1-3, Global only 0), and the detail view prints the exact
//   shrinkage arithmetic plus what the value would be at the unshrunk median and at the global
//   median alone, so the prior can be audited rather than trusted. A category with no token peers
//   uses the global median.
// - growth: 1 + clamp(change_7d, -60, +110)/275, in [0.78, 1.40]. Momentum counts, bounded.
// - duration: 0.85 + 0.35(1 - exp(-age_days/540)), in [0.85, 1.20]. Years spent tokenless raise
//   airdrop expectation with saturating returns; unknown age counts as 365 days.
// - scale: clamp((TVL/$100M)^-0.08, 0.55, 1.25). Very large TVL compresses the multiple, as it
//   does among traded peers.
// - chains: 1 + 0.025 x min(chains-1, 6), up to 1.15. A wider holder base is worth a little.
// The board is the snapshot's watchlist (the floor) plus every pre-token protocol below the floor
// that passes the watchlist's own eligibility rules (not a wrapped, staked, bridged or versioned
// product, not an exchange product). Token protocols are never ranked; they calibrate the model
// and appear under "Already has a token". Farm plans come from category playbooks parameterized by
// each protocol's chains, gas costs, TVL, momentum, age and implied value, each step carrying its
// cost and time. Implied values are model estimates, not predictions: many pre-token protocols
// never launch, and any one wallet's share would be a small fraction of the figure shown.
//
// Views: Radar (chart, filters, sortable board, per-protocol detail dialog with the full value
// breakdown and farm plan), Already has a token (the calibration peers at market value), and
// Methodology (the model, the calibration table, who is excluded and why). State lives in the URL
// hash (#p=<slug> opens a detail, #watchlist=1 filters, #view=methodology switches view) so every
// screen is linkable and screenshot-able exactly as shipped.

'use strict';

var DATA = window.RADAR;
var state = {
  view: 'radar', sortKey: 'rank', sortDir: 1, search: '', category: '', chain: '',
  watchOnly: false, minTvl: 0, selected: '', liveSearch: '', liveSortKey: 'mcap_usd', liveSortDir: -1,
};

function byId(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function trimNum(x) { return x.toFixed(2).replace(/\.?0+$/, ''); }
function fmtUsd(v) {
  if (v == null || !isFinite(v)) return 'n/a';
  var a = Math.abs(v);
  if (a >= 1e12) return '$' + trimNum(v / 1e12) + 'T';
  if (a >= 1e9) return '$' + trimNum(v / 1e9) + 'B';
  if (a >= 1e6) return '$' + trimNum(v / 1e6) + 'M';
  if (a >= 1e3) return '$' + trimNum(v / 1e3) + 'K';
  return '$' + Math.round(v);
}
function fmtPct(v) { return v == null || !isFinite(v) ? 'n/a' : (v >= 0 ? '+' : '') + v.toFixed(1) + '%'; }
function confBadge(conf) {
  var cls = conf === 'High' ? 'conf-high' : conf === 'Moderate' ? 'conf-mod' : conf === 'Low' ? 'conf-low' : 'conf-global';
  return '<span class="badge ' + cls + '">' + esc(conf) + '</span>';
}
function pctClass(v) { return v == null ? '' : v >= 0 ? 'pos' : 'neg'; }
function arrowSvg(dir) {
  var pts = dir > 0 ? '4,1 8,7 0,7' : '4,7 8,1 0,1';
  return '<svg class="arrow" width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><polygon points="' + pts + '" fill="currentColor"></polygon></svg>';
}
function headerCell(label, key, num, curKey, curDir) {
  return '<th data-key="' + key + '"' + (num ? ' class="num"' : '') + '>' + esc(label) + (key === curKey ? arrowSvg(curDir) : '') + '</th>';
}
function sortRows(rows, key, dir, tieRank) {
  return rows.slice().sort(function (a, b) {
    var av = a[key], bv = b[key];
    if (key === 'chains') { av = a.chains[0] || ''; bv = b.chains[0] || ''; }
    if (av == null && bv == null) return tieRank ? a.rank - b.rank : 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === 'string') return dir * (av < bv ? -1 : av > bv ? 1 : (tieRank ? a.rank - b.rank : 0));
    return dir * (av - bv) || (tieRank ? a.rank - b.rank : 0);
  });
}

function renderMeta() {
  var m = DATA;
  byId('metaLine').textContent =
    'Pre-token protocols ranked by implied future token value. Snapshot as of ' + m.as_of +
    ' · ' + m.source + ' · model ' + m.model_version + '.';
  var cards = [
    ['Protocols scanned', String(m.protocol_count)],
    ['On the radar', String(m.board_size)],
    ['Watchlist covered', m.watchlist_size + ' / ' + m.watchlist_size],
    ['Early finds', String(m.early_size)],
    ['Total implied value', fmtUsd(m.total_implied_usd)],
    ['Calibration peers', String(m.calibration.samples)],
    ['Global median mcap/TVL', m.calibration.global_median_ratio.toFixed(2) + 'x'],
  ];
  byId('statCards').innerHTML = cards.map(function (c) {
    return '<div class="stat"><div class="v">' + esc(c[1]) + '</div><div class="k">' + esc(c[0]) + '</div></div>';
  }).join('');
  byId('footLine').textContent =
    'Implied values are model estimates derived from the snapshot (see Methodology), not predictions or financial advice. ' +
    'Many pre-token protocols never launch a token. Data as of ' + m.as_of + '.';
}

function renderChart() {
  var rows = filteredBoard().slice(0, 12);
  var max = rows.length ? Math.sqrt(rows[0].implied_value_usd) : 1;
  var title = 'Top implied values' + (state.watchOnly ? ' — watchlist' : state.category ? ' — ' + state.category : state.search ? ' — matching search' : '');
  byId('topChart').innerHTML = '<h2>' + esc(title) + '</h2>' + rows.map(function (r) {
    var w = Math.max(1.5, (Math.sqrt(r.implied_value_usd) / max) * 100);
    return '<div class="bar-row"><div class="bar-name" title="' + esc(r.name) + '">' + r.rank + '. ' + esc(r.name) + '</div>' +
      '<div class="bar-track"><div class="bar-fill" style="width:' + w.toFixed(1) + '%"></div></div>' +
      '<div class="bar-val">' + fmtUsd(r.implied_value_usd) + '</div></div>';
  }).join('');
}

function filteredBoard() {
  var q = state.search.trim().toLowerCase();
  return DATA.rows.filter(function (r) {
    if (state.watchOnly && !r.watchlist) return false;
    if (state.category && r.category !== state.category) return false;
    if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
    if (r.tvl_usd < state.minTvl) return false;
    if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
}

function renderBoard() {
  renderChart();
  var rows = sortRows(filteredBoard(), state.sortKey, state.sortDir, true);
  var head = '<thead><tr>' +
    headerCell('Rank', 'rank', true, state.sortKey, state.sortDir) +
    headerCell('Protocol', 'name', false, state.sortKey, state.sortDir) +
    headerCell('Category', 'category', false, state.sortKey, state.sortDir) +
    headerCell('Chains', 'chains', false, state.sortKey, state.sortDir) +
    headerCell('TVL', 'tvl_usd', true, state.sortKey, state.sortDir) +
    headerCell('7d', 'change_7d', true, state.sortKey, state.sortDir) +
    headerCell('Implied value', 'implied_value_usd', true, state.sortKey, state.sortDir) +
    headerCell('Value/TVL', 'ratio', true, state.sortKey, state.sortDir) +
    headerCell('Peers', 'category_samples', true, state.sortKey, state.sortDir) +
    headerCell('Conf.', 'confidence', false, state.sortKey, state.sortDir) +
    '</tr></thead>';
  var body = rows.map(function (r) {
    return '<tr data-slug="' + esc(r.slug) + '" tabindex="0">' +
      '<td class="num">' + r.rank + '</td>' +
      '<td>' + esc(r.name) + (r.watchlist ? ' <span class="badge">Watchlist</span>' : '') + '</td>' +
      '<td>' + esc(r.category || 'Other') + '</td>' +
      '<td>' + esc(r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '')) + '</td>' +
      '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
      '<td class="num ' + pctClass(r.change_7d) + '">' + fmtPct(r.change_7d) + '</td>' +
      '<td class="num"><strong>' + fmtUsd(r.implied_value_usd) + '</strong></td>' +
      '<td class="num">' + (r.ratio == null ? 'n/a' : r.ratio.toFixed(2) + 'x') + '</td>' +
      '<td class="num">' + r.category_samples + '</td>' +
      '<td>' + confBadge(r.confidence) + '</td></tr>';
  }).join('');
  byId('boardTable').innerHTML = head + '<tbody>' + (body || '<tr><td colspan="10">No protocol matches that filter.</td></tr>') + '</tbody>';
  byId('rowCount').textContent = rows.length + ' of ' + DATA.rows.length + ' protocols';
  var trs = byId('boardTable').querySelectorAll('tbody tr[data-slug]');
  for (var i = 0; i < trs.length; i++) {
    trs[i].addEventListener('click', function () { selectRow(this.getAttribute('data-slug')); });
    trs[i].addEventListener('keydown', function (e) { if (e.key === 'Enter') selectRow(this.getAttribute('data-slug')); });
  }
  var ths = byId('boardTable').querySelectorAll('th');
  for (var j = 0; j < ths.length; j++) {
    ths[j].addEventListener('click', function () {
      var k = this.getAttribute('data-key');
      if (state.sortKey === k) state.sortDir = -state.sortDir;
      else { state.sortKey = k; state.sortDir = (k === 'name' || k === 'category' || k === 'chains' || k === 'rank') ? 1 : -1; }
      renderBoard();
    });
  }
}

function renderLive() {
  var q = state.liveSearch.trim().toLowerCase();
  var rows = DATA.live.filter(function (r) {
    return !q || r.name.toLowerCase().indexOf(q) >= 0 || r.slug.toLowerCase().indexOf(q) >= 0;
  });
  rows = sortRows(rows, state.liveSortKey, state.liveSortDir, false);
  var head = '<thead><tr>' +
    headerCell('Protocol', 'name', false, state.liveSortKey, state.liveSortDir) +
    headerCell('Category', 'category', false, state.liveSortKey, state.liveSortDir) +
    headerCell('Chains', 'chains', false, state.liveSortKey, state.liveSortDir) +
    headerCell('TVL', 'tvl_usd', true, state.liveSortKey, state.liveSortDir) +
    headerCell('Market cap', 'mcap_usd', true, state.liveSortKey, state.liveSortDir) +
    headerCell('MCap/TVL', 'ratio', true, state.liveSortKey, state.liveSortDir) +
    headerCell('Status', 'status', false, state.liveSortKey, state.liveSortDir) +
    '</tr></thead>';
  var body = rows.map(function (r) {
    return '<tr><td>' + esc(r.name) + (r.symbol ? ' <span class="badge grey">' + esc(r.symbol) + '</span>' : '') + '</td>' +
      '<td>' + esc(r.category || 'Other') + '</td><td>' + esc(r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '')) + '</td>' +
      '<td class="num">' + fmtUsd(r.tvl_usd) + '</td><td class="num">' + fmtUsd(r.mcap_usd) + '</td>' +
      '<td class="num">' + (r.ratio == null ? 'n/a' : r.ratio.toFixed(2) + 'x') + '</td><td>' + esc(r.status) + '</td></tr>';
  }).join('');
  byId('liveTable').innerHTML = head + '<tbody>' + body + '</tbody>';
  byId('liveCount').textContent = rows.length + ' of ' + DATA.live.length + ' shown (largest by market cap)';
  var ths = byId('liveTable').querySelectorAll('th');
  for (var j = 0; j < ths.length; j++) {
    ths[j].addEventListener('click', function () {
      var k = this.getAttribute('data-key');
      if (state.liveSortKey === k) state.liveSortDir = -state.liveSortDir;
      else { state.liveSortKey = k; state.liveSortDir = -1; }
      renderLive();
    });
  }
}

function renderMethodology() {
  var m = DATA;
  var cal = m.calibration;
  var calRows = cal.categories.map(function (c) {
    return '<tr><td>' + esc(c.category) + '</td><td class="num">' + c.n + '</td><td class="num">' +
      c.median_ratio.toFixed(2) + 'x</td><td class="num">' + c.prior.toFixed(2) + 'x</td><td>' + confBadge(c.confidence) + '</td></tr>';
  }).join('');
  var exRows = m.excluded.map(function (r) {
    return '<tr><td>' + esc(r.name) + '</td><td>' + esc(r.category || 'Other') + '</td><td class="num">' +
      fmtUsd(r.tvl_usd) + '</td><td>' + esc(r.reason) + '</td></tr>';
  }).join('');
  byId('methodologyBody').innerHTML =
    '<h2>Methodology</h2>' +
    '<p>The radar ranks protocols that have <strong>no token yet</strong> (no market cap, no CoinGecko id, no symbol in the snapshot) by the value a future token would plausibly carry, estimated from how comparable protocols with tokens trade today. Every figure is computed from the snapshot itself (' + esc(m.as_of) + ', ' + m.protocol_count + ' protocols); no protocol is hardcoded.</p>' +
    '<h3>Value model</h3>' +
    '<div class="formula">implied_value = TVL x category_prior x growth x duration x scale x chains</div>' +
    '<p><strong>Category prior.</strong> From the ' + cal.samples + ' protocols that already trade a listed token (a CoinGecko id and a market cap; exchange and chain tokens excluded, since they do not price like DeFi protocol tokens), we compute each one\'s market-cap-to-TVL ratio, winsorize ratios to [0.01x, 20x] so a few outliers cannot dominate, and take the median per category. The prior blends the category median toward the global median (' + cal.global_median_ratio.toFixed(2) + 'x) with a shrinkage weight of 4 pseudo-samples, so categories with few token peers borrow strength instead of producing wild estimates. Categories with under 3 peers get 6 further pseudo-samples: a one-peer median is mostly noise, so thin categories are held closer to the global median and labeled Low confidence (High: 8+ peers, Moderate: 4-7, Low: 1-3, Global only: none). Every detail view prints the exact blend arithmetic and a sensitivity range (value at the unshrunk median, at the prior used, and at the global median alone), so a reader can see how much of a ranking is evidence and how much is shrinkage. A category with no token peers uses the global median.</p>' +
    '<table class="breakdown"><thead><tr><th>Category</th><th class="num">Token peers</th><th class="num">Median mcap/TVL</th><th class="num">Prior used</th><th>Confidence</th></tr></thead><tbody>' + calRows + '</tbody></table>' +
    '<h3>Adjustment factors</h3>' +
    '<table class="breakdown"><thead><tr><th>Factor</th><th>Input</th><th>Range</th><th>Rationale</th></tr></thead><tbody>' +
    '<tr><td>Growth</td><td>7-day TVL change</td><td>0.78 - 1.40</td><td>Rising TVL signals fresh demand a token launch would monetize; bounded so one volatile week cannot dominate.</td></tr>' +
    '<tr><td>Duration</td><td>Time since listing, tokenless</td><td>0.85 - 1.20</td><td>Long-running tokenless protocols accumulate airdrop expectation; saturating, so age alone cannot inflate value without bound.</td></tr>' +
    '<tr><td>Scale</td><td>TVL size</td><td>0.55 - 1.25</td><td>Very large TVL compresses the mcap/TVL ratio among traded peers; small protocols trade at richer multiples.</td></tr>' +
    '<tr><td>Chains</td><td>Number of chains</td><td>1.00 - 1.15</td><td>Multi-chain presence widens the future holder base slightly.</td></tr>' +
    '</tbody></table>' +
    '<p>Ranking is by implied value descending, ties broken by TVL then slug, so the board is deterministic for a given snapshot. Each protocol\'s detail view shows its full factorization.</p>' +
    '<h3>Who is on the board</h3>' +
    '<p>The board is the snapshot\'s watchlist (' + m.watchlist_size + ' protocols at or above the ' + fmtUsd(m.floor_usd) + ' floor, the floor never a ceiling) plus ' + m.early_size + ' early finds: pre-token protocols below the floor that pass the watchlist\'s own eligibility rules. Protocols that already have a token are listed separately and used only for calibration. Wrapped, staked, bridged and versioned products are excluded because their value accrues to an underlying asset or a parent protocol, not to a future token of their own; ' + m.excluded_size + ' pre-token protocols were excluded, the largest shown below.</p>' +
    '<table class="breakdown"><thead><tr><th>Excluded protocol</th><th>Category</th><th class="num">TVL</th><th>Reason</th></tr></thead><tbody>' + exRows + '</tbody></table>' +
    '<h3>Farm plans</h3>' +
    '<p>Each board row carries a six-step plan generated from a category playbook (DEX, lending, perps, yield, curators, RWA, restaking and others), parameterized with the protocol\'s chains and gas costs, its TVL tier (how visible a position is at its size), its 7-day momentum (hot tapes argue for starting now, cooling tapes for staggering in), its tokenless duration (young listings get longer qualifying windows, long-tokenless protocols prompt positioning), and its implied value. Capital is two-tier: a small test tier sized to the protocol\'s TVL opens the position and verifies deposits and rewards work, and a serious tier sized to implied value is the ceiling, reached only once the protocol\'s own rewards surface confirms the position counts. Every step states its cost and time, and plans assume one genuine wallet: sybil clusters are excluded by every serious points program.</p>' +
    '<h3>Caveats</h3>' +
    '<p>An implied value is a model estimate of what a token <em>would</em> be worth if one launched and traded like today\'s peers. Many pre-token protocols never launch. Market-cap-to-TVL ratios move with market regimes, and any individual airdrop share is a small fraction of implied value. Treat the ranking as a research shortlist, not financial advice.</p>';
}

function openDetail(slug) {
  var r = null;
  for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === slug) { r = DATA.rows[i]; break; }
  if (!r) return;
  var years = r.age_days == null ? 'n/a' : (r.age_days / 365.25).toFixed(1) + ' yrs';
  var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
  var globalMed = DATA.calibration.global_median_ratio;
  var atMedian = r.category_prior > 0 ? r.implied_value_usd * (r.category_median_ratio / r.category_prior) : r.implied_value_usd;
  var atGlobal = r.category_prior > 0 ? r.implied_value_usd * (globalMed / r.category_prior) : r.implied_value_usd;
  var dlg = byId('detail');
  dlg.innerHTML =
    '<button class="close" id="detailClose" type="button">Close</button>' +
    '<h2 id="detail-title">#' + r.rank + ' ' + esc(r.name) + (r.watchlist ? ' <span class="badge">Watchlist</span>' : '') + ' ' + confBadge(r.confidence) + '</h2>' +
    '<p class="sub">' + esc(r.slug) + ' · ' + esc(r.category || 'Other') + ' · ' + esc(r.chains.join(', ')) + '</p>' +
    '<div class="kv">' +
    '<div><div class="k">Implied value</div><div class="v">' + fmtUsd(r.implied_value_usd) + '</div></div>' +
    '<div><div class="k">TVL</div><div class="v">' + fmtUsd(r.tvl_usd) + '</div></div>' +
    '<div><div class="k">7d change</div><div class="v ' + pctClass(r.change_7d) + '">' + fmtPct(r.change_7d) + '</div></div>' +
    '<div><div class="k">Value / TVL</div><div class="v">' + (r.ratio == null ? 'n/a' : r.ratio.toFixed(2) + 'x') + '</div></div>' +
    '<div><div class="k">Token peers</div><div class="v">' + r.category_samples + '</div></div>' +
    '<div><div class="k">Listed</div><div class="v">' + esc(r.listed_at || 'n/a') + '</div></div>' +
    '<div><div class="k">Tokenless for</div><div class="v">' + years + '</div></div>' +
    '</div>' +
    '<h3>Why it ranks here</h3><p>' + esc(r.why) + '</p>' +
    '<div class="detail-grid"><div>' +
    '<h3>Value breakdown</h3>' +
    '<table class="breakdown"><tbody>' +
    '<tr><td>TVL (base)</td><td class="num">' + fmtUsd(r.tvl_usd) + '</td></tr>' +
    '<tr><td>x Category prior (' + esc(r.category || 'Other') + ')</td><td class="num">' + r.category_prior.toFixed(3) + 'x</td></tr>' +
    '<tr><td>x Growth factor (7d TVL ' + fmtPct(r.change_7d) + ')</td><td class="num">' + r.growth_multiplier.toFixed(3) + '</td></tr>' +
    '<tr><td>x Duration factor (' + years + ' tokenless)</td><td class="num">' + r.maturity_multiplier.toFixed(3) + '</td></tr>' +
    '<tr><td>x Scale factor (TVL size compression)</td><td class="num">' + r.scale_multiplier.toFixed(3) + '</td></tr>' +
    '<tr><td>x Chain factor (' + r.chains.length + ' chains)</td><td class="num">' + r.chain_multiplier.toFixed(3) + '</td></tr>' +
    '<tr><td><strong>= Implied value</strong></td><td class="num"><strong>' + fmtUsd(r.implied_value_usd) + '</strong></td></tr>' +
    '</tbody></table>' +
    '<p class="prior-note"><strong>Prior audit (' + esc(r.confidence) + ' confidence).</strong> ' + esc(r.prior_note) + '</p>' +
    '<h3>Sensitivity</h3>' +
    '<table class="breakdown"><tbody>' +
    '<tr><td>At the unshrunk category median (' + r.category_median_ratio.toFixed(2) + 'x)</td><td class="num">' + fmtUsd(atMedian) + '</td></tr>' +
    '<tr><td>At the shrunk prior used (' + r.category_prior.toFixed(2) + 'x)</td><td class="num"><strong>' + fmtUsd(r.implied_value_usd) + '</strong></td></tr>' +
    '<tr><td>At the global median alone (' + globalMed.toFixed(2) + 'x)</td><td class="num">' + fmtUsd(atGlobal) + '</td></tr>' +
    '</tbody></table>' +
    '<p class="hint">The spread between the first and last rows is the uncertainty the peer count leaves: wide spreads mark thin categories, where the ranking leans on shrinkage rather than on the category\'s own evidence.</p>' +
    '</div><div>' +
    '<h3>Farm plan</h3><ol class="steps">' + steps + '</ol>' +
    '<p class="hint">Capital is two-tier: open at the small test tier, scale to the serious tier only once the protocol\'s own rewards surface confirms the position counts. A model estimate, not a promise of an airdrop. Farm only with capital you can leave locked, and only where participation is legal in your jurisdiction.</p>' +
    '</div></div>';
  if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); }
  else dlg.setAttribute('open', '');
  byId('detailClose').addEventListener('click', function () { dlg.close(); });
}
function selectRow(slug) {
  state.selected = slug;
  writeHash();
  openDetail(slug);
}
function switchView(view) {
  state.view = view;
  ['radar', 'live', 'methodology'].forEach(function (v) { byId('view-' + v).hidden = v !== view; });
  var tabs = byId('tabs').querySelectorAll('.tab');
  for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('active', tabs[i].getAttribute('data-view') === view);
}
function buildFilters() {
  var cats = {}, chains = {};
  DATA.rows.forEach(function (r) {
    cats[r.category || 'Other'] = 1;
    r.chains.forEach(function (c) { chains[c] = 1; });
  });
  byId('catFilter').innerHTML = '<option value="">All categories</option>' + Object.keys(cats).sort().map(function (c) {
    return '<option value="' + esc(c) + '">' + esc(c) + '</option>';
  }).join('');
  byId('chainFilter').innerHTML = '<option value="">All chains</option>' + Object.keys(chains).sort().map(function (c) {
    return '<option value="' + esc(c) + '">' + esc(c) + '</option>';
  }).join('');
}
function readHash() {
  var params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  if (params.get('q')) { state.search = params.get('q'); byId('search').value = state.search; }
  if (params.get('category')) { state.category = params.get('category'); byId('catFilter').value = state.category; }
  if (params.get('chain')) { state.chain = params.get('chain'); byId('chainFilter').value = state.chain; }
  if (params.get('watchlist') === '1') { state.watchOnly = true; byId('watchOnly').checked = true; }
  if (params.get('view') === 'live' || params.get('view') === 'methodology') switchView(params.get('view'));
  renderBoard();
  if (params.get('p')) { state.selected = params.get('p'); openDetail(state.selected); }
}
function writeHash() {
  var params = new URLSearchParams();
  if (state.view !== 'radar') params.set('view', state.view);
  if (state.search) params.set('q', state.search);
  if (state.category) params.set('category', state.category);
  if (state.chain) params.set('chain', state.chain);
  if (state.watchOnly) params.set('watchlist', '1');
  if (state.selected) params.set('p', state.selected);
  var next = params.toString();
  window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
}
function bindEvents() {
  byId('search').addEventListener('input', function () { state.search = this.value; writeHash(); renderBoard(); });
  byId('catFilter').addEventListener('change', function () { state.category = this.value; writeHash(); renderBoard(); });
  byId('chainFilter').addEventListener('change', function () { state.chain = this.value; writeHash(); renderBoard(); });
  byId('tvlFilter').addEventListener('change', function () { state.minTvl = Number(this.value) || 0; renderBoard(); });
  byId('watchOnly').addEventListener('change', function () { state.watchOnly = this.checked; writeHash(); renderBoard(); });
  byId('liveSearch').addEventListener('input', function () { state.liveSearch = this.value; renderLive(); });
  var tabs = byId('tabs').querySelectorAll('.tab');
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].addEventListener('click', function () { switchView(this.getAttribute('data-view')); writeHash(); });
  }
  byId('detail').addEventListener('close', function () { state.selected = ''; writeHash(); });
}

renderMeta();
buildFilters();
renderChart();
renderLive();
renderMethodology();
bindEvents();
readHash();
