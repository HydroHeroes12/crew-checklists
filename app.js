/* Hydro Heroes Crew Checklists — plain JS, no build step.
   Checklists are JSON files listed in checklists/index.json. */
(function () {
  'use strict';
  var APP = document.getElementById('app');
  var PREFIX = 'hhc:';
  var cache = {};           // loaded checklist JSON by id
  var indexData = null;

  // ---------- helpers ----------
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function getJSON(url) { return fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }); }
  function load(key, dflt) { try { var v = localStorage.getItem(PREFIX + key); return v ? JSON.parse(v) : dflt; } catch (e) { return dflt; } }
  function save(key, val) { try { localStorage.setItem(PREFIX + key, JSON.stringify(val)); } catch (e) {} }
  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 2200); }
  function fmtDate(ts) { var d = new Date(ts); return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
  function newState() { return { checked: {}, qty: {}, low: {}, open: {}, startedAt: Date.now(), updatedAt: Date.now() }; }
  function getState(id) { var s = load('state:' + id, null); if (!s) { s = newState(); } ['checked', 'qty', 'low', 'open'].forEach(function (k) { s[k] = s[k] || {}; }); return s; }
  function putState(id, s) { s.updatedAt = Date.now(); save('state:' + id, s); }
  function allItems(cl) { var out = []; cl.categories.forEach(function (c) { c.items.forEach(function (it) { out.push({ cat: c, item: it }); }); }); return out; }
  function stats(cl, s) {
    var total = 0, done = 0, flagged = 0;
    allItems(cl).forEach(function (x) { total++; if (s.checked[x.item.id]) done++; if (s.low[x.item.id]) flagged++; });
    return { total: total, done: done, flagged: flagged, pct: total ? Math.round(done * 100 / total) : 0 };
  }
  function getChecklist(id) {
    if (cache[id]) return Promise.resolve(cache[id]);
    return getIndex().then(function (idx) {
      var entry = idx.checklists.filter(function (c) { return c.id === id; })[0];
      if (!entry) throw new Error('Checklist not found: ' + id);
      return getJSON(entry.file).then(function (cl) { cache[id] = cl; return cl; });
    });
  }
  function getIndex() { return indexData ? Promise.resolve(indexData) : getJSON('checklists/index.json').then(function (d) { indexData = d; return d; }); }

  // ---------- router ----------
  function route() {
    var h = location.hash.replace(/^#\/?/, '');
    var parts = h.split('/').filter(Boolean);
    window.scrollTo(0, 0);
    if (parts[0] === 'c' && parts[1]) {
      getChecklist(parts[1]).then(function (cl) { parts[2] === 'summary' ? renderSummary(cl) : renderChecklist(cl); }).catch(showError);
    } else {
      renderHome().catch(showError);
    }
  }
  function showError(e) { APP.innerHTML = '<div class="hero"><h1>Something went wrong</h1><p class="sub">' + esc(e.message) + '</p><p><a href="#/">Back to checklists</a></p></div>'; console.warn(e); }

  // ---------- home ----------
  function renderHome() {
    APP.onclick = null; APP.oninput = null;
    return getIndex().then(function (idx) {
      return Promise.all(idx.checklists.map(function (c) { return getChecklist(c.id).catch(function () { return null; }); })).then(function (lists) {
        var html = '<section class="hero"><h1>Crew Checklists</h1><p class="sub">Pick a checklist. Your progress saves on this phone, even offline.</p></section>';
        html += '<h2>Checklists</h2><div class="list">';
        idx.checklists.forEach(function (c, i) {
          var cl = lists[i], st = cl ? stats(cl, getState(c.id)) : { done: 0, total: 0, pct: 0 };
          html += '<a class="cl-card" href="#/c/' + esc(c.id) + '"><span class="ico" aria-hidden="true">' + esc(c.icon || '✅') + '</span><div><div class="t">' + esc(c.title) + '</div><div class="s">' + esc(c.subtitle || '') + ' · ' + st.done + ' / ' + st.total + ' done</div><div class="mini"><i style="width:' + st.pct + '%"></i></div></div><span class="go" aria-hidden="true">›</span></a>';
        });
        (idx.comingSoon || []).forEach(function (c) {
          html += '<div class="cl-card soon"><span class="ico" aria-hidden="true">' + esc(c.icon || '🕒') + '</span><div><div class="t">' + esc(c.title) + '</div><div class="s">Coming soon</div></div></div>';
        });
        html += '</div>' + a2hsCard() + '<p class="foot">Hydro Heroes Restoration · Centralia, WA</p>';
        APP.innerHTML = html;
        bindA2hs();
        document.title = 'HH Checklists · Hydro Heroes Restoration';
      });
    });
  }
  function isStandalone() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function a2hsCard() {
    if (isStandalone() || load('a2hsHidden', false)) return '';
    return '<section class="a2hs" id="a2hs"><button class="x" id="a2hsX" aria-label="Hide">×</button><h3>⚡ Add this app to your home screen</h3>' +
      '<div class="os">iPhone (Safari)</div><ol><li>Tap the <b>Share</b> button (square with up arrow).</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li></ol>' +
      '<div class="os">Android (Chrome)</div><ol><li>Tap the <b>⋮ menu</b> (top right).</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Tap <b>Install</b>.</li></ol>' +
      '<button class="btn bolt wide" id="installBtn" hidden>Install app</button><p class="sub" style="font-size:13px;color:var(--muted);margin:6px 0 0">Once added, it opens like an app and works without signal.</p></section>';
  }
  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredPrompt = e; var b = $('#installBtn'); if (b) b.hidden = false; });
  function bindA2hs() {
    var x = $('#a2hsX'); if (x) x.onclick = function () { save('a2hsHidden', true); $('#a2hs').remove(); };
    var b = $('#installBtn');
    if (b) { if (deferredPrompt) b.hidden = false; b.onclick = function () { if (!deferredPrompt) return; deferredPrompt.prompt(); deferredPrompt.userChoice.finally(function () { deferredPrompt = null; b.hidden = true; }); }; }
  }

  // ---------- checklist ----------
  function renderChecklist(cl) {
    var s = getState(cl.id);
    document.title = cl.title + ' · HH Checklists';
    var h = '<a class="back" href="#/">‹ All checklists</a>';
    h += '<section class="hero"><h1>' + esc(cl.title) + '</h1><p class="sub">' + esc(cl.subtitle || '') + '</p>' +
      '<div class="big" aria-live="polite"><span class="n" id="doneN">0</span><span class="of">/ <span id="totalN">0</span></span><span class="pct" id="pctN">0%</span></div>' +
      '<div class="caption" id="caption"></div><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" id="bar"><i id="barFill"></i></div>' +
      '<div class="flags" id="flags"></div>' +
      '<div class="ready" id="ready"><span class="bolt" aria-hidden="true">⚡</span><strong>' + esc(cl.readyMessage || 'All done!') + '</strong><p>Every item is checked. Nice work!</p><a class="btn primary wide" href="#/c/' + esc(cl.id) + '/summary" style="display:block;text-decoration:none">View summary &amp; share</a></div></section>';
    h += '<div class="tools"><div class="search"><input id="q" type="search" placeholder="Search items…" autocomplete="off" aria-label="Search items"><button id="qx" aria-label="Clear search" hidden>×</button></div>' +
      '<button class="btn" id="expandAll">Expand all</button><button class="btn" id="collapseAll">Collapse all</button></div>';
    cl.categories.forEach(function (c) {
      h += '<section class="section" data-cat="' + esc(c.id) + '"><button class="sec-head" aria-expanded="false"><span class="chev" aria-hidden="true">▶</span><span class="title">' + esc(c.name) + '</span><span class="count"></span><span class="done" aria-label="Section complete">✓</span></button><div class="sec-bar"><i></i></div><ul class="items">';
      c.items.forEach(function (it) {
        h += '<li class="item" data-id="' + esc(it.id) + '"><div class="row"><button class="check" role="checkbox" aria-checked="false" aria-label="' + esc(it.name) + '">✓</button>' +
          '<div class="label"><div class="name">' + esc(it.name) + '</div>' + (it.qty ? '<div class="req">Qty required: <b>' + esc(it.qty) + '</b></div>' : '') + '</div></div>' +
          '<div class="extra"><label class="qty">Qty on truck <input type="number" inputmode="numeric" min="0" step="1" aria-label="Qty on truck for ' + esc(it.name) + '"></label><button class="low" aria-pressed="false">Low / Missing</button></div></li>';
      });
      h += '</ul></section>';
    });
    h += '<div class="sticky-cta"><a class="btn primary wide" href="#/c/' + esc(cl.id) + '/summary" style="display:block;text-align:center;text-decoration:none">Finish &amp; summary ›</a></div>';
    h += '<div class="actions"><button class="btn danger wide" id="resetBtn">Start new check</button></div><p class="foot">Started ' + esc(fmtDate(s.startedAt)) + ' · saved on this phone</p>';
    APP.innerHTML = h;

    // initial state
    $all('.item', APP).forEach(function (li) {
      var id = li.dataset.id;
      setItem(li, !!s.checked[id], !!s.low[id]);
      var inp = $('input', li); if (s.qty[id] !== undefined && s.qty[id] !== '') inp.value = s.qty[id];
    });
    $all('.section', APP).forEach(function (sec) { setOpen(sec, !!s.open[sec.dataset.cat]); });
    refresh(cl, s, true);

    // events (delegated)
    APP.onclick = function (e) {
      var t = e.target.closest('button'); if (!t) return;
      var li = t.closest('.item'), sec = t.closest('.section');
      if (t.classList.contains('check')) {
        var id = li.dataset.id; s.checked[id] = !s.checked[id]; if (!s.checked[id]) delete s.checked[id];
        setItem(li, !!s.checked[id], !!s.low[id]); putState(cl.id, s); refresh(cl, s);
        if (navigator.vibrate && s.checked[id]) navigator.vibrate(10);
      } else if (t.classList.contains('low')) {
        var id2 = li.dataset.id; s.low[id2] = !s.low[id2]; if (!s.low[id2]) delete s.low[id2];
        setItem(li, !!s.checked[id2], !!s.low[id2]); putState(cl.id, s); refresh(cl, s);
      } else if (t.classList.contains('sec-head')) {
        var open = !sec.classList.contains('open'); setOpen(sec, open); s.open[sec.dataset.cat] = open; putState(cl.id, s);
      } else if (t.id === 'expandAll' || t.id === 'collapseAll') {
        var o = t.id === 'expandAll';
        $all('.section', APP).forEach(function (x) { setOpen(x, o); s.open[x.dataset.cat] = o; }); putState(cl.id, s);
      } else if (t.id === 'resetBtn') {
        if (confirm('Start a new check? This clears all checks, quantities and Low/Missing flags for this checklist.')) {
          var keep = { tech: s.tech, truck: s.truck }; var ns = newState(); ns.tech = keep.tech; ns.truck = keep.truck;
          putState(cl.id, ns); toast('New check started'); renderChecklist(cl);
        }
      } else if (t.id === 'qx') { $('#q').value = ''; filter(''); }
    };
    APP.oninput = function (e) {
      if (e.target.id === 'q') { filter(e.target.value); return; }
      var li = e.target.closest('.item'); if (!li) return;
      var v = e.target.value; if (v === '') delete s.qty[li.dataset.id]; else s.qty[li.dataset.id] = v;
      putState(cl.id, s);
    };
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
  function setItem(li, on, flag) {
    li.classList.toggle('on', on); li.classList.toggle('flag', flag);
    $('.check', li).setAttribute('aria-checked', on ? 'true' : 'false');
    $('.low', li).setAttribute('aria-pressed', flag ? 'true' : 'false');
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
    if (!initial && !wasReady && st.done === st.total) { toast('⚡ ' + (cl.readyMessage || 'All done!')); }
    cl.categories.forEach(function (c) {
      var sec = $('.section[data-cat="' + c.id + '"]', APP); if (!sec) return;
      var d = c.items.filter(function (it) { return s.checked[it.id]; }).length;
      $('.count', sec).textContent = d + ' / ' + c.items.length;
      $('.sec-bar i', sec).style.width = (c.items.length ? d * 100 / c.items.length : 0) + '%';
      sec.classList.toggle('complete', d === c.items.length);
    });
  }

  // ---------- summary ----------
  function buildReport(cl, s) {
    var st = stats(cl, s), flagged = [], unchecked = [];
    allItems(cl).forEach(function (x) {
      var it = x.item, onTruck = s.qty[it.id];
      if (s.low[it.id]) flagged.push({ it: it, cat: x.cat, onTruck: onTruck });
      else if (!s.checked[it.id]) unchecked.push({ it: it, cat: x.cat, onTruck: onTruck });
    });
    var lines = [];
    lines.push('Hydro Heroes Restoration: ' + cl.title);
    lines.push('Tech: ' + (s.tech || '(not entered)'));
    lines.push('Truck: ' + (s.truck || '(not entered)'));
    lines.push('Date: ' + fmtDate(Date.now()));
    lines.push('Checked: ' + st.done + ' / ' + st.total + ' (' + st.pct + '%)');
    lines.push('');
    function line(f) {
      var bits = [];
      if (f.it.qty) bits.push('need ' + f.it.qty);
      if (f.onTruck !== undefined && f.onTruck !== '') bits.push('have ' + f.onTruck);
      return '- ' + f.it.name + (bits.length ? ' (' + bits.join(', ') + ')' : '');
    }
    lines.push('LOW / MISSING (' + flagged.length + '):');
    if (flagged.length) flagged.forEach(function (f) { lines.push(line(f)); }); else lines.push('- None');
    if (unchecked.length) { lines.push(''); lines.push('NOT CHECKED (' + unchecked.length + '):'); unchecked.forEach(function (f) { lines.push(line(f)); }); }
    if (st.done === st.total) { lines.push(''); lines.push('⚡ ' + (cl.readyMessage || 'All done!')); }
    return { text: lines.join('\n'), flagged: flagged, unchecked: unchecked, st: st };
  }
  function renderSummary(cl) {
    APP.onclick = null; APP.oninput = null;
    var s = getState(cl.id);
    if (!s.tech) s.tech = load('lastTech', '');
    if (!s.truck) s.truck = load('lastTruck', '');
    document.title = 'Summary · ' + cl.title;
    var h = '<a class="back" href="#/c/' + esc(cl.id) + '">‹ Back to checklist</a>';
    h += '<section class="hero"><h1>' + esc(cl.title) + ' summary</h1><p class="sub" id="when"></p><div class="form">' +
      '<label>Tech name<input id="tech" autocomplete="name" placeholder="Your name" value="' + esc(s.tech || '') + '"></label>' +
      '<label>Truck name / number<input id="truck" placeholder="e.g. Truck 2" value="' + esc(s.truck || '') + '"></label></div></section>';
    h += '<div id="sumBody"></div>';
    h += '<div class="actions"><button class="btn bolt wide" id="shareBtn">📤 Share with the office</button><button class="btn wide" id="copyBtn">Copy text</button></div>';
    h += '<details class="sum-block"><summary><b>Message preview</b></summary><pre class="share" id="preview"></pre></details>';
    APP.innerHTML = h;
    function draw() {
      var r = buildReport(cl, s);
      $('#when').textContent = fmtDate(Date.now()) + ' · started ' + fmtDate(s.startedAt);
      function li(f) { return '<li><b>' + esc(f.it.name) + '</b> <span style="color:var(--muted)">· ' + esc(f.cat.name) + '</span><br><span style="font-size:13px;color:var(--muted)">Need ' + esc(f.it.qty || '—') + ' · On truck ' + esc(f.onTruck !== undefined && f.onTruck !== '' ? f.onTruck : '—') + '</span></li>'; }
      var b = '<div class="sum-block"><div class="stat"><div><b>' + r.st.done + ' / ' + r.st.total + '</b><span>Checked</span></div><div><b>' + r.st.pct + '%</b><span>Complete</span></div><div><b style="color:var(--warn)">' + r.flagged.length + '</b><span>Low / Missing</span></div></div></div>';
      b += '<div class="sum-block"><h3>⚠ Low / Missing</h3>' + (r.flagged.length ? '<ul>' + r.flagged.map(li).join('') + '</ul>' : '<p class="none">Nothing flagged.</p>') + '</div>';
      if (r.unchecked.length) b += '<details class="sum-block"><summary><b>Not checked yet (' + r.unchecked.length + ')</b></summary><ul>' + r.unchecked.map(li).join('') + '</ul></details>';
      $('#sumBody').innerHTML = b; $('#preview').textContent = r.text;
      return r;
    }
    draw();
    $('#tech').addEventListener('input', function (e) { s.tech = e.target.value.trim(); save('lastTech', s.tech); putState(cl.id, s); draw(); });
    $('#truck').addEventListener('input', function (e) { s.truck = e.target.value.trim(); save('lastTruck', s.truck); putState(cl.id, s); draw(); });
    $('#shareBtn').onclick = function () {
      var text = draw().text;
      if (navigator.share) {
        navigator.share({ title: cl.title + ' summary', text: text }).catch(function (err) { if (err && err.name !== 'AbortError') copy(text); });
      } else { copy(text); }
    };
    $('#copyBtn').onclick = function () { copy(draw().text); };
  }
  function copy(text) {
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      ta.remove(); toast(ok ? 'Copied! Paste it into a text to the office.' : 'Copy failed. Long-press the preview to copy.');
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { toast('Copied! Paste it into a text to the office.'); }, fallback);
    else fallback();
  }

  // ---------- boot ----------
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('SW registration failed', e); }); });
  }
})();
