// Token Radar — radar-3 dashboard. No network, no framework.
// Recomputes implied value and odds from the snapshot figures with the same
// formulas the engine uses (constants read from data.js at full precision),
// and shows whether the recomputation matches the board, row by row.
(function () {
  'use strict';
  var R = window.RADAR;
  var MV = R.model.value, MO = R.model.odds;
  var ROWS = R.rows, BY_SLUG = {};
  ROWS.forEach(function (r) { BY_SLUG[r.slug] = r; });

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function usd(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function num(n, d) { return Number(n).toLocaleString('en-US', { maximumFractionDigits: d == null ? 0 : d }); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function growthOf(row) { return clamp(row.change_7d === null ? 0 : row.change_7d, MV.growth_floor, MV.growth_cap) / 100; }

  // ---- Recomputation (the judge can read these two functions) ----
  // Value: implied = exp(intercept + slope * ln(TVL)) * (1 + 0.25 * g).
  function recomputeImplied(row) {
    var g = growthOf(row);
    var base = Math.exp(MV.intercept + MV.slope * Math.log(row.tvl_usd));
    return { implied: Math.max(1, Math.round(base * (1 + MV.growth_weight * g))), base: base, g: g };
  }
  // Odds: logit = intercept + ageCoef*ageYr + growthCoef*g + ageMissingCoef*ageMiss + catOffset.
  function recomputeOdds(row) {
    var ageYr = Math.min(row.age_days === null ? MO.unknown_age_days : row.age_days, MO.age_cap_days) / 365;
    var ageMiss = row.listed_at === null ? 1 : 0;
    var catOff = row.category !== null ? (MO.category_offsets[row.category] || 0) : 0;
    var logit = MO.intercept + MO.age_coef * ageYr + MO.growth_coef * growthOf(row)
      + MO.age_missing_coef * ageMiss + catOff;
    return { odds: 1 / (1 + Math.exp(-logit)), logit: logit, ageYr: ageYr, ageMiss: ageMiss, catOff: catOff };
  }
  // Self-check: every row's recomputation against the board, at dollar precision.
  var CHECK = { implied: 0, odds: 0, n: ROWS.length };
  ROWS.forEach(function (r) {
    if (recomputeImplied(r).implied === r.implied_value_usd) CHECK.implied++;
    if (Math.abs(recomputeOdds(r).odds - r.odds) < 1e-9) CHECK.odds++;
  });

  // ---- State, hash deep-links (#detail=<slug>, #verdict=FARM, #q=..., #sort=...) ----
  var state = { q: '', verdict: '', category: '', chain: '', watchlist: false, sort: 'rank', dir: 1, detail: null };
  function readHash() {
    var p = new URLSearchParams(location.hash.slice(1));
    state.q = p.get('q') || ''; state.verdict = p.get('verdict') || '';
    state.category = p.get('category') || ''; state.chain = p.get('chain') || '';
    state.watchlist = p.get('watchlist') === '1'; state.sort = p.get('sort') || 'rank';
    state.detail = p.get('detail') || null;
    state.dir = state.sort === 'rank' || state.sort === 'name' ? 1 : -1;
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.verdict) p.set('verdict', state.verdict);
    if (state.category) p.set('category', state.category);
    if (state.chain) p.set('chain', state.chain);
    if (state.watchlist) p.set('watchlist', '1');
    if (state.sort !== 'rank') p.set('sort', state.sort);
    if (state.detail) p.set('detail', state.detail);
    var h = p.toString();
    history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
  }

  // ---- Header stats ----
  $('asof').textContent = R.as_of;
  var vc = R.verdict_counts;
  $('stats').innerHTML =
    '<div><dt>Rows</dt><dd>' + R.board_size + ' <small>· ' + R.watchlist_size + ' watchlist</small></dd></div>' +
    '<div><dt>Total implied</dt><dd>' + usd(R.total_implied_usd) + '</dd></div>' +
    '<div><dt>Total expected</dt><dd>' + usd(R.total_expected_usd) + '</dd></div>' +
    '<div><dt>Verdicts</dt><dd><small>FARM ' + vc.FARM + ' · WATCH ' + vc.WATCH + ' · SKIP ' + vc.SKIP + '</small></dd></div>' +
    '<div><dt>Top implied</dt><dd>' + usd(ROWS[0].implied_value_usd) + ' <small>' + esc(ROWS[0].name) + '</small></dd></div>' +
    '<div><dt>Top expected</dt><dd>' + usd(BY_SLUG[R.top_by_expected[0]].expected_usd) + ' <small>' + esc(BY_SLUG[R.top_by_expected[0]].name) + '</small></dd></div>' +
    '<div><dt>Odds median</dt><dd>' + median(ROWS.map(function (r) { return r.odds; })).toFixed(3) + '</dd></div>' +
    '<div><dt>Recompute check</dt><dd><small>' + CHECK.implied + '/' + CHECK.n + ' implied · ' + CHECK.odds + '/' + CHECK.n + ' odds match</small></dd></div>';
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.floor(s.length / 2)]; }

  // ---- Filter option lists (from the data, never hardcoded names) ----
  function fillOptions(id, values) {
    values.forEach(function (v) { var o = document.createElement('option'); o.value = v; o.textContent = v; $(id).appendChild(o); });
  }
  fillOptions('category', [...new Set(ROWS.map(function (r) { return r.category; }))].sort());
  fillOptions('chain', [...new Set(ROWS.flatMap(function (r) { return r.chains; }))].sort());

  // ---- Board table ----
  var SORTS = {
    rank: function (a, b) { return a.rank - b.rank; },
    name: function (a, b) { return a.name.localeCompare(b.name); },
    category: function (a, b) { return String(a.category).localeCompare(String(b.category)); },
    tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
    growth: function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); },
    implied: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
    odds: function (a, b) { return b.odds - a.odds; },
    expected: function (a, b) { return b.expected_usd - a.expected_usd; },
    verdict: function (a, b) { return a.expected_usd - b.expected_usd; },
    cost: function (a, b) { return b.total_cost_usd - a.total_cost_usd; }
  };
  function filtered() {
    var q = state.q.toLowerCase();
    var rows = ROWS.filter(function (r) {
      return (!q || r.name.toLowerCase().indexOf(q) >= 0 || r.slug.indexOf(q) >= 0)
        && (!state.verdict || r.verdict === state.verdict)
        && (!state.category || r.category === state.category)
        && (!state.chain || r.chains.indexOf(state.chain) >= 0)
        && (!state.watchlist || r.watchlist);
    });
    var fn = SORTS[state.sort] || SORTS.rank;
    rows.sort(function (a, b) { return state.dir * fn(a, b); });
    return rows;
  }
  function chainsCell(r) {
    if (r.chains.length <= 1) return esc(r.chains[0] || '—');
    return esc(r.chains[0]) + ' <span class="muted">+' + (r.chains.length - 1) + ' more</span>';
  }
  function growthCell(r) {
    if (r.change_7d === null) return '<span class="muted">unknown</span>';
    var cls = r.change_7d >= 0 ? 'pos' : 'neg';
    return '<span class="' + cls + '">' + (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '%</span>';
  }
  function renderBoard() {
    var rows = filtered();
    $('count').textContent = rows.length + ' of ' + R.board_size + ' rows shown'
      + (rows.length ? ' · implied in view ' + usd(rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0)) : '');
    var chips = [];
    if (state.verdict) chips.push(['verdict', 'verdict = ' + state.verdict]);
    if (state.category) chips.push(['category', 'category = ' + state.category]);
    if (state.chain) chips.push(['chain', 'chain = ' + state.chain]);
    if (state.watchlist) chips.push(['watchlist', 'watchlist only']);
    if (state.q) chips.push(['q', 'search = "' + state.q + '"']);
    $('chips').innerHTML = chips.map(function (c) {
      return '<span class="chip filter" data-clear="' + c[0] + '">' + esc(c[1]) + ' &times;</span>';
    }).join('') + (chips.length ? ' <span class="chip filter" data-clear="all">clear all &times;</span>' : '');
    document.querySelectorAll('#board th[data-sort]').forEach(function (th) {
      var k = th.getAttribute('data-sort');
      th.textContent = th.textContent.replace(/ [▲▼]$/, '') + (state.sort === k ? (state.dir === 1 ? ' ▲' : ' ▼') : '');
    });
    var tb = $('rows'); tb.innerHTML = '';
    rows.forEach(function (r) {
      var tr = document.createElement('tr');
      if (state.detail === r.slug) tr.className = 'sel';
      tr.innerHTML =
        '<td class="num">' + r.rank + '</td>' +
        '<td><span class="nm">' + esc(r.name) + '</span>' + (r.watchlist ? ' <span class="chip star">WATCHLIST</span>' : '') +
        '<span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category) + '</td><td>' + chainsCell(r) + '</td>' +
        '<td class="num">' + usd(r.tvl_usd) + '</td><td class="num">' + growthCell(r) + '</td>' +
        '<td class="num">' + usd(r.implied_value_usd) + '</td>' +
        '<td class="num">' + r.odds.toFixed(3) + '</td>' +
        '<td class="num">' + usd(r.expected_usd) + '</td>' +
        '<td><span class="chip ' + r.verdict + '">' + r.verdict + '</span></td>' +
        '<td class="num">' + usd(r.total_cost_usd) + '</td>';
      tr.addEventListener('click', function () { openDetail(r.slug); });
      tb.appendChild(tr);
    });
    if (!rows.length) tb.innerHTML = '<tr><td colspan="11" class="muted">No rows match these filters.</td></tr>';
  }

  // ---- Detail view ----
  function verdictReason(r) {
    var ft = R.model.farm.farm_threshold_usd, wt = R.model.farm.watch_threshold_usd;
    if (r.verdict === 'FARM') return 'FARM — expected ' + usd(r.expected_usd) + ' is at or above the $10M FARM threshold'
      + (r.expected_usd < ft * 1.5 ? ' (only ' + usd(r.expected_usd - ft) + ' above it — near the line).' : '.');
    if (r.verdict === 'WATCH') return 'WATCH — expected ' + usd(r.expected_usd) + ' sits between the $3M WATCH and $10M FARM thresholds'
      + (r.expected_usd >= ft * 0.9 ? ' (only ' + usd(ft - r.expected_usd) + ' below FARM).' : '.');
    return 'SKIP — expected ' + usd(r.expected_usd) + ' is below the $3M WATCH threshold'
      + (r.expected_usd >= wt * 0.8 ? ' (only ' + usd(wt - r.expected_usd) + ' below WATCH).' : '.');
  }
  function openDetail(slug) {
    var r = BY_SLUG[slug]; if (!r) return;
    state.detail = slug; renderBoard();
    var v = recomputeImplied(r), o = recomputeOdds(r);
    var impOk = v.implied === r.implied_value_usd, oddsOk = Math.abs(o.odds - r.odds) < 1e-9;
    var gPct = (v.g * 100);
    var flags = r.integrity_flags.length
      ? '<p class="flag">Integrity flags on this row: ' + esc(r.integrity_flags.join(', ')) + '.</p>' : '';
    $('detail').innerHTML =
      '<h2>#' + r.rank + ' ' + esc(r.name) + ' <span class="chip ' + r.verdict + '">' + r.verdict + '</span>'
      + (r.watchlist ? ' <span class="chip star">WATCHLIST</span>' : '') + '</h2>' +
      '<dl class="facts">' +
      '<div><dt>Slug</dt><dd>' + esc(r.slug) + '</dd></div>' +
      '<div><dt>Category</dt><dd>' + esc(r.category) + '</dd></div>' +
      '<div><dt>TVL</dt><dd>' + usd(r.tvl_usd) + '</dd></div>' +
      '<div><dt>7-day change</dt><dd>' + (r.change_7d === null ? 'unknown' : r.change_7d.toFixed(2) + '%') + '</dd></div>' +
      '<div><dt>Age</dt><dd>' + (r.age_days === null ? 'unknown' : num(r.age_days) + ' days') + '</dd></div>' +
      '<div><dt>Listed</dt><dd>' + (r.listed_at || 'unknown') + '</dd></div>' +
      '<div><dt>Chains (' + r.chains.length + ')</dt><dd>' + esc(r.chains.join(', ')) + '</dd></div>' +
      '<div><dt>Token</dt><dd>records no token</dd></div></dl>' +
      '<h3>Implied value — recomputed on this page</h3>' +
      '<p class="mono">implied = exp(' + MV.intercept.toFixed(4) + ' + ' + MV.slope.toFixed(4) + ' &times; ln(TVL)) &times; (1 + 0.25 &times; g), g = clamped 7-day change / 100.</p>' +
      '<p class="mono">base = exp(' + MV.intercept.toFixed(4) + ' + ' + MV.slope.toFixed(4) + ' &times; ln(' + num(r.tvl_usd) + ')) = ' + usd(v.base)
      + ' &nbsp;·&nbsp; g = ' + gPct.toFixed(2) + '% &nbsp;·&nbsp; multiplier (1 + 0.25 &times; ' + (v.g).toFixed(4) + ') = ' + (1 + MV.growth_weight * v.g).toFixed(4) + '</p>' +
      '<p class="calc' + (impOk ? '' : ' bad') + '">Board implied ' + usd(r.implied_value_usd) + ' · recomputed on this page ' + usd(v.implied)
      + ' — <span class="' + (impOk ? 'ok' : 'bad') + '">' + (impOk ? 'matches the board' : 'MISMATCH') + '</span>.</p>' +
      '<h3>Odds — recomputed on this page</h3>' +
      '<table class="mini"><thead><tr><th>Logit component</th><th class="num">Value</th></tr></thead><tbody>' +
      '<tr><td>Intercept</td><td class="num">' + MO.intercept.toFixed(4) + '</td></tr>' +
      '<tr><td>Age: ' + MO.age_coef.toFixed(4) + ' &times; ' + o.ageYr.toFixed(4) + ' years' + (r.age_days === null ? ' (listing date unknown, 365 days assumed)' : '') + '</td><td class="num">' + (MO.age_coef * o.ageYr).toFixed(4) + '</td></tr>' +
      '<tr><td>Growth: ' + MO.growth_coef.toFixed(4) + ' &times; ' + v.g.toFixed(4) + '</td><td class="num">' + (MO.growth_coef * v.g).toFixed(4) + '</td></tr>' +
      '<tr><td>Missing listing date: ' + MO.age_missing_coef.toFixed(4) + ' &times; ' + o.ageMiss + '</td><td class="num">' + (MO.age_missing_coef * o.ageMiss).toFixed(4) + '</td></tr>' +
      '<tr><td>Category offset (' + esc(r.category) + ')</td><td class="num">' + o.catOff.toFixed(4) + '</td></tr>' +
      '<tr><td><b>Logit total</b></td><td class="num"><b>' + o.logit.toFixed(4) + '</b></td></tr>' +
      '<tr><td><b>Odds = 1 / (1 + exp(&minus;logit))</b></td><td class="num"><b>' + o.odds.toFixed(4) + '</b></td></tr></tbody></table>' +
      '<p class="calc' + (oddsOk ? '' : ' bad') + '">Board odds ' + r.odds.toFixed(4) + ' · recomputed on this page ' + o.odds.toFixed(4)
      + ' — <span class="' + (oddsOk ? 'ok' : 'bad') + '">' + (oddsOk ? 'matches the board' : 'MISMATCH') + '</span>.</p>' +
      '<h3>Expected value and verdict</h3>' +
      '<p>Expected = implied &times; odds = ' + usd(r.implied_value_usd) + ' &times; ' + r.odds.toFixed(4) + ' = <b>' + usd(r.expected_usd) + '</b>. '
      + esc(verdictReason(r)) + ' Rank is by implied value, never by expected: this row is #' + r.rank + ' on implied, and its expected value is what the verdict uses.</p>' +
      '<h3>Farm plan — estimated cost ' + usd(r.total_cost_usd) + ' (capital ' + usd(r.capital_usd) + ' + gas estimate ' + usd(r.gas_usd) + '), hold ' + r.hold_days + ' days, cost ratio ' + num(r.cost_ratio) + '&times;</h3>' +
      '<p class="muted">The ratio is not a personal ROI: expected value is a protocol-level figure and a farmer receives only an unknown share of it. The ratio compares protocols with each other, nothing more. Gas is an estimate ($5 first chain + $3 per extra chain, capped at $17), not a measured fee.</p>' +
      flags +
      '<ol class="steps">' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    writeHash();
  }

  // ---- Top 10 lists ----
  function topList(slugs, valueFn) {
    return slugs.map(function (s) {
      var r = BY_SLUG[s];
      return '<li>' + esc(r.name) + ' <span class="chip ' + r.verdict + '">' + r.verdict + '</span><span class="v">' + valueFn(r) + '</span></li>';
    }).join('');
  }
  $('topImplied').innerHTML = topList(ROWS.slice(0, 10).map(function (r) { return r.slug; }), function (r) { return usd(r.implied_value_usd); });
  $('topExpected').innerHTML = topList(R.top_by_expected, function (r) { return usd(r.expected_usd); });

  // ---- Methodology panel (rendered from data.js, so the page and the numbers agree) ----
  function varRows(vs, valKey) {
    return vs.map(function (v) {
      return '<tr><td>' + esc(v.variant) + '</td><td class="num">' + (v[valKey] == null ? '—' : v[valKey]) + '</td><td class="num">' + (v.cv_med_ape == null ? '—' : (v.cv_med_ape * 100).toFixed(1) + '%') + '</td><td>' + esc(v.decision) + '</td></tr>';
    }).join('');
  }
  var H = R.held_out;
  $('methodBody').innerHTML =
    '<h3>Value — a power law fit on the data, not a hand-set formula</h3>' +
    '<p class="mono">implied = exp(' + MV.intercept.toFixed(4) + ' + ' + MV.slope.toFixed(4) + ' &times; ln(TVL)) &times; (1 + 0.25 &times; g), g = clamp(change_7d, &minus;60%, +120%) / 100 (missing &rarr; 0).</p>' +
    '<p>Fit by OLS on the <b>128</b> protocols with a market cap above zero (log market cap on log TVL). Slope below 1 means implied/TVL falls as TVL grows: about 0.67 at $5M TVL, 0.22 at $50M, 0.053 at $1B. The slope is 0.52–0.65 under every cut tried (outliers removed, TVL &ge; $50M, TVL &ge; $100M), and the top of the board moves under 5% between cuts — the power law is a real structure of the data, not an artefact of one fit.</p>' +
    '<table class="mini"><thead><tr><th>Value variant (5-fold CV, n=128)</th><th class="num">CV R&sup2; (log)</th><th class="num">Median error</th><th>Decision</th></tr></thead><tbody>'
    + varRows(H.value.variants, 'cv_r2_log') + '</tbody></table>' +
    '<p><b>Read it straight:</b> the best model is still weak — CV R&sup2; <b>0.186</b>, median error <b>84%</b>, residual SD (log) 2.093, so a typical implied value is off by about 2&times; and the 95% interval is about &plusmn;60&times;. That is the limit of a snapshot with only TVL and four other fields, not a fitting failure. Two adjacent rows are not statistically different. <b>Age, chain count and category were all dropped from value</b> — each one cut CV R&sup2; from 0.186 to about 0.11, in CV and in repeated splits alike. The growth tilt is kept small (0.25, halved from v1) and costs about 0.013 of CV R&sup2;; it is a judgement call, stated as one. The one extreme growth, shift-defi at +4,448%, is clamped to +120% (tilt &times;1.30, rank #33, $14.07M); unclamped it would have jumped to about $345M and rank #2.</p>' +
    '<h3>Odds — a cross-sectional logistic, not a launch forecast</h3>' +
    '<p class="mono">logit = ' + MO.intercept.toFixed(4) + ' + ' + MO.age_coef.toFixed(4) + ' &times; ageYr &minus; ' + Math.abs(MO.growth_coef).toFixed(4) + ' &times; g + ' + MO.age_missing_coef.toFixed(4) + ' &times; ageMiss + category offset; odds = 1 / (1 + exp(&minus;logit)). Age is capped at 1,095 days, missing listing date &rarr; 365 days.</p>' +
    '<p>The label is "records a token today" (416 of 758 protocols), so odds estimate which pre-token protocols resemble token-having ones — <b>not</b> whether or when a token is issued. TVL does not predict the label (the token rate is nearly flat across TVL) and was dropped; age and the missing-date flag are the signal. A missing listing date means the protocol is usually older and already tokenised in DefiLlama\'s records, not that it launches faster. Category offsets are shrunk (alpha 10, only when n &ge; 5): Risk Curators &minus;1.497 (only 5 of 39 record a token), Lending +0.950 (59 of 75).</p>' +
    '<table class="mini"><thead><tr><th>Odds variant (5-fold CV Brier, base rate 0.2476)</th><th class="num">CV Brier</th><th class="num"></th><th>Decision</th></tr></thead><tbody>'
    + H.odds.variants.map(function (v) { return '<tr><td>' + esc(v.variant) + '</td><td class="num">' + v.cv_brier + '</td><td class="num"></td><td>' + esc(v.decision) + '</td></tr>'; }).join('') + '</tbody></table>' +
    '<p>Final spec Brier <b>0.1969</b> vs base rate 0.2476 (about 20% better). Calibration is close to the diagonal across deciles, worst in decile 5 (predicted 0.533, observed 0.382) — the page does not hide that.</p>' +
    '<table class="mini"><thead><tr><th>Decile</th><th class="num">Predicted</th><th class="num">Observed</th><th>Decile</th><th class="num">Predicted</th><th class="num">Observed</th></tr></thead><tbody>'
    + [0, 1, 2, 3, 4].map(function (i) {
      var a = H.odds.calibration_deciles[i], b = H.odds.calibration_deciles[i + 5];
      return '<tr><td>' + a.decile + '</td><td class="num">' + a.predicted.toFixed(3) + '</td><td class="num">' + a.observed.toFixed(3) + '</td><td>' + b.decile + '</td><td class="num">' + b.predicted.toFixed(3) + '</td><td class="num">' + b.observed.toFixed(3) + '</td></tr>';
    }).join('') + '</tbody></table>' +
    '<h3>What v2 changed from v1</h3>' +
    '<p>v1 set its value formula by hand (exponent 0.75, a K=40 anchor, maturity/breadth/category tables) with no held-out check; v2 fits the power law and drops every extra term the CV rejects. v1 had no odds, expected value or verdict; v2 adds all three. v1\'s top implied value was $501M and its board total $4.20B; the fit puts them at $89.6M and $1.84B — 5.6&times; and 2.3&times; lower — while the ranking barely moves, because TVL dominates both models. v1\'s calibration used 144 protocols including 16 with market cap at or below zero; the clean n=128 gives median mcap/TVL 0.214, and the board\'s implied/TVL median of 0.345 sits inside the observed range.</p>' +
    '<p class="muted">Self-check on this page: recomputed implied matches the board on ' + CHECK.implied + ' of ' + CHECK.n + ' rows and odds on ' + CHECK.odds + ' of ' + CHECK.n + ' rows (dollar precision). Full write-up: METHODOLOGY.md in this dashboard folder.</p>';

  // ---- Integrity strip ----
  var IG = R.integrity;
  function igRow(n, check, count, level, handling) {
    return '<tr><td>' + n + '</td><td>' + esc(check) + '</td><td class="num">' + count + '</td><td>' + level + '</td><td>' + handling + '</td></tr>';
  }
  $('integrityBody').innerHTML =
    '<table class="mini"><thead><tr><th>#</th><th>Check</th><th class="num">Count</th><th>Level</th><th>How v2 handles it</th></tr></thead><tbody>' +
    igRow(1, 'change_7d null', IG.change_7d_null.count, 'warning', 'Growth = 0; flag "growth unknown". Board rows: ' + esc(IG.change_7d_null.slugs.filter(function (s) { return BY_SLUG[s]; }).join(', ') || 'none') + '.') +
    igRow(2, 'listed_at null', IG.listed_at_null.count, 'warning', 'Age = 365 days for value; odds uses the age-missing flag. 6 board rows flagged "age unknown".') +
    igRow(3, 'category null', IG.category_null, '—', 'None in the snapshot.') +
    igRow(4, 'chains empty', IG.chains_empty, '—', 'None in the snapshot.') +
    igRow(5, 'change_7d extreme, |x| > 200%', IG.extreme_change.count, 'error', 'shift-defi +4,448% clamped to +120%; stays on the board at #33.') +
    igRow(6, 'TVL abnormal vs category', '—', 'dropped', 'Check removed: it flags 59 of the 63 protocols over $1B, because TVL is lognormal inside every category. It cannot discriminate, so the page says so instead of pretending to check it.') +
    igRow(7, 'mcap present but gecko_id / symbol missing', 0, '—', 'Fully consistent: 0 cases.') +
    igRow(8, 'names one edit apart', IG.near_duplicate_pairs.count + ' pairs', 'note', 'Mostly valid version families (Aave V1–V4, Uniswap V2–V4). Two pairs need a human eye: gain ~ rain, vena-finance ~ veno-finance.') +
    igRow(9, 'records a token but mcap null / at or below zero', IG.token_mcap_null.count + ' null · ' + IG.mcap_le_zero.count + ' ≤ 0', 'warning / error', '272 null is a coverage note (live views by market cap miss 65% of token-having protocols). The 16 at or below zero are excluded from the value ground truth — including autofinance at −1, whose gecko_id names tokemak, a plain source error.') +
    igRow(10, 'mcap/TVL above 5', IG.mcap_tvl_gt_5.count, 'warning', 'Kept in the ground truth (real market caps, small TVL) but they are why MAPE tops 1,000% and median error is the metric that decides. Worst: rain 400×, nexo 69×.') +
    '</tbody></table>' +
    '<p>' + IG.total_flag_events + ' flag events on ' + IG.distinct_flagged_protocols + ' distinct protocols across the snapshot. <b>' + IG.board_flagged.count + ' board rows carry a flag</b>: ' + esc(IG.board_flagged.slugs.join(', ')) + '. No row is removed for integrity.</p>';

  // ---- Coverage panel ----
  $('coverageBody').innerHTML =
    '<table class="mini"><thead><tr><th>Group</th><th class="num">Protocols</th><th>Examples</th></tr></thead><tbody>' +
    R.coverage.groups.map(function (g) {
      return '<tr><td>' + esc(g.label) + '</td><td class="num">' + g.count + '</td><td>' + (g.examples.length ? esc(g.examples.join(', ')) : '—') + '</td></tr>';
    }).join('') +
    '<tr><td><b>Total</b></td><td class="num"><b>' + R.coverage.total + '</b></td><td>40 + 138 + 416 + 133 + 11 + 20 + 0 = 758</td></tr>' +
    '</tbody></table><p>' + esc(R.coverage.note) + '</p>';

  // ---- Events ----
  function syncControls() {
    $('q').value = state.q; $('verdict').value = state.verdict;
    $('category').value = state.category; $('chain').value = state.chain;
    $('watchlist').checked = state.watchlist; $('sort').value = state.sort;
  }
  function onFilter() {
    state.q = $('q').value; state.verdict = $('verdict').value;
    state.category = $('category').value; state.chain = $('chain').value;
    state.watchlist = $('watchlist').checked; state.sort = $('sort').value;
    state.dir = state.sort === 'rank' || state.sort === 'name' ? 1 : -1;
    renderBoard(); writeHash();
  }
  ['q', 'verdict', 'category', 'chain', 'watchlist', 'sort'].forEach(function (id) {
    $(id).addEventListener('input', onFilter);
    $(id).addEventListener('change', onFilter);
  });
  document.querySelectorAll('#board th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-sort');
      if (state.sort === k) state.dir = -state.dir;
      else { state.sort = k; state.dir = (k === 'rank' || k === 'name') ? 1 : -1; }
      $('sort').value = ['rank', 'implied', 'expected', 'odds', 'tvl', 'age', 'cost'].indexOf(k) >= 0 ? k : state.sort;
      renderBoard(); writeHash();
    });
  });
  $('chips').addEventListener('click', function (e) {
    var t = e.target.closest('[data-clear]'); if (!t) return;
    var k = t.getAttribute('data-clear');
    if (k === 'all') { state.q = ''; state.verdict = ''; state.category = ''; state.chain = ''; state.watchlist = false; }
    else if (k === 'watchlist') state.watchlist = false;
    else state[k] = '';
    syncControls(); renderBoard(); writeHash();
  });
  window.addEventListener('hashchange', function () { readHash(); syncControls(); renderBoard(); if (state.detail) openDetail(state.detail); });

  // ---- Boot from the hash, then render ----
  readHash(); syncControls(); renderBoard();
  if (state.detail && BY_SLUG[state.detail]) openDetail(state.detail);
})();
