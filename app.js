/* HHR Toolbox (Hydro Heroes Restoration): plain JS, no build step.
   The hub lists separate facets from checklists/index.json. Each facet has its own data file and
   its own localStorage key, and they never share content:
     Truck Checklist   -> checklists/truck.json       -> hhc:state:truck
     30/60/90 Checklist-> checklists/onboarding.json  -> hhc:state:onboarding
     Employee Handbook -> handbook/handbook.json      -> hhc:handbook:open (read-only, UI state only)
     IICRC Water Guide -> water-guide/guide.json      -> hhc:guide:open    (read-only, UI state only) */
(function () {
  'use strict';
  var APP = document.getElementById('app');
  var PREFIX = 'hhc:';
  var cache = {}, indexData = null, view = null;

  // ---------- helpers ----------
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function getJSON(url) { return fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }); }
  function load(key, dflt) { try { var v = localStorage.getItem(PREFIX + key); return v ? JSON.parse(v) : dflt; } catch (e) { return dflt; } }
  function save(key, val) { try { localStorage.setItem(PREFIX + key, JSON.stringify(val)); } catch (e) {} }
  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 2200); }
  function fmtDate(ts) { var d = new Date(ts); return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
  function fmtDay(iso) { if (!iso) return ''; var p = iso.split('-'); return p.length === 3 ? (+p[1]) + '/' + (+p[2]) + '/' + p[0] : iso; }
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function newState() { return { checked: {}, qty: {}, low: {}, date: {}, initials: {}, signoff: {}, open: {}, fields: {}, startedAt: Date.now(), updatedAt: Date.now() }; }
  function getState(id) { var s = load('state:' + id, null) || newState(); ['checked', 'qty', 'low', 'date', 'initials', 'signoff', 'open', 'fields'].forEach(function (k) { s[k] = s[k] || {}; });
    if (s.tech && !s.fields.tech) s.fields.tech = s.tech; if (s.truck && !s.fields.truck) s.fields.truck = s.truck;
    var al = cache[id] && cache[id].idAliases, moved = false; // renamed item ids: carry saved progress over once
    if (al) Object.keys(al).forEach(function (o) { ['checked', 'qty', 'low', 'date', 'initials', 'signoff'].forEach(function (k) { if (s[k][o] !== undefined) { if (s[k][al[o]] === undefined) s[k][al[o]] = s[k][o]; delete s[k][o]; moved = true; } }); });
    if (moved) save('state:' + id, s);
    return s; }
  function putState(id, s) { s.updatedAt = Date.now(); save('state:' + id, s); }
  function allItems(cl) { var out = []; cl.categories.forEach(function (c) { c.items.forEach(function (it) { out.push({ cat: c, item: it }); }); }); return out; }
  function signers(cl) { return cl.signoffChoices || []; }
  function signedBy(cl, s, id) { return s.signoff[id] || signers(cl)[0] || ''; } // first choice is the default
  function signOpts(list, val) { return list.map(function (n) { return '<option' + (n === val ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join(''); }
  function itemMeta(cl, s, id) { // date + sign-off (or legacy initials) for summary/share
    var m = []; if (s.date[id]) m.push(fmtDay(s.date[id]));
    if (has(cl, 'signoff')) { if (s.checked[id]) m.push('Signed off by: ' + signedBy(cl, s, id)); }
    else if (has(cl, 'initials') && s.initials[id]) m.push(s.initials[id]);
    return m;
  }
  function has(cl, f) { return (cl.itemFields || []).indexOf(f) >= 0; }
  function stats(cl, s) { var total = 0, done = 0, flagged = 0;
    allItems(cl).forEach(function (x) { total++; if (s.checked[x.item.id]) done++; if (s.low[x.item.id]) flagged++; });
    return { total: total, done: done, flagged: flagged, pct: total ? Math.round(done * 100 / total) : 0 }; }
  function getIndex() { return indexData ? Promise.resolve(indexData) : getJSON('checklists/index.json').then(function (d) { indexData = d; return d; }); }
  function entries(idx) { var out = []; idx.groups.forEach(function (g) { g.items.forEach(function (c) { if (!c.soon) out.push(c); }); }); return out; }
  function entry(id) { return getIndex().then(function (idx) { var e = entries(idx).filter(function (c) { return c.id === id; })[0]; if (!e) throw new Error('Not found: ' + id); return e; }); }
  function groupOf(id) { return ((indexData && indexData.groups) || []).filter(function (g) { return g.items.some(function (c) { return c.id === id; }); })[0]; }
  function backToGroup(id) { var g = groupOf(id); return g ? '<a class="back" href="#/g/' + esc(g.id) + '">‹ ' + esc(g.title) + '</a>' : '<a class="back" href="#/">‹ HHR Toolbox</a>'; }
  function cardHref(c) { return c.type === 'handbook' ? '#/handbook' : c.type === 'guide' ? '#/guide' : '#/c/' + esc(c.id); }
  function getData(id) { if (cache[id]) return Promise.resolve(cache[id]); return entry(id).then(function (e) { return getJSON(e.file).then(function (d) { cache[id] = d; return d; }); }); }
  function clearHandlers() { APP.onclick = null; APP.oninput = null; APP.onchange = null; }

  // ---------- router ----------
  function route() {
    var parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    if (parts[0] === 'handbook') {
      if (view === 'handbook' && parts[1]) { jumpTo(parts[1]); return; }
      window.scrollTo(0, 0);
      getData('handbook').then(function (hb) { renderHandbook(hb); if (parts[1]) jumpTo(parts[1]); }).catch(showError);
      return;
    }
    if (parts[0] === 'guide') {
      if (view === 'guide' && parts[1]) { gJump(parts[1]); return; }
      window.scrollTo(0, 0);
      getData('guide').then(function (g) { renderGuide(g); if (parts[1]) gJump(parts[1]); }).catch(showError);
      return;
    }
    window.scrollTo(0, 0);
    if (parts[0] === 'c' && parts[1]) {
      getData(parts[1]).then(function (cl) { parts[2] === 'summary' ? renderSummary(cl) : renderChecklist(cl); }).catch(showError);
    } else if (parts[0] === 'g' && parts[1]) { renderGroup(parts[1]).catch(showError);
    } else { renderHome().catch(showError); }
  }
  function showError(e) { view = 'error'; APP.innerHTML = '<div class="hero"><h1>Something went wrong</h1><p class="sub">' + esc(e.message) + '</p><p><a href="#/">Back to the hub</a></p></div>'; console.warn(e); }

  // ---------- home hub ----------
  function groupData(g) { return Promise.all(g.items.map(function (c) { return c.soon ? null : getData(c.id).catch(function () { return null; }); })); }
  // Landing page: one big tile per group, with checklist progress on each tile.
  function renderHome() {
    clearHandlers(); view = 'home';
    return getIndex().then(function (idx) {
      return Promise.all(idx.groups.map(groupData)).then(function (all) {
        var html = '<section class="hero"><h1>HHR Toolbox</h1><p class="sub">Everything saves on this phone and works offline.</p></section><div class="tiles">';
        idx.groups.forEach(function (g, gi) {
          var prog = '';
          g.items.forEach(function (c, i) { var d = all[gi][i]; if (c.type === 'checklist' && d) { var st = stats(d, getState(c.id)); prog += '<span class="tp" data-prog="' + esc(c.id) + '">' + esc(c.short || c.title) + ' <b>' + st.done + ' / ' + st.total + '</b></span>'; } });
          html += '<a class="tile" data-group="' + esc(g.id) + '" href="#/g/' + esc(g.id) + '"><span class="tico" aria-hidden="true">' + esc(g.icon) + '</span><span class="tt">' + esc(g.title) + '</span><span class="ts">' + esc(g.subtitle || '') + '</span>' + (prog ? '<span class="tprog">' + prog + '</span>' : '') + '<span class="go" aria-hidden="true">›</span></a>';
        });
        html += '</div>' + a2hsCard() + '<p class="foot">Hydro Heroes Restoration · Centralia, WA</p>';
        APP.innerHTML = html; bindA2hs(); document.title = 'HHR Toolbox · Hydro Heroes Restoration';
      });
    });
  }
  // Group page: the section cards in that group (same cards as the old hub list).
  function renderGroup(gid) {
    clearHandlers(); view = 'group:' + gid;
    return getIndex().then(function (idx) {
      var g = idx.groups.filter(function (x) { return x.id === gid; })[0]; if (!g) { location.hash = '#/'; return; }
      return groupData(g).then(function (datas) {
        var html = '<a class="back" href="#/">‹ HHR Toolbox</a><section class="hero"><h1>' + esc(g.icon) + ' ' + esc(g.title) + '</h1><p class="sub">' + esc(g.subtitle || '') + '</p></section><div class="list">';
        g.items.forEach(function (c, i) {
          if (c.soon) { html += '<div class="cl-card soon"><span class="ico" aria-hidden="true">' + esc(c.icon || '🕒') + '</span><div><div class="t">' + esc(c.title) + '</div><div class="s">Coming soon</div></div></div>'; return; }
          var d = datas[i], meta = '', bar = '';
          if (c.type === 'checklist' && d) { var st = stats(d, getState(c.id)); meta = st.done + ' / ' + st.total + ' done'; bar = '<div class="mini"><i style="width:' + st.pct + '%"></i></div>'; }
          if (c.type === 'handbook' && d) { meta = 'Version ' + esc(d.date); }
          if (c.type === 'guide' && d) { meta = d.categories.length + ' categories · ' + d.qa.length + ' Q&amp;A'; }
          html += '<a class="cl-card" data-card="' + esc(c.id) + '" href="' + cardHref(c) + '"><span class="ico" aria-hidden="true">' + esc(c.icon) + '</span><div><div class="t">' + esc(c.title) + '</div><div class="s">' + esc(c.subtitle) + (meta ? ' · ' + meta : '') + '</div>' + bar + '</div><span class="go" aria-hidden="true">›</span></a>';
        });
        html += '</div><p class="foot">Hydro Heroes Restoration · Centralia, WA</p>';
        APP.innerHTML = html; document.title = g.title + ' · HHR Toolbox';
      });
    });
  }
  function isStandalone() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function a2hsCard() {
    if (isStandalone() || load('a2hsHidden', false)) return '';
    return '<section class="a2hs" id="a2hs"><button class="x" id="a2hsX" aria-label="Hide">×</button><h3>⚡ Add HHR Toolbox to your home screen</h3>' +
      '<div class="os">iPhone (Safari)</div><ol><li>Tap the <b>Share</b> button (square with up arrow).</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li></ol>' +
      '<div class="os">Android (Chrome)</div><ol><li>Tap the <b>⋮ menu</b> (top right).</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Tap <b>Install</b>.</li></ol>' +
      '<button class="btn bolt wide" id="installBtn" hidden>Install app</button><p class="sub" style="font-size:13px;color:var(--muted);margin:6px 0 0">Once added, it opens like an app and works without signal.</p></section>';
  }
  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredPrompt = e; var b = $('#installBtn'); if (b) b.hidden = false; });
  function bindA2hs() {
    var x = $('#a2hsX'); if (x) x.onclick = function () { save('a2hsHidden', true); $('#a2hs').remove(); };
    var b = $('#installBtn'); if (b) { if (deferredPrompt) b.hidden = false; b.onclick = function () { if (!deferredPrompt) return; deferredPrompt.prompt(); deferredPrompt.userChoice.finally(function () { deferredPrompt = null; b.hidden = true; }); }; }
  }

  // ---------- checklist (truck, 30/60/90, future ones) ----------
  function renderChecklist(cl) {
    clearHandlers(); view = 'checklist:' + cl.id;
    var s = getState(cl.id);
    document.title = cl.title + ' · HHR Toolbox';
    var h = backToGroup(cl.id);
    h += '<section class="hero"><h1>' + esc(cl.title) + '</h1><p class="sub">' + esc(cl.subtitle || '') + '</p>' +
      '<div class="big" aria-live="polite"><span class="n" id="doneN">0</span><span class="of">/ <span id="totalN">0</span></span><span class="pct" id="pctN">0%</span></div>' +
      '<div class="caption" id="caption"></div><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" id="bar"><i id="barFill"></i></div>' +
      '<div class="flags" id="flags"></div>' +
      '<div class="ready" id="ready"><span class="bolt" aria-hidden="true">⚡</span><strong>' + esc(cl.readyMessage || 'All done!') + '</strong><p>Every item is checked. Nice work!</p><a class="btn primary wide" href="#/c/' + esc(cl.id) + '/summary" style="display:block;text-decoration:none">View summary &amp; share</a></div></section>';
    h += '<div class="tools"><div class="search"><input id="q" type="search" placeholder="Search items…" autocomplete="off" aria-label="Search items"><button id="qx" aria-label="Clear search" hidden>×</button></div>' +
      '<button class="btn" id="expandAll">Expand all</button><button class="btn" id="collapseAll">Collapse all</button></div>';
    cl.categories.forEach(function (c) {
      h += '<section class="section" data-cat="' + esc(c.id) + '"><button class="sec-head" aria-expanded="false"><span class="chev" aria-hidden="true">▶</span><span class="title">' + esc(c.name) + '</span><span class="count"></span><span class="done" aria-label="Section complete">✓</span></button><div class="sec-bar"><i></i></div><ul class="items">';
      if (c.note) h += '<li class="sec-note">' + esc(c.note) + '</li>';
      c.items.forEach(function (it) {
        var extra = '';
        if (has(cl, 'qty')) extra += '<label class="qty">Qty on truck <input data-f="qty" type="number" inputmode="numeric" min="0" step="1" aria-label="Qty on truck for ' + esc(it.name) + '"></label>';
        if (has(cl, 'low')) extra += '<button class="low" aria-pressed="false">Low / Missing</button>';
        if (has(cl, 'date')) extra += '<label class="qty">Date <input data-f="date" type="date" aria-label="Date for ' + esc(it.name) + '"></label>';
        if (has(cl, 'signoff')) extra += '<label class="qty">Signed off by <select data-f="signoff" class="signoff" aria-label="Signed off by for ' + esc(it.name) + '">' + signOpts(signers(cl), signedBy(cl, s, it.id)) + '</select></label>';
        if (it.howto) extra += '<button class="howto-btn" aria-expanded="false">📘 How to</button>';
        if (has(cl, 'initials')) extra += '<label class="qty">Sup initials <input data-f="initials" class="ini" maxlength="4" autocapitalize="characters" aria-label="Supervisor initials for ' + esc(it.name) + '"></label>';
        h += '<li class="item" data-id="' + esc(it.id) + '"><div class="row"><button class="check" role="checkbox" aria-checked="false" aria-label="' + esc(it.name) + '">✓</button>' +
          '<div class="label"><div class="name">' + esc(it.name) + '</div>' + (it.qty ? '<div class="req">Min: <b>' + esc(it.qty) + '</b></div>' : '') + '</div></div>' +
          (extra ? '<div class="extra">' + extra + '</div>' : '') + (it.howto ? howtoHtml(it.howto) : '') + '</li>';
      });
      h += '</ul></section>';
    });
    h += '<div class="sticky-cta"><a class="btn primary wide" href="#/c/' + esc(cl.id) + '/summary" style="display:block;text-align:center;text-decoration:none">Finish &amp; summary ›</a></div>';
    h += '<div class="actions"><button class="btn danger wide" id="resetBtn">Start new check</button></div><p class="foot">Started ' + esc(fmtDate(s.startedAt)) + ' · saved on this phone' + (cl.version ? '<br>Source: ' + esc(cl.version) : '') + '</p>';
    APP.innerHTML = h;
    $all('.item', APP).forEach(function (li) {
      var id = li.dataset.id; setItem(li, !!s.checked[id], !!s.low[id]);
      $all('input[data-f], select[data-f]', li).forEach(function (inp) { var v = s[inp.dataset.f][id]; if (v !== undefined && v !== '') inp.value = v; });
    });
    $all('.section', APP).forEach(function (sec) { setOpen(sec, !!s.open[sec.dataset.cat]); });
    refresh(cl, s, true);

    APP.onclick = function (e) {
      var t = e.target.closest('button'); if (!t) return;
      var li = t.closest('.item'), sec = t.closest('.section');
      if (t.classList.contains('check')) {
        var id = li.dataset.id; s.checked[id] = !s.checked[id]; if (!s.checked[id]) delete s.checked[id];
        if (s.checked[id] && has(cl, 'date') && !s.date[id]) { s.date[id] = todayISO(); $('input[data-f="date"]', li).value = s.date[id]; }
        setItem(li, !!s.checked[id], !!s.low[id]); putState(cl.id, s); refresh(cl, s);
        if (navigator.vibrate && s.checked[id]) navigator.vibrate(10);
      } else if (t.classList.contains('howto-btn')) {
        var hp = $('.howto', li), op = hp.hidden; hp.hidden = !op; t.setAttribute('aria-expanded', op ? 'true' : 'false'); t.classList.toggle('on', op);
      } else if (t.classList.contains('low')) {
        var id2 = li.dataset.id; s.low[id2] = !s.low[id2]; if (!s.low[id2]) delete s.low[id2];
        setItem(li, !!s.checked[id2], !!s.low[id2]); putState(cl.id, s); refresh(cl, s);
      } else if (t.classList.contains('sec-head')) {
        var open = !sec.classList.contains('open'); setOpen(sec, open); s.open[sec.dataset.cat] = open; putState(cl.id, s);
      } else if (t.id === 'expandAll' || t.id === 'collapseAll') {
        var o = t.id === 'expandAll'; $all('.section', APP).forEach(function (x) { setOpen(x, o); s.open[x.dataset.cat] = o; }); putState(cl.id, s);
      } else if (t.id === 'resetBtn') {
        if (confirm('Start a new check? This clears everything entered on this checklist.')) {
          var ns = newState(); ns.fields = s.fields; putState(cl.id, ns); toast('New check started'); renderChecklist(cl);
        }
      } else if (t.id === 'qx') { $('#q').value = ''; filter(''); }
    };
    APP.oninput = function (e) {
      if (e.target.id === 'q') { filter(e.target.value); return; }
      var li = e.target.closest('.item'), f = e.target.dataset.f; if (!li || !f) return;
      var v = f === 'initials' ? e.target.value.toUpperCase() : e.target.value;
      if (v === '') delete s[f][li.dataset.id]; else s[f][li.dataset.id] = v;
      putState(cl.id, s);
    };
    APP.onchange = function (e) { if (e.target.tagName === 'SELECT') APP.oninput(e); };
    function filter(q) {
      q = q.trim().toLowerCase(); $('#qx').hidden = !q;
      $all('.section', APP).forEach(function (sec) {
        var any = false;
        $all('.item', sec).forEach(function (li) { var m = !q || $('.name', li).textContent.toLowerCase().indexOf(q) >= 0 || $('.title', sec).textContent.toLowerCase().indexOf(q) >= 0; li.classList.toggle('hide', !m); if (m) any = true; });
        sec.classList.toggle('hide', !any);
        if (q) sec.classList.add('open'); else setOpen(sec, !!s.open[sec.dataset.cat]);
      });
    }
  }
  function howtoHtml(ht) {
    return '<div class="howto" hidden><div class="howto-t">How to</div><ol>' + ht.steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>' +
      (ht.links && ht.links.length ? '<div class="howto-links">' + ht.links.map(function (l) { return '<a href="' + esc(l.href) + '">→ ' + esc(l.label) + '</a>'; }).join('') + '</div>' : '') + '</div>';
  }
  function setItem(li, on, flag) {
    li.classList.toggle('on', on); li.classList.toggle('flag', flag);
    $('.check', li).setAttribute('aria-checked', on ? 'true' : 'false');
    var low = $('.low', li); if (low) low.setAttribute('aria-pressed', flag ? 'true' : 'false');
  }
  function setOpen(sec, open) { sec.classList.toggle('open', open); $('.sec-head', sec).setAttribute('aria-expanded', open ? 'true' : 'false'); }
  function refresh(cl, s, initial) {
    var st = stats(cl, s);
    $('#doneN').textContent = st.done; $('#totalN').textContent = st.total; $('#pctN').textContent = st.pct + '%';
    $('#caption').textContent = st.done + ' / ' + st.total + ' items · ' + st.pct + '%';
    $('#barFill').style.width = st.pct + '%'; $('#bar').setAttribute('aria-valuenow', st.pct);
    $('#flags').textContent = st.flagged ? '⚠ ' + st.flagged + ' item' + (st.flagged > 1 ? 's' : '') + ' marked Low / Missing' : '';
    var wasReady = $('#ready').classList.contains('show');
    $('#ready').classList.toggle('show', st.done === st.total && st.total > 0);
    if (!initial && !wasReady && st.done === st.total) toast('⚡ ' + (cl.readyMessage || 'All done!'));
    cl.categories.forEach(function (c) {
      var sec = $('.section[data-cat="' + c.id + '"]', APP); if (!sec) return;
      var d = c.items.filter(function (it) { return s.checked[it.id]; }).length;
      $('.count', sec).textContent = d + ' / ' + c.items.length;
      $('.sec-bar i', sec).style.width = (c.items.length ? d * 100 / c.items.length : 0) + '%';
      sec.classList.toggle('complete', d === c.items.length);
    });
  }

  // ---------- summary ----------
  function summaryFields(cl) { return cl.summaryFields || [{ id: 'name', label: 'Name' }]; }
  function buildReport(cl, s) {
    var st = stats(cl, s), lines = [];
    lines.push('Hydro Heroes Restoration: ' + cl.title + (cl.subtitle && cl.id !== 'truck' ? ' (' + cl.subtitle + ')' : ''));
    summaryFields(cl).forEach(function (f) { var v = s.fields[f.id]; lines.push(f.label + ': ' + (v ? (f.type === 'date' ? fmtDay(v) : v) : '(not entered)')); });
    lines.push('Date: ' + fmtDate(Date.now()));
    lines.push('Checked: ' + st.done + ' / ' + st.total + ' (' + st.pct + '%)');
    var flagged = [], unchecked = [];
    if (has(cl, 'low')) {
      allItems(cl).forEach(function (x) { var it = x.item, f = { it: it, cat: x.cat };
        if (s.low[it.id]) flagged.push(f); else if (!s.checked[it.id]) unchecked.push(f); });
      // Checked = minimum met. No counts are typed; old saved qty values are ignored.
      var line = function (f) { return '- ' + f.it.name + (f.it.qty ? ' (min ' + f.it.qty + ')' : ''); };
      var lowLine = function (f) { return '- ' + f.it.name + ': LOW' + (f.it.qty ? ' (min ' + f.it.qty + ')' : ''); };
      lines.push(''); lines.push('LOW / MISSING (' + flagged.length + '):');
      if (flagged.length) flagged.forEach(function (f) { lines.push(lowLine(f)); }); else lines.push('- None');
      if (unchecked.length) { lines.push(''); lines.push('NOT CHECKED (' + unchecked.length + '):'); unchecked.forEach(function (f) { lines.push(line(f)); }); }
    } else {
      cl.categories.forEach(function (c) {
        var d = c.items.filter(function (it) { return s.checked[it.id]; });
        lines.push(''); lines.push(c.name.toUpperCase() + ' (' + d.length + ' / ' + c.items.length + ')');
        c.items.forEach(function (it) {
          var meta = itemMeta(cl, s, it.id);
          lines.push((s.checked[it.id] ? '[x] ' : '[ ] ') + it.name + (meta.length ? ' (' + meta.join(', ') + ')' : ''));
          if (!s.checked[it.id]) unchecked.push({ it: it, cat: c });
        });
      });
    }
    if (st.done === st.total) { lines.push(''); lines.push('⚡ ' + (cl.readyMessage || 'All done!')); }
    return { text: lines.join('\n'), flagged: flagged, unchecked: unchecked, st: st };
  }
  function renderSummary(cl) {
    clearHandlers(); view = 'summary:' + cl.id;
    var s = getState(cl.id);
    summaryFields(cl).forEach(function (f) { if (!s.fields[f.id] && f.type !== 'date') s.fields[f.id] = load('last:' + cl.id + ':' + f.id, '');
      if (f.type === 'select' && (f.choices || []).indexOf(s.fields[f.id]) < 0) s.fields[f.id] = (f.choices || [''])[0]; });
    document.title = 'Summary · ' + cl.title;
    var h = '<a class="back" href="#/c/' + esc(cl.id) + '">‹ Back to checklist</a>';
    h += '<section class="hero"><h1>' + esc(cl.title) + ' summary</h1><p class="sub" id="when"></p><div class="form">';
    summaryFields(cl).forEach(function (f) { if (f.type === 'select') { h += '<label>' + esc(f.label) + '<select data-sf="' + esc(f.id) + '">' + signOpts(f.choices || [], s.fields[f.id]) + '</select></label>'; return; } h += '<label>' + esc(f.label) + '<input data-sf="' + esc(f.id) + '" type="' + (f.type || 'text') + '" placeholder="' + esc(f.placeholder || '') + '" value="' + esc(s.fields[f.id] || '') + '"></label>'; });
    h += '</div></section><div id="sumBody"></div>';
    h += '<div class="actions"><button class="btn bolt wide" id="shareBtn">📤 Share with the office</button><button class="btn wide" id="copyBtn">Copy text</button></div>';
    h += '<details class="sum-block"><summary><b>Message preview</b></summary><pre class="share" id="preview"></pre></details>';
    APP.innerHTML = h;
    function draw() {
      var r = buildReport(cl, s);
      $('#when').textContent = fmtDate(Date.now()) + ' · started ' + fmtDate(s.startedAt);
      var b = '<div class="sum-block"><div class="stat"><div><b>' + r.st.done + ' / ' + r.st.total + '</b><span>Checked</span></div><div><b>' + r.st.pct + '%</b><span>Complete</span></div>' +
        (has(cl, 'low') ? '<div><b style="color:var(--warn)">' + r.flagged.length + '</b><span>Low / Missing</span></div>' : '<div><b>' + (r.st.total - r.st.done) + '</b><span>Remaining</span></div>') + '</div></div>';
      if (has(cl, 'low')) {
        var li = function (f) { return '<li><b>' + esc(f.it.name) + '</b> <span style="color:var(--muted)">· ' + esc(f.cat.name) + '</span>' + (f.it.qty ? '<br><span style="font-size:13px;color:var(--muted)">Min ' + esc(f.it.qty) + '</span>' : '') + '</li>'; };
        b += '<div class="sum-block"><h3>⚠ Low / Missing</h3>' + (r.flagged.length ? '<ul>' + r.flagged.map(li).join('') + '</ul>' : '<p class="none">Nothing flagged.</p>') + '</div>';
        if (r.unchecked.length) b += '<details class="sum-block"><summary><b>Not checked yet (' + r.unchecked.length + ')</b></summary><ul>' + r.unchecked.map(li).join('') + '</ul></details>';
      } else {
        cl.categories.forEach(function (c) {
          var d = c.items.filter(function (it) { return s.checked[it.id]; }).length;
          b += '<details class="sum-block"' + (d && d < c.items.length ? ' open' : '') + '><summary><b>' + esc(c.name) + ' · ' + d + ' / ' + c.items.length + '</b></summary><ul class="sum-list">' +
            c.items.map(function (it) { var on = !!s.checked[it.id]; var meta = itemMeta(cl, s, it.id).join(' · ');
              return '<li class="' + (on ? 'ok' : 'todo') + '">' + (on ? '✅ ' : '⬜ ') + esc(it.name) + (meta ? ' <span style="color:var(--muted);font-size:13px">(' + esc(meta) + ')</span>' : '') + '</li>'; }).join('') + '</ul></details>';
        });
      }
      $('#sumBody').innerHTML = b; $('#preview').textContent = r.text; return r;
    }
    draw();
    APP.oninput = function (e) { var f = e.target.dataset.sf; if (!f) return; s.fields[f] = e.target.value.trim(); save('last:' + cl.id + ':' + f, s.fields[f]); putState(cl.id, s); draw(); };
    APP.onchange = function (e) { if (e.target.tagName === 'SELECT') APP.oninput(e); };
    putState(cl.id, s);
    $('#shareBtn').onclick = function () { var text = draw().text;
      if (navigator.share) navigator.share({ title: cl.title + ' summary', text: text }).catch(function (err) { if (err && err.name !== 'AbortError') copy(text); });
      else copy(text); };
    $('#copyBtn').onclick = function () { copy(draw().text); };
  }
  function copy(text) {
    function fallback() { var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length); var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      ta.remove(); toast(ok ? 'Copied! Paste it into a text to the office.' : 'Copy failed. Long-press the preview to copy.'); }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { toast('Copied! Paste it into a text to the office.'); }, fallback); else fallback();
  }

  // ---------- employee handbook (read-only) ----------
  var QUICK = [ // topic -> section/subsection id; a card is shown only if that id exists in handbook.json
    { label: 'Paid Time Off', icon: '🌴', id: 's-vacation-and-sick-leave-paid-time-off' },
    { label: 'Pay schedule', icon: '💵', id: 'h-regular-pay' },
    { label: 'Overtime', icon: '⏱️', id: 'h-overtime-pay' },
    { label: 'Holidays', icon: '🎉', id: 's-holidays' },
    { label: 'Attendance & call-in', icon: '📞', id: 'h-reporting-and-notification-requirements' },
    { label: 'Safety & PPE', icon: '🦺', id: 's-safety-and-accident-reporting' },
    { label: 'Vehicle use', icon: '🚐', id: 's-vehicles' },
    { label: 'Dress code', icon: '👕', id: 'h-appearance-and-professionalism' }
  ];
  function hbOpen() { return load('handbook:open', {}); }
  function renderHandbook(hb) {
    clearHandlers(); view = 'handbook';
    document.title = 'Employee Handbook · HHR Toolbox';
    var ids = {}; hb.chapters.forEach(function (ch) { ch.sections.forEach(function (s) { ids[s.id] = s; s.blocks.forEach(function (b) { if (b.type === 'h') ids[b.id] = s; }); }); });
    var open = hbOpen();
    var h = backToGroup('handbook');
    h += '<section class="hero"><h1>' + esc(hb.title) + '</h1><p class="sub">' + esc(hb.docTitle) + '</p><p class="hb-ver">Version: <b>' + esc(hb.version) + '</b> · ' + esc(hb.date) + '</p></section>';
    h += '<div class="tools"><div class="search"><input id="hq" type="search" placeholder="Search the handbook…" autocomplete="off" aria-label="Search the handbook"><button id="hqx" aria-label="Clear search" hidden>×</button></div></div><p class="hb-count" id="hcount" hidden></p>';
    var q = QUICK.filter(function (x) { return ids[x.id]; });
    h += '<div id="hbTop"><h2>Most-asked topics</h2><div class="quick">' + q.map(function (x) { return '<a class="qcard" href="#/handbook/' + esc(x.id) + '"><span aria-hidden="true">' + x.icon + '</span>' + esc(x.label) + '</a>'; }).join('') + '</div>';
    h += '<h2>Table of contents</h2><nav class="toc">' + hb.chapters.map(function (ch, i) {
      return '<details class="toc-ch"><summary>' + (i + 1) + '. ' + esc(ch.title) + ' <span>' + ch.sections.length + '</span></summary><ul>' + ch.sections.map(function (s) { return '<li><a href="#/handbook/' + esc(s.id) + '">' + esc(s.title) + '</a></li>'; }).join('') + '</ul></details>';
    }).join('') + '</nav></div>';
    hb.chapters.forEach(function (ch, i) {
      h += '<section class="hb-ch" id="' + esc(ch.id) + '"><h2 class="ch-title">' + (i + 1) + '. ' + esc(ch.title) + '</h2>';
      if (ch.intro.length) h += '<div class="hb-intro">' + blocksHtml(ch.intro) + '</div>';
      ch.sections.forEach(function (s) {
        h += '<section class="section hb-sec' + (open[s.id] ? ' open' : '') + '" id="' + esc(s.id) + '" data-sec="' + esc(s.id) + '"><button class="sec-head" aria-expanded="' + (open[s.id] ? 'true' : 'false') + '"><span class="chev" aria-hidden="true">▶</span><span class="title">' + esc(s.title) + '</span></button><div class="items hb-body">' + blocksHtml(s.blocks) + '</div></section>';
      });
      h += '</section>';
    });
    h += '<p class="foot">' + esc(hb.source) + '<br>Questions about a policy? Ask your supervisor.</p>';
    APP.innerHTML = h;
    APP.onclick = function (e) {
      var t = e.target.closest('.sec-head'); if (!t) return;
      var sec = t.closest('.hb-sec'), o = !sec.classList.contains('open'); setOpen(sec, o);
      var st = hbOpen(); if (o) st[sec.dataset.sec] = true; else delete st[sec.dataset.sec]; save('handbook:open', st);
    };
    APP.oninput = function (e) { if (e.target.id === 'hq') hbSearch(e.target.value); };
    $('#hqx').onclick = function () { $('#hq').value = ''; hbSearch(''); };
  }
  function blocksHtml(blocks) {
    var out = '', inList = 0;
    blocks.forEach(function (b) {
      if (b.type === 'li') { if (!inList) { out += '<ul>'; inList = 1; } out += '<li class="lv' + (b.level || 1) + '">' + b.html + '</li>'; return; }
      if (inList) { out += '</ul>'; inList = 0; }
      out += b.type === 'h' ? '<h4 id="' + esc(b.id) + '">' + b.html + '</h4>' : '<p>' + b.html + '</p>';
    });
    if (inList) out += '</ul>';
    return out;
  }
  function jumpTo(id) {
    var el = document.getElementById(id); if (!el) return;
    var sec = el.classList.contains('hb-sec') ? el : el.closest('.hb-sec');
    if (sec && !sec.classList.contains('open')) { setOpen(sec, true); var st = hbOpen(); st[sec.dataset.sec] = true; save('handbook:open', st); }
    setTimeout(function () { el.scrollIntoView({ block: 'start' }); el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 1600); }, 30);
  }
  function hbSearch(q) {
    q = q.trim().toLowerCase(); $('#hqx').hidden = !q; $('#hbTop').hidden = !!q;
    $all('mark.hl', APP).forEach(function (m) { m.replaceWith(document.createTextNode(m.textContent)); });
    $all('.hb-body', APP).forEach(function (b) { b.normalize(); });
    var n = 0, open = hbOpen();
    $all('.hb-ch', APP).forEach(function (ch) {
      var any = false;
      $all('.hb-sec', ch).forEach(function (sec) {
        var m = !q || sec.textContent.toLowerCase().indexOf(q) >= 0;
        sec.classList.toggle('hide', !m); if (m) { any = true; if (q) n++; }
        if (q && m) { setOpen(sec, true); highlight($('.hb-body', sec), q); highlight($('.title', sec), q); } else if (!q) setOpen(sec, !!open[sec.dataset.sec]);
      });
      var intro = $('.hb-intro', ch); var im = intro && (!q || intro.textContent.toLowerCase().indexOf(q) >= 0);
      if (intro) { intro.hidden = !im; if (q && im) { highlight(intro, q); any = true; } }
      ch.hidden = !any;
    });
    var c = $('#hcount'); c.hidden = !q; c.textContent = n ? n + ' section' + (n > 1 ? 's' : '') + ' match “' + q + '”' : 'No sections match “' + q + '”';
  }
  function highlight(root, q) {
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), nodes = [], node;
    while ((node = w.nextNode())) if (node.nodeValue.toLowerCase().indexOf(q) >= 0) nodes.push(node);
    nodes.forEach(function (tn) {
      var txt = tn.nodeValue, low = txt.toLowerCase(), frag = document.createDocumentFragment(), i = 0, j;
      while ((j = low.indexOf(q, i)) >= 0) { frag.appendChild(document.createTextNode(txt.slice(i, j))); var m = document.createElement('mark'); m.className = 'hl'; m.textContent = txt.slice(j, j + q.length); frag.appendChild(m); i = j + q.length; }
      frag.appendChild(document.createTextNode(txt.slice(i))); tn.parentNode.replaceChild(frag, tn);
    });
  }


  // ---------- IICRC water damage guide (read-only; own data file + own storage key) ----------
  function gOpen() { return load('guide:open', {}); }
  function gRule(lines) { // Hydro Heroes company rule callout (not an IICRC requirement)
    if (!lines || !lines.length) return '';
    return '<div class="hh-rule" role="note"><div class="hh-t">🏠 ' + esc((G && G.data.hhRuleLabel) || 'Hydro Heroes rule') + '</div><ul>' + lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul></div>';
  }
  function gBlocks(bl) {
    var out = '', inList = 0;
    bl.forEach(function (b) {
      if (b[0] === 'rule') { if (inList) { out += '</ul>'; inList = 0; } out += gRule(b[1]); return; }
      if (b[0] === 'li') { if (!inList) { out += '<ul>'; inList = 1; } out += '<li>' + b[1] + '</li>'; return; }
      if (inList) { out += '</ul>'; inList = 0; } out += '<p>' + b[1] + '</p>';
    });
    return out + (inList ? '</ul>' : '');
  }
  function gSec(id, titleHtml, bodyHtml, cls, open) {
    return '<section class="section wg-sec ' + (cls || '') + (open ? ' open' : '') + '" id="' + esc(id) + '" data-sec="' + esc(id) + '"><button class="sec-head" aria-expanded="' + (open ? 'true' : 'false') + '"><span class="chev" aria-hidden="true">▶</span>' + titleHtml + '</button><div class="items wg-body">' + bodyHtml + '</div></section>';
  }
  var G = null; // { data, labels: id -> label, docs }
  function renderGuide(g) {
    clearHandlers(); view = 'guide'; document.title = 'IICRC Water Damage Guide · HHR Toolbox';
    G = { data: g }; var open = gOpen(), labels = {};
    g.intro.forEach(function (b) { labels[b.id] = 'Basics · ' + b.title; });
    g.categories.forEach(function (c) { labels[c.id] = c.short + ' overview'; c.materials.forEach(function (m) { labels[c.id + '-' + m.id] = c.short + ' · ' + m.name; }); });
    var disc = '<div class="wg-disc" role="note"><b>⚠️ Field reference only.</b> ' + esc(g.disclaimer) + '</div>';
    var h = backToGroup('guide');
    h += '<section class="hero"><h1>💧 ' + esc(g.title) + '</h1><p class="sub">' + esc(g.subtitle) + '</p><p class="hb-ver">' + esc(g.version) + '</p></section>' + disc;
    h += '<nav class="wg-nav" aria-label="Guide sections"><a href="#/guide/ask">🔎 Ask</a><a href="#/guide/basics">📖 Basics</a>' + g.categories.map(function (c) { return '<a class="' + c.color + '" href="#/guide/' + c.id + '">' + esc(c.short) + '</a>'; }).join('') + '</nav>';
    // Ask a question
    h += '<section class="wg-ask" id="ask"><h2 class="wg-h">Ask a question</h2><div class="search"><input id="gq" type="search" placeholder="e.g. can I save Cat 2 pad?" autocomplete="off" aria-label="Ask a water damage question"><button id="gqx" aria-label="Clear" hidden>×</button></div>';
    h += '<p class="wg-hint" id="gcount">' + g.qa.length + ' field questions answered on this phone. Type a few words.</p><div id="gres"></div>';
    h += '<button class="btn wide wg-benson" id="askBenson">💬 Not finding it? Ask Benson</button></section>';
    // Basics
    h += '<section class="wg-group" id="basics"><h2 class="ch-title">Basics every tech should know</h2>';
    g.intro.forEach(function (b) { h += gSec(b.id, '<span class="title">' + esc(b.title) + '</span>', gBlocks(b.blocks), '', open[b.id]); });
    h += '</section>';
    // Categories
    g.categories.forEach(function (c) {
      h += '<section class="wg-group wg-cat ' + c.color + '" id="' + c.id + '"><h2 class="ch-title">' + esc(c.name) + '</h2>';
      h += '<div class="wg-over"><p>' + esc(c.summary) + '</p><ul>' + c.approach.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul></div>';
      h += '<p class="wg-sub">Materials · ' + c.materials.length + ' cards</p>';
      c.materials.forEach(function (m) {
        var id = c.id + '-' + m.id;
        var others = g.categories.filter(function (o) { return o.id !== c.id; }).map(function (o) { return '<a href="#/guide/' + o.id + '-' + m.id + '">' + esc(o.short) + '</a>'; }).join(' · ');
        var body = '<dl class="wg-dl"><dt>Restorable?</dt><dd>' + esc(m.restore) + '</dd><dt>Cleaning / antimicrobial</dt><dd>' + esc(m.clean) + '</dd><dt>Drying approach</dt><dd>' + esc(m.dry) + '</dd><dt>Key notes</dt><dd>' + esc(m.notes) + '</dd></dl>' + gRule(m.hh) + '<p class="wg-other">Same material in ' + others + '</p>';
        h += gSec(id, '<span class="title">' + esc(m.name) + '</span><span class="pill ' + m.tone + '">' + esc(m.verdict) + '</span>', body, 'wg-mat', open[id]);
      });
      h += '</section>';
    });
    h += disc + '<p class="foot">Hydro Heroes Restoration · Centralia, WA<br>Plain-language summary of general IICRC S500 principles. Not the standard.</p>';
    APP.innerHTML = h;
    G = { data: g, labels: labels, docs: gIndex(g) };
    gShowDefault();
    APP.onclick = function (e) {
      var t = e.target.closest('.sec-head');
      if (t) { var sec = t.closest('.wg-sec'), o = !sec.classList.contains('open'); setOpen(sec, o); var st = gOpen(); if (o) st[sec.dataset.sec] = true; else delete st[sec.dataset.sec]; save('guide:open', st); return; }
      var a = e.target.closest('a[href^="#/guide/"]'); // same-hash re-click still jumps
      if (a && a.getAttribute('href') === location.hash) { e.preventDefault(); gJump(a.getAttribute('href').split('/')[2]); }
      var pick = e.target.closest('[data-q]'); if (pick) { $('#gq').value = pick.dataset.q; gSearch(pick.dataset.q); }
    };
    APP.oninput = function (e) { if (e.target.id === 'gq') gSearch(e.target.value); };
    $('#gqx').onclick = function () { $('#gq').value = ''; gSearch(''); };
    $('#askBenson').onclick = function () { askBenson($('#gq').value.trim()); };
  }
  function gJump(id) {
    var el = document.getElementById(id); if (!el) return;
    if (el.classList.contains('wg-sec') && !el.classList.contains('open')) { setOpen(el, true); var st = gOpen(); st[id] = true; save('guide:open', st); }
    setTimeout(function () { el.scrollIntoView({ block: 'start' }); el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 1600); }, 30);
  }
  // --- offline fuzzy search ---
  var STOP = 'a an the i is it to of and or for in on at do does can my we be if how what when why which who should need have has with this that are am from about get any its me you your our there will much many long until up'.split(' ').reduce(function (o, w) { o[w] = 1; return o; }, {});
  var SYN = { sheetrock: 'drywall', gypsum: 'drywall', wallboard: 'drywall', gyp: 'drywall', cushion: 'pad', padding: 'pad', underpad: 'pad', rug: 'carpet', carpeting: 'carpet',
    base: 'baseboard', trim: 'baseboard', molding: 'baseboard', moulding: 'baseboard', lvp: 'vinyl', lvt: 'vinyl', linoleum: 'vinyl', plank: 'vinyl', wood: 'hardwood', grey: 'gray',
    gear: 'ppe', protection: 'ppe', respirator: 'ppe', mask: 'ppe', suit: 'ppe', mould: 'mold', moldy: 'mold', mildew: 'mold', fan: 'air', fans: 'air', dehu: 'dehumidifier', dehus: 'dehumidifier',
    osb: 'subfloor', plywood: 'subfloor', slab: 'concrete', cement: 'concrete', stud: 'framing', studs: 'framing', joist: 'framing', couch: 'furniture', sofa: 'furniture', mattress: 'furniture',
    toss: 'discard', trash: 'discard', throw: 'discard', keep: 'save', salvage: 'save', restore: 'save', restorable: 'save', biocide: 'antimicrobial', disinfect: 'antimicrobial', sanitize: 'antimicrobial',
    hrs: 'hour', hr: 'hour', clean: 'clean', cutting: 'cut', abatement: 'asbestos', acm: 'asbestos' };
  function gTokens(text) {
    var t = String(text).toLowerCase().replace(/<[^>]+>/g, ' ')
      .replace(/\b(?:cat|cat[aeo]g\w*)\s*(1|2|3|one|two|three)\b/g, function (m, n) { return ' c' + ({ one: 1, two: 2, three: 3 }[n] || n) + ' '; })
      .replace(/\bclass\s*(1|2|3|4)\b/g, ' class$1 ').replace(/\bblack\s+water\b/g, ' c3 ').replace(/\b(?:gr[ae]y)\s+water\b/g, ' c2 ').replace(/\bclean\s+water\b/g, ' c1 ')
      .replace(/\bflood\s*-?\s*cut/g, ' floodcut ').replace(/\bsewage\b/g, ' sewage c3 ');
    var out = [];
    t.split(/[^a-z0-9%]+/).forEach(function (w) {
      if (!w || STOP[w]) return;
      if (SYN[w]) w = SYN[w];
      if (w.length > 4 && /ing$/.test(w)) w = w.slice(0, -3); else if (w.length > 4 && /ed$/.test(w)) w = w.slice(0, -2); else if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) w = w.slice(0, -1);
      if (SYN[w]) w = SYN[w];
      out.push(w);
    });
    return out;
  }
  function gIndex(g) {
    var docs = [];
    function bag(parts) { var m = {}; parts.forEach(function (p) { gTokens(p[0]).forEach(function (w) { m[w] = Math.max(m[w] || 0, p[1]); }); }); return m; }
    g.qa.forEach(function (q) { docs.push({ kind: 'qa', item: q, bag: bag([[q.q, 3], [q.k, 3], [q.a, 1], [(q.hh || []).join(' '), 1]]) }); });
    g.categories.forEach(function (c) { c.materials.forEach(function (m) { docs.push({ kind: 'card', id: c.id + '-' + m.id, bag: bag([[c.short, 2], [m.name, 3], [m.verdict, 1], [m.restore + ' ' + m.clean + ' ' + m.dry + ' ' + m.notes, 0.5]]) }); }); });
    return docs;
  }
  function lev1(a, b) { // true if edit distance <= 1
    if (Math.abs(a.length - b.length) > 1) return false; var i = 0, j = 0, e = 0;
    while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
    return e + (a.length - i) + (b.length - j) <= 1;
  }
  function gScore(qt, d) {
    var s = 0, hit = 0;
    qt.forEach(function (w) {
      var best = d.bag[w] || 0;
      if (!best) for (var k in d.bag) { var v = 0; if (w.length >= 3 && k.indexOf(w) === 0) v = 0.8; else if (w.length >= 5 && lev1(w, k)) v = 0.6; if (v) best = Math.max(best, d.bag[k] * v); }
      if (best) { s += best; hit++; }
    });
    return hit ? s * (hit / qt.length) : 0; // favor docs matching more of the words
  }
  function gLinks(ids) { return '<div class="wg-links">' + ids.map(function (id) { return '<a href="#/guide/' + esc(id) + '">→ ' + esc(G.labels[id] || id) + '</a>'; }).join('') + '</div>'; }
  function gQA(q) { return '<article class="wg-qa"><h3>' + esc(q.q) + '</h3><p>' + esc(q.a) + '</p>' + gRule(q.hh) + gLinks(q.links) + '</article>'; }
  function gShowDefault() {
    var pop = ['q01', 'q05', 'q12', 'q13', 'q14', 'q10', 'q07', 'q23'];
    $('#gres').innerHTML = '<p class="wg-sub">Common questions</p><div class="wg-chips">' + G.data.qa.filter(function (q) { return pop.indexOf(q.id) >= 0; }).map(function (q) { return '<button class="chip" data-q="' + esc(q.q) + '">' + esc(q.q) + '</button>'; }).join('') + '</div>';
  }
  function gSearch(raw) {
    var q = raw.trim(); $('#gqx').hidden = !q;
    var cnt = $('#gcount');
    if (!q) { cnt.textContent = G.data.qa.length + ' field questions answered on this phone. Type a few words.'; gShowDefault(); return; }
    var qt = gTokens(q); if (!qt.length) qt = q.toLowerCase().split(/\s+/);
    var scored = G.docs.map(function (d) { return { d: d, s: gScore(qt, d) }; }).filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s; });
    var qa = scored.filter(function (x) { return x.d.kind === 'qa'; }), cards = scored.filter(function (x) { return x.d.kind === 'card'; });
    var top = qa.length ? qa[0].s : 0; qa = qa.filter(function (x) { return x.s >= top * 0.45; }).slice(0, 6);
    var ctop = cards.length ? cards[0].s : 0; cards = cards.filter(function (x) { return x.s >= ctop * 0.6; }).slice(0, 4);
    cnt.textContent = qa.length ? qa.length + ' answer' + (qa.length > 1 ? 's' : '') + ' for “' + q + '”' : 'No saved answer for “' + q + '”. Try other words, or ask Benson below.';
    var h = qa.map(function (x) { return gQA(x.d.item); }).join('');
    if (cards.length) h += '<p class="wg-sub">Related material cards</p>' + gLinks(cards.map(function (x) { return x.d.id; }));
    $('#gres').innerHTML = h;
  }
  function askBenson(q) {
    var text = 'Question for Benson (IICRC water guide): ' + (q || '(type your question here)');
    if (navigator.share) { navigator.share({ title: 'Question for Benson', text: text }).catch(function (e) { if (e && e.name !== 'AbortError') copy(text); }); return; }
    if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) { location.href = 'sms:?&body=' + encodeURIComponent(text); return; }
    copy(text);
  }

  // ---------- boot ----------
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('SW registration failed', e); }); });
})();
