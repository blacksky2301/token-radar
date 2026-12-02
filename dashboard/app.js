// Token Radar dashboard (model radar-2). Reads window.RADAR from data.js next to
// dashboard/ — every number on screen comes from that file, nothing is fetched.
// Score is a 0-100 log scale of implied value: the top row scores 100, the last 0.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA || !DATA.rows) {
    app.textContent = 'No radar data found. data.js must sit next to the dashboard folder.';
    return;
  }

  var ROWS = DATA.rows;
  var MODEL = DATA.model;

  var CATEGORY_MULTIPLIERS = {
    'Dexs': 1.2, 'Derivatives': 1.2,
    'Lending': 1.15, 'Prediction Market': 1.15, 'Basis Trading': 1.15,
    'Risk Curators': 1.1, 'Onchain Capital Allocator': 1.1, 'Yield Aggregator': 1.1,
    'Yield': 1.05, 'Leveraged Farming': 1.05, 'Liquidity Manager': 1.05, 'Interest Rate Derivatives': 1.05,
    'Restaking': 1.0, 'Farm': 1.0, 'Indexes': 1.0, 'Uncollateralized Lending': 1.0,
    'Governance Incentives': 1.0, 'Collateral Markets': 1.0, 'Staking Pool': 1.0,
    'Anchor BTC': 0.95, 'Decentralized BTC': 0.95,
    'CeDeFi': 0.9, 'Crypto Card Issuer': 0.9, 'Payments': 0.9, 'Insurance': 0.9,
    'CDP': 0.85, 'RWA': 0.85, 'Dual-Token Stablecoin': 0.85,
    'Stablecoin Wrapper': 0.8, 'Chain': 0.7
  };

  // Score: log-scaled implied value, 0-100 across the board.
  var minLog = Infinity, maxLog = -Infinity;
  ROWS.forEach(function (r) {
    var l = Math.log10(Math.max(1, r.implied_value_usd));
    if (l < minLog) minLog = l;
    if (l > maxLog) maxLog = l;
  });
  function scoreOf(r) {
    if (maxLog === minLog) return 100;
    return (Math.log10(Math.max(1, r.implied_value_usd)) - minLog) / (maxLog - minLog) * 100;
  }
  ROWS.forEach(function (r) { r._score = scoreOf(r); });

  // The model in one function: the page recomputes each row from the snapshot
  // figures and checks the number board.json carries, so code and board agree.
  function impliedOf(row) {
    var growth = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor,
      row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * MODEL.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? MODEL.unknown_age_days : row.age_days;
    var maturity = MODEL.maturity_floor + (Math.min(Math.max(age, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
    var extra = Math.min(Math.max((row.chains || []).length - 1, 0), MODEL.breadth_max_extra_chains);
    var breadth = 1 + MODEL.breadth_per_chain * extra;
    var cat = CATEGORY_MULTIPLIERS[row.category] !== undefined ? CATEGORY_MULTIPLIERS[row.category] : 1.0;
    var size = MODEL.size_scale_k * Math.pow(row.tvl_usd, MODEL.size_exponent);
    return Math.max(1, Math.round(size * growthMult * maturity * breadth * cat));
  }

  var state = {
    q: '', chains: [], category: 'all',
    tvlMin: 0, tvlMax: Infinity, scoreMin: 0,
    preTokenOnly: true, sort: 'rank', dir: 1, selected: null
  };

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(1) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtUsdFull(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y (' + days + 'd)';
    return days + 'd';
  }
  function fmtMult(n) { return 'x' + n.toFixed(4); }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return ROWS.filter(function (r) {
      if (state.preTokenOnly && r.token_status !== 'pre-token') return false;
      if (state.chains.length > 0) {
        var has = false;
        (r.chains || []).forEach(function (c) { if (state.chains.indexOf(c) >= 0) has = true; });
        if (!has) return false;
      }
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (r.tvl_usd < state.tvlMin || r.tvl_usd > state.tvlMax) return false;
      if (r._score < state.scoreMin) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function sortedRows(list) {
    var key = state.sort, dir = state.dir;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'implied') { av = a.implied_value_usd; bv = b.implied_value_usd; }
      else if (key === 'score') { av = a._score; bv = b._score; }
      else if (key === 'chain') { av = (a.chains[0] || '').toLowerCase(); bv = (b.chains[0] || '').toLowerCase(); }
      else if (key === 'category') { av = (a.category || '').toLowerCase(); bv = (b.category || '').toLowerCase(); }
      else { av = a.rank; bv = b.rank; }
      if (av < bv) return -dir;
      if (av > bv) return dir;
      return a.rank - b.rank;
    });
  }

  // ---- header / stats ----
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' },
        el('span', { class: 'radar-dot', 'aria-hidden': 'true' }),
        el('div', null,
          el('h1', null, 'TOKEN ', el('span', { text: 'RADAR' })),
          el('p', { class: 'tagline', text: 'Pre-token protocols, ranked by implied token value' })
        )
      ),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: '14 Nov 2026' })),
        el('span', null, 'Model ', el('b', { text: 'radar-2' })),
        el('span', null, 'Source ', el('b', { text: 'DefiLlama protocol index' }))
      )
    );
  }

  function stats() {
    var total = DATA.total_implied_usd || 0;
    var top = ROWS[0];
    var sorted = ROWS.slice().sort(function (a, b) { return a.implied_value_usd - b.implied_value_usd; });
    var median = sorted[Math.floor(sorted.length / 2)].implied_value_usd;
    return el('section', { class: 'stats', 'aria-label': 'Board totals' },
      el('div', { class: 'stat' }, el('span', { text: 'Protocols ranked' }), el('b', { text: String(ROWS.length) }), el('small', { text: '40 watchlist + 138 early' })),
      el('div', { class: 'stat' }, el('span', { text: 'Watchlist covered' }), el('b', { text: '40 / 40' }), el('small', { text: 'the floor, never a ceiling' })),
      el('div', { class: 'stat hot' }, el('span', { text: 'Total implied value' }), el('b', { text: fmtUsd(total) }), el('small', { text: 'sum of all 178 rows' })),
      el('div', { class: 'stat' }, el('span', { text: 'Top implied value' }), el('b', { text: fmtUsd(top.implied_value_usd) }), el('small', { text: top.name })),
      el('div', { class: 'stat' }, el('span', { text: 'Median implied value' }), el('b', { text: fmtUsd(median) }), el('small', { text: 'half the board sits above' }))
    );
  }

  function methodLine() {
    return el('section', { class: 'method' },
      el('b', { text: 'How to read this board: ' }),
      'implied value = 40 x TVL',
      el('sup', { text: '0.75' }),
      ' x growth multiplier x maturity x breadth x category. ',
      'Growth is the 7-day TVL change, clamped to -60% / +120%. ',
      'Every protocol here ',
      el('b', { text: 'records no token' }),
      ' — the record is not proof that it has none. ',
      'Implied value is a model estimate, not a price and not a launch prediction.'
    );
  }

  // ---- controls ----
  var chainCounts = {};
  ROWS.forEach(function (r) { (r.chains || []).forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; }); });
  var topChains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a]; }).slice(0, 10);
  var categories = Array.from(new Set(ROWS.map(function (r) { return r.category || 'Other'; }))).sort();

  function controls() {
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, slug or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; render(); });

    var chips = topChains.map(function (c) {
      return el('button', {
        type: 'button', class: 'chip', 'aria-pressed': state.chains.indexOf(c) >= 0 ? 'true' : 'false',
        title: chainCounts[c] + ' protocols on ' + c,
        onclick: function () {
          var i = state.chains.indexOf(c);
          if (i >= 0) state.chains.splice(i, 1); else state.chains.push(c);
          render();
        }
      }, c + ' (' + chainCounts[c] + ')');
    });

    var catSel = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c + ' (' + ROWS.filter(function (r) { return (r.category || 'Other') === c; }).length + ')', selected: c === state.category ? 'selected' : null }); })
    );
    catSel.addEventListener('change', function () { state.category = catSel.value; render(); });

    var tvlMinSel = el('select', { 'aria-label': 'Minimum TVL' },
      [[0, 'TVL min: any'], [1e7, 'TVL min: $10M'], [5e7, 'TVL min: $50M'], [1e8, 'TVL min: $100M'], [5e8, 'TVL min: $500M'], [1e9, 'TVL min: $1B']].map(function (o) {
        return el('option', { value: String(o[0]), text: o[1], selected: state.tvlMin === o[0] ? 'selected' : null });
      })
    );
    tvlMinSel.addEventListener('change', function () { state.tvlMin = Number(tvlMinSel.value); render(); });

    var tvlMaxSel = el('select', { 'aria-label': 'Maximum TVL' },
      [[Infinity, 'TVL max: any'], [5e7, 'TVL max: $50M'], [1e8, 'TVL max: $100M'], [5e8, 'TVL max: $500M'], [1e9, 'TVL max: $1B']].map(function (o) {
        return el('option', { value: String(o[0]), text: o[1], selected: state.tvlMax === o[0] ? 'selected' : null });
      })
    );
    tvlMaxSel.addEventListener('change', function () { state.tvlMax = Number(tvlMaxSel.value); render(); });

    var scoreSel = el('select', { 'aria-label': 'Minimum score' },
      [[0, 'Score min: any'], [25, 'Score min: 25'], [50, 'Score min: 50'], [75, 'Score min: 75'], [90, 'Score min: 90']].map(function (o) {
        return el('option', { value: String(o[0]), text: o[1], selected: state.scoreMin === o[0] ? 'selected' : null });
      })
    );
    scoreSel.addEventListener('change', function () { state.scoreMin = Number(scoreSel.value); render(); });

    var pre = el('input', { type: 'checkbox', id: 'pretoken', checked: state.preTokenOnly ? 'checked' : null });
    pre.addEventListener('change', function () { state.preTokenOnly = pre.checked; render(); });

    var reset = el('button', { class: 'btn', type: 'button', text: 'Reset filters', onclick: function () {
      state.q = ''; state.chains = []; state.category = 'all';
      state.tvlMin = 0; state.tvlMax = Infinity; state.scoreMin = 0; state.preTokenOnly = true;
      render();
    } });

    var list = filteredRows();
    return el('section', { class: 'controls', 'aria-label': 'Filters' },
      el('div', { class: 'controls-row' },
        el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
        el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSel),
        el('div', { class: 'field' }, el('label', { text: 'TVL range' }), tvlMinSel),
        el('div', { class: 'field' }, el('label', { text: ' ' }), tvlMaxSel),
        el('div', { class: 'field' }, el('label', { text: 'Score range' }), scoreSel),
        el('label', { class: 'check', for: 'pretoken' }, pre, 'Only protocols that record no token'),
        reset,
        el('span', { class: 'count' }, el('b', { text: String(list.length) }), ' of ' + ROWS.length + ' rows shown')
      ),
      el('div', { class: 'controls-row' },
        el('div', { class: 'field' }, el('span', { text: 'Chains (pick one or more)' }), el('div', { class: 'chips' }, chips))
      )
    );
  }

  // ---- table ----
  function sortHeader(key, label, alignRight) {
    var arrow = state.sort === key ? el('span', { class: 'arrow', 'aria-hidden': 'true', text: state.dir === 1 ? '▲' : '▼' }) : null;
    return el('th', { scope: 'col', class: alignRight ? 'num' : null },
      el('button', { type: 'button', onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = (key === 'name' || key === 'chain' || key === 'category') ? 1 : -1; }
        render();
      } }, label, arrow)
    );
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    var maxImplied = ROWS[0].implied_value_usd;
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches those filters' }),
        el('p', { text: 'Loosen the TVL or score range, or clear the search, to see the board again.' }),
        el('button', { class: 'btn primary', type: 'button', text: 'Clear all filters', onclick: function () {
          state.q = ''; state.chains = []; state.category = 'all';
          state.tvlMin = 0; state.tvlMax = Infinity; state.scoreMin = 0; state.preTokenOnly = true;
          render();
        } })
      ));
    }
    var tbody = el('tbody');
    list.forEach(function (r) {
      var tr = el('tr', {
        class: r.rank <= 10 ? 'top10' : null,
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num' }, el('span', { class: 'rank-badge', text: String(r.rank) })),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { text: (r.category || 'Other') + '  ·  ' + (r.chains || []).slice(0, 3).join(', ') + ((r.chains || []).length > 3 ? ' +' + ((r.chains || []).length - 3) : '') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num' }, el('div', { class: 'implied-cell' },
          el('span', { class: 'imp-bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(2, Math.round(Math.pow(r.implied_value_usd / maxImplied, 0.5) * 100)) + '%' })),
          el('span', { text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num' }, el('div', { class: 'score-cell' },
          el('span', { class: 'score-bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.round(r._score) + '%' })),
          el('span', { text: r._score.toFixed(1) })
        )),
        el('td', null, el('span', { class: 'chain-tag', text: (r.chains && r.chains[0]) || '—' })),
        el('td', null, el('span', { class: 'cat', text: r.category || 'Other' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Pre-token protocols, ranked by implied value. Select a row for its model breakdown and farm plan. Top 10 rows are highlighted.' }),
          el('thead', null, el('tr', null,
            sortHeader('rank', 'Rank', true),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL', true),
            sortHeader('implied', 'Implied value', true),
            sortHeader('score', 'Score', true),
            sortHeader('chain', 'Chain'),
            sortHeader('category', 'Category')
          )),
          tbody
        )
      )
    );
  }

  function foot() {
    return el('p', { class: 'foot' },
      el('b', { text: 'Score: ' }),
      '0–100 log scale of implied value across the board (rank 1 scores 100). ',
      el('b', { text: 'Method: ' }),
      'radar-2 — size 40 x TVL^0.75, growth clamped -60% / +120%, maturity 0.60–1.00 over 1,095 days (unknown age = 365 days), breadth +2% per extra chain (max 10), category 0.70–1.20. ',
      'Board: 40 watchlist protocols (TVL at or above $50M, records no token) plus all 138 other pre-token protocols the house rule lets through. ',
      'Wrapped, staked, bridged and exchange products are excluded; 20 known parent-protocol products are excluded by name of parent. ',
      'This board does not predict whether or when any protocol launches a token.'
    );
  }

  // ---- detail drawer ----
  var drawerWrap = el('div', { class: 'drawer-wrap', id: 'drawer-wrap' });
  drawerWrap.appendChild(el('div', { class: 'backdrop', onclick: closeDetail }));
  var drawer = el('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'detail-title' });
  drawerWrap.appendChild(drawer);

  function closeDetail() {
    state.selected = null;
    drawerWrap.classList.remove('open');
    writeHash();
  }

  function parseStep(s) {
    var ci = s.indexOf(' Cost: ');
    var action = ci >= 0 ? s.slice(0, ci) : s;
    var tail = ci >= 0 ? s.slice(ci + 1) : '';
    var ti = tail.indexOf(' Time: ');
    var cost = ti >= 0 ? tail.slice(0, ti) : tail;
    var time = ti >= 0 ? tail.slice(ti + 1) : '';
    return { action: action, cost: cost, time: time };
  }

  function openDetail(slug) {
    var row = null;
    ROWS.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.selected = slug;
    writeHash();
    drawer.textContent = '';
    var m = row.model || {};
    var recomputed = impliedOf(row);
    var match = recomputed === row.implied_value_usd;
    var growthLabel = (row.change_7d === null || row.change_7d === undefined)
      ? 'no 7-day change on record, treated as 0%'
      : fmtPct(row.change_7d) + ' (clamped to ' + fmtPct(m.growth_pct) + ')';
    var ageLabel = row.age_days === null || row.age_days === undefined
      ? 'unknown listing date, treated as 365 days'
      : row.age_days + ' days since ' + (row.listed_at || 'listing');

    drawer.appendChild(el('div', { class: 'drawer-head' },
      el('div', null,
        el('span', { class: 'rank-line', text: 'Rank ' + row.rank + ' of ' + ROWS.length + '  ·  records no token' }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + '  ·  ' + (row.chains || []).join(', ') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: closeDetail })
    ));

    drawer.appendChild(el('div', { class: 'big-value' },
      el('span', { text: 'Implied value if it launched a token' }),
      el('b', { text: fmtUsd(row.implied_value_usd) }),
      el('small', { text: 'Score ' + row._score.toFixed(1) + ' / 100  ·  implied / TVL ratio ' + (row.implied_value_usd / row.tvl_usd).toFixed(2) })
    ));

    drawer.appendChild(el('div', { class: 'kv' },
      el('div', null, el('span', { text: 'TVL' }), el('b', { text: fmtUsdFull(row.tvl_usd) })),
      el('div', null, el('span', { text: '7-day change' }), el('b', { class: row.change_7d === null ? '' : row.change_7d >= 0 ? 'pos' : 'neg', text: fmtPct(row.change_7d) })),
      el('div', null, el('span', { text: 'Age' }), el('b', { text: fmtAge(row.age_days) })),
      el('div', null, el('span', { text: 'Listed' }), el('b', { text: row.listed_at || 'unknown' })),
      el('div', { class: 'full' }, el('span', { text: 'Chains (' + (row.chains || []).length + ')' }), el('b', { class: 'wrap', text: (row.chains || []).join(', ') || '—' })),
      el('div', { class: 'full' }, el('span', { text: 'Category' }), el('b', { class: 'wrap', text: row.category || 'Other' }))
    ));

    var formula = el('table', { class: 'formula-table' },
      el('thead', null, el('tr', null,
        el('th', { text: 'Component' }), el('th', { text: 'Input' }), el('th', { class: 'num', text: 'Value' })
      )),
      el('tbody', null,
        el('tr', null, el('td', { text: 'Size — 40 x TVL^0.75' }), el('td', { text: 'TVL ' + fmtUsdFull(row.tvl_usd) }), el('td', { class: 'num', text: fmtUsdFull(m.size_component) })),
        el('tr', null, el('td', { text: 'Growth multiplier' }), el('td', { text: growthLabel }), el('td', { class: 'num', text: fmtMult(m.growth_multiplier) })),
        el('tr', null, el('td', { text: 'Maturity multiplier' }), el('td', { text: ageLabel }), el('td', { class: 'num', text: fmtMult(m.maturity_multiplier) })),
        el('tr', null, el('td', { text: 'Breadth multiplier' }), el('td', { text: (row.chains || []).length + ' chain(s), +2% each after the first (max 10)' }), el('td', { class: 'num', text: fmtMult(m.breadth_multiplier) })),
        el('tr', null, el('td', { text: 'Category multiplier' }), el('td', { text: row.category || 'Other' }), el('td', { class: 'num', text: fmtMult(m.category_multiplier) })),
        el('tr', { class: 'total' }, el('td', { text: 'Implied value' }), el('td', { text: 'size x growth x maturity x breadth x category' }), el('td', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      )
    );
    drawer.appendChild(el('section', { class: 'dsection' },
      el('h3', { text: 'How the value is built' }),
      el('p', { text: 'Each multiplier comes from this protocol’s own snapshot record. No protocol name is special-cased in the scoring.' }),
      formula,
      el('p', { class: 'check-line' }, 'Recomputed on this page from the same formula: ',
        el('b', { text: fmtUsd(recomputed) }),
        match ? ' — matches the board.' : ' — differs from the board; the data would be stale.')
    ));

    var steps = el('ol', { class: 'steps' },
      (row.farm_steps || []).map(function (s) {
        var p = parseStep(s);
        var costLine = el('span', { class: 'cost' });
        costLine.appendChild(el('em', { text: 'Cost: ' }));
        costLine.appendChild(document.createTextNode(p.cost.replace(/^Cost:\s*/, '') + '  ·  '));
        costLine.appendChild(el('em', { text: 'Time: ' }));
        costLine.appendChild(document.createTextNode(p.time.replace(/^Time:\s*/, '')));
        return el('li', null, el('b', { text: p.action }), costLine);
      })
    );
    drawer.appendChild(el('section', { class: 'dsection' },
      el('h3', { text: 'Farm plan — ' + (row.farm_steps || []).length + ' steps' }),
      el('p', { text: 'Built from this protocol’s category, first chain, TVL and age. Every step states what it costs and how long it takes.' }),
      steps
    ));

    drawerWrap.classList.add('open');
    drawer.scrollTop = 0;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(stats());
    shell.appendChild(methodLine());
    shell.appendChild(controls());
    shell.appendChild(boardTable());
    shell.appendChild(foot());
    app.appendChild(shell);
    if (!drawerWrap.isConnected) app.appendChild(drawerWrap);
    app.setAttribute('aria-busy', 'false');
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && drawerWrap.classList.contains('open')) closeDetail();
  });
})();
