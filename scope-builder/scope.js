/* HHR Toolbox > Scope Builder (v27u: walls and ceiling HEPA vacuuming defaults to Exposed framing. The tech picks Exposed framing, Exposed framing with sheathing wall, Light, or Detailed; the scope prints "HEPA vacuuming - " plus that option. Floors start at Light; subfloor starts at Detailed. v27t: Extra Cleaning is area first — square feet, % of the room, or cleaned the rest of the room minus the affected area — then the cleaning methods; fiberglass tub/surround checks shower trim; ceiling exhaust fan; LF drywall insulation can be less than the whole cut. Containment order is barrier, tension posts, canvas runners, then the rest; barrier starts at 40 SF and steps 10. v27l: layer button shows before a cut is picked, lath auto line shown on plaster layers; v27j: one wall / one ceiling entry with Additional layers; SF items start at 32 SF, +/- 8; v27i: insulation / auto lines get their own Room coverage %; v27g: Room coverage % for walls, ceilings, floor coverings and Clean walls / ceilings / floors; ceiling tiles; SF from Clean Claims; v27f: Contents section last + Office room pick; v27e: countertops + backsplash SF only; v27d: vanity auto sink + P-trap, vanity/cabinets LF only; v27b: Next room same items + quick entry; canvas runners; one room at a time; multi-cut walls; Bathroom and Kitchen sections). Client-side only.
   Catalog: scope-builder/catalog.json (make_scope_catalog.py). Wording from the RMS Water Scope Sheet.
   State: in memory only (v27q, Benson Dec 10: "clean slate every time"). Nothing is saved on the phone; old hhc:scope:* keys are wiped on load. */
(function () {
  'use strict';
  // v27q (Benson, Dec 10): no saved inspections, no saved room in progress. Opening the Scope Builder or switching to Final scope starts blank.
  // Wipe anything earlier versions saved (hhc:scope:v5 room in progress, hhc:scope:backup, hhc:scope:initials, older hhc:scope:* keys).
  function wipeSaved() {
    try { var ks = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf('hhc:scope:') === 0) ks.push(k); } ks.forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
  }
  wipeSaved();
  // v27n: scope type (Benson, Dec 8 11:16 AM).
  var STYPES = [{ k: 'initial', l: 'Initial inspection' }, { k: 'final', l: 'Final scope (work completed)' }];
  function stypeOf(st) { return (st || S).stype === 'final' ? 'final' : 'initial'; }
  function stypeLabel(st) { return stypeOf(st) === 'final' ? STYPES[1].l : STYPES[0].l; }
  function hasContent(st) { return !!(st && (st.entries.length || (st.custom || []).length || (st.name || '').trim() || (st.notes || '').trim() || Object.keys(st.rows || {}).some(function (r) { return num(st.rows[r]); }) || (st.xclean && st.xclean.mode))); }
  function stypeHtml() {
    var fin = stypeOf() === 'final', h = '<section class="sb-card sb-stype"><label>Scope type</label>' + chips('stype', '', '', STYPES, stypeOf(), 'sb-stypes');
    return h + '<p class="sb-hint">' + (fin ? 'Final scope starts blank. Enter the work completed in each room.' : 'Nothing is saved on this phone. Copy each room into Clean Claims before you leave it.') + '</p></section>';
  }
  var NAMES = ['Kitchen', 'Bathroom', 'Bedroom', 'Living Room', 'Hallway', 'Laundry', 'Utility Room', 'Basement', 'Crawlspace', 'Garage', 'Office']; // v27p: Utility Room + Crawlspace (Benson, Dec 9 8:20 PM). Room name only; the Crawlspace section is separate.
  var APP, CAT, S, CTX, TYPES = {};

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) && n > 0 ? n : 0; }
  function has(v) { return v !== '' && v != null; }
  function fmt(n) { return String(Math.round(n * 100) / 100); }
  function uid() { S.seq = (S.seq || 0) + 1; return 'x' + Date.now().toString(36) + S.seq; }
  function emptyState() { return { v: 5, stype: 'initial', name: '', entries: [], rows: {}, rsf: {}, rfr: {}, custom: [], notes: '', open: {}, seq: 0 }; }
  // v27q: always a blank scope; persist is a no-op (state lives in memory until the page closes).
  function loadState() { return emptyState(); }
  function persist() {}
  function persistNow() {}
  // v27j (Benson Dec 8): SF items start at 32 SF; +/- steps 8 SF.
  // v27t (Benson Dec 11): a row may set q0 (first + from 0) and step (its own +/-). Containment barrier: 40 SF, step 10. Other SF items stay 32 / 8.
  var SF0 = '32', SFSTEP = 8;
  function defQ(t) { return t.q0 || (t.unit === 'SF' && !t.measures && !t.units ? SF0 : ''); }
  // v27o: asks with on0 start switched on (sheet vinyl underlayment, Benson Dec 9).
  function askDefaults(t) { var a = {}; (t.asks || []).forEach(function (x) { if (x.on0) a[x.k] = { on: true }; }); return a; }
  function newEntry(t) { return { id: uid(), t: t.id, ms: {}, ml: [], mat: t.defm || null, v: t.defv || null, u: null, q: defQ(t), ask: askDefaults(t), layers: [], off: {}, addq: {}, area: '', dw: null, link: null, behind: '' }; }
  // v27o: Remove underlayment's cleaning lines are covered by another floor tear-out in the room (counted once, like Additional layers).
  function floorCovered(e) { var t = TYPES[e.t]; return !!t.under && S.entries.some(function (x) { var u = TYPES[x.t]; return x !== e && u && u.sec === 'floor' && !u.under && (u.addons || []).some(function (a) { return a.k === 'hepa'; }); }); }
  function ent(id) { return S.entries.filter(function (e) { return e.id === id; })[0]; }

  // ---------- quantities (only what the tech enters; auto lines follow the tear-out until edited) ----------
  // Wall cuts are multi-select: e.ms = { cutKey: qty } (By SF / 4 in / 2 ft / 4 ft in the same entry).
  function cutsOf(e) { var t = TYPES[e.t]; e.ms = e.ms || {}; return t.measures ? t.measures.filter(function (m) { return e.ms[m.k] != null; }) : []; }
  function cutSF(e, m) { if (perimOn(e, m)) return 0; var q = num(e.ms[m.k]); return m.h ? q * m.h : q; }
  // v27r (Benson, Dec 10): an LF flood cut can be a % of the room perimeter instead of LF (e.mp = { cutKey: pct }). The SF behind it comes from Clean Claims.
  function perimOn(e, m) { return !!(m.perim && e.mp && e.mp[m.k] != null); }
  function perimPhrase(e, m) { return fracPhrase(e.mp[m.k], m.perim.of); }
  function perimParts(e) { return TYPES[e.t].measures ? cutsOf(e).filter(function (m) { return perimOn(e, m); }).map(function (m) { return perimPhrase(e, m) + ' x ' + fmt(m.h) + ' ft high'; }) : []; }
  // v27r: appliance Detach / Detach & reset (e.rs). ', detach' becomes ', detach & reset' (or the item's own reset line).
  function rsLine(e, line) { var r = TYPES[e.t].reset; if (!r || !e.rs) return line; if (r.line && !TYPES[e.t].variants) return r.line; return line.replace(/, detach\b/, ', detach & reset'); }
  function unitOf(e) { var t = TYPES[e.t]; return t.measures ? 'SF' : (t.units ? (e.u || t.units[0]) : t.unit); }
  function matOf(e) { var t = TYPES[e.t]; return t.materials ? (t.materials.filter(function (x) { return x.k === e.mat; })[0] || null) : null; }
  // Line templates: {M} = material word, {MW} = capitalized material word.
  function mline(e) { var m = matOf(e); return (m && m.line) || TYPES[e.t].line; }
  function tpl(e, line) { if (!TYPES[e.t].materials) return line; var m = matOf(e); return line.replace('{MW}', m ? m.Word : '[choose one]').replace('{M}', m ? m.word : '[choose one]'); }
  function mainQty(e) { var t = TYPES[e.t]; return t.measures ? entrySF(e) : (t.whole && e.whole ? 0 : num(e.q)); }
  function entrySF(e) { var t = TYPES[e.t]; if (t.measures) return cutsOf(e).reduce(function (a, m) { return a + cutSF(e, m); }, 0); if (t.whole && e.whole) return 0; return num(e.q); }
  // v27g: Room coverage (walls, ceiling, floor coverings, Clean walls / ceilings / floors): % of the room (chips 25/50/75/100 or typed 1-100). No SF here: the bot takes it from the Clean Claims room measurements.
  var CC = 'SF from Clean Claims room measurements', PCT = ['25', '50', '75', '100'];
  function ccFor(u) { return u === 'LF' ? 'LF from Clean Claims room measurements' : CC; }  // v27r: LF room coverage (room perimeter)
  function pctOk(v) { var n = num(v); return n > 0 && n <= 100 ? n : 0; }
  function fracPhrase(v, of) { var n = pctOk(v); return (n ? fmt(n) + '%' : '[enter %]') + ' of ' + of; }
  // Room-coverage lines drop the trailing ', bag for disposal' and add the % phrase (Benson's wording).
  function covName(name, sc) { return name.replace(/,\s*(cut and )?bag for disposal$/, '') + ', ' + sc; }
  function wholeDef(e) { var t = TYPES[e.t]; if (t.measures) { var m = t.measures.filter(function (x) { return x.whole && e.ms && e.ms[x.k] != null; })[0]; return m ? m.whole : null; } return t.whole && e.whole ? t.whole : null; }
  function scopeOf(e, own) { var w = wholeDef(e); return w ? fracPhrase(has(own) ? own : e.fr, w.of) : null; }
  // v27r: room coverage plus any perimeter-% flood cuts (what follow-on SF lines use).
  // v27s (Benson, Dec 10 1:01 PM): Extra Cleaning > Room coverage. S.ccov = { on, s: { w|c|f: pct } }. A picked surface's cleaning lines print as % of the room
  // and replace the tear-out-based cleaning lines (and Extra Cleaning lines) for that surface, so nothing is counted twice.
  function covDef() { var c = CAT.sections.filter(function (x) { return x.cover; })[0]; return c ? c.cover : null; }
  function ccOn(k) { return !!(S.ccov && S.ccov.on && S.ccov.s && S.ccov.s[k] != null); }
  function ccActive() { var d = covDef(); return d ? d.surfaces.filter(function (x) { return ccOn(x.k); }) : []; }
  function xcleanDef() { var c = CAT.sections.filter(function (x) { return x.flow; })[0]; return c ? c.flow : null; }
  function joinWords(a) { if (!a || a.length < 2) return (a && a[0]) || ''; if (a.length === 2) return a[0] + ' and ' + a[1]; return a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  // v27t: % of the room replaces tear-out cleaning for the methods the tech picked (counted once). Square feet and "rest of the room" do not — those are extra, and the rest-of-room lines say minus the affected area.
  function ccRepl() {
    var d = xcleanDef(), x = S.xclean, r = {};
    if (!d || !x || x.mode !== 'pct' || !x.s || !x.m) return r;
    d.surfaces.forEach(function (s) {
      if (x.s[s.k] == null) return;
      d.methods.forEach(function (m) {
        if (!x.m[m.k]) return;
        if (m.k === 'hepa') { r['hepa:' + s.k] = 1; return; }
        if (s.lines && s.lines[m.k]) r[s.lines[m.k]] = 1;
        if (s.replaces && s.replaces[m.k]) r[s.replaces[m.k]] = 1;
      });
    });
    return r;
  }
  function scAll(e, own) { var p = [scopeOf(e, own)].concat(perimParts(e)).filter(Boolean); return p.length ? p.join(' + ') : null; }
  // v27i: insulation and the coverage-based auto lines can have their own % (default = the covering's %). Benson: whole room of drywall, one insulated wall.
  var OPENP = {};  // auto-line % pickers the tech opened with "edit" (not saved)
  // v27j: Additional layers on the one wall / one ceiling entry (e.ml = [{ mat, q, pct }]). A layer repeats the primary's cuts / SF / room coverage
  // unless its own SF or % is entered. Cleaning, HEPA, anti-microbial and insulation come from the primary only (never summed across layers).
  function matBy(e, k) { return (TYPES[e.t].materials || []).filter(function (x) { return x.k === k; })[0] || null; }
  function tplM(line, m) { return line.replace('{MW}', m ? m.Word : '[choose one]').replace('{M}', m ? m.word : '[choose one]'); }
  function mlLines(e, L) {
    var t = TYPES[e.t], lath = (t.addons || []).filter(function (a) { return a.k === 'lath'; })[0];
    (e.ml || []).forEach(function (ly) {
      var m = matBy(e, ly.mat), w = wholeDef(e), sc = w ? fracPhrase(has(ly.pct) ? ly.pct : e.fr, w.of) : null, lq, scp = sc;
      var base = t.measures ? t.measures.filter(function (x) { return x.k === 'sf'; })[0].line : ((m && m.line) || t.line);
      if (has(ly.q)) { lq = num(ly.q); L.push(wln(tplM(base, m), lq, 'SF', sc)); }
      else if (t.measures) { lq = entrySF(e); scp = [sc].concat(perimParts(e)).filter(Boolean).join(' + ') || null; cutsOf(e).forEach(function (c) { var nm = tplM(c.line, m), mq = num(e.ms[c.k]); if (c.whole) L.push('- ' + covName(nm, sc) + ' - ' + CC); else if (perimOn(e, c)) L.push('- ' + covName(nm, perimPhrase(e, c)) + ' - ' + ccFor('LF')); else L.push(c.h ? (mq ? '- ' + nm + ': ' + fmt(mq) + ' LF x ' + fmt(c.h) + ' ft = ' + fmt(cutSF(e, c)) + ' SF' : '- ' + nm + ': qty ?') : ln(nm, mq, 'SF')); }); }
      else { lq = entrySF(e); L.push(wln(tplM(base, m), lq, 'SF', t.whole && e.whole ? sc : null)); }
      if (lath && ly.mat === 'plaster' && !ly.nolath) L.push(wln(lath.line, lq, 'SF', scp));
    });
  }
  var OPENL = {};
  function mlHtml(e) {
    var t = TYPES[e.t], h = '', w = wholeDef(e);
    (e.ml || []).forEach(function (ly, i) {
      var opts = t.materials.filter(function (x) { return x.k !== e.mat; }), key = e.id + '|' + i, own = has(ly.q) || has(ly.pct);
      h += '<div class="sb-ask sb-mlayer' + (ly.mat && ly.mat !== e.mat ? '' : ' need') + '"><div class="sb-pq">' + esc(t.mlayers.label) + ' ' + (i + 1) + ': what was it? <button type="button" class="sb-del" data-act="mldel" data-e="' + e.id + '" data-k="' + i + '" aria-label="Remove layer">×</button></div>' + chips('mlmat', e.id, String(i), opts, ly.mat);
      if (ly.mat === 'plaster') { var lon = !ly.nolath; h += '<div class="sb-auto sb-mlauto"><div class="sb-addw' + (lon ? ' on' : '') + '"><button type="button" class="sb-add' + (lon ? ' on' : '') + '" data-act="mllath" data-e="' + e.id + '" data-k="' + i + '" aria-pressed="' + lon + '"><span class="sb-box">' + (lon ? '✓' : '') + '</span><span class="sb-lab">Tear out lath, bag for disposal</span><span class="sb-tag">auto</span></button><div class="sb-hint">Same amount as this plaster layer.</div></div></div>'; }
      h += '<button type="button" class="linkish sb-pedit" data-act="mlopen" data-e="' + e.id + '" data-k="' + i + '">' + (own ? 'Own amount' + (has(ly.q) ? ': ' + fmt(num(ly.q)) + ' SF' : '') + (has(ly.pct) ? ' ' + fmt(pctOk(ly.pct)) + '%' : '') : 'Same amount as above') + ' · edit</button>';
      if (OPENL[key]) {
        h += '<div class="sb-fl"><span class="sb-fn">Square feet (leave blank = same as above)</span>' + stepper('mlq', key, num(ly.q), 'SF', t.mlayers.label + ' square feet', has(ly.q) ? '<button type="button" class="linkish sb-reset" data-act="mlreset" data-e="' + e.id + '" data-k="' + i + '">↺ same as above</button>' : '') + '</div>';
        if (w) h += '<div class="sb-ask sb-frac"><div class="sb-pq">' + esc(t.mlayers.label) + ': % of ' + esc(w.of) + '</div>' + pctChips('mlpct', e.id, String(i), has(ly.pct) ? ly.pct : e.fr) + pctBox('data-mlpct', key, ly.pct, t.mlayers.label + ' %') + '</div>';
      }
      h += '</div>';
    });
    return h + '<button type="button" class="sb-addlayer" data-act="mladd" data-e="' + e.id + '">' + esc(t.mlayers.add) + '</button>';
  }
  function askPct(e, a) { var st = e.ask[a.k] || {}; return st.pct; }
  // v27t: LF drywall. Measured cuts default insulation to 100% of that SF (st.dp). Perimeter-% cuts default to the drywall cut's % (st.mp) and use the same chips as room coverage.
  function insPerimCuts(e) { var t = TYPES[e.t]; return t.measures ? cutsOf(e).filter(function (m) { return perimOn(e, m); }) : []; }
  function insMeasCuts(e) { var t = TYPES[e.t]; return t.measures ? cutsOf(e).filter(function (m) { return !m.whole && !perimOn(e, m); }) : []; }
  function insCutPct(e, a, m) { var mp = (e.ask[a.k] || {}).mp || {}; return mp[m.k] != null ? mp[m.k] : (e.mp || {})[m.k]; }
  function askScope(e, a) {
    var per = insPerimCuts(e).map(function (m) { return fracPhrase(insCutPct(e, a, m), m.perim.of) + ' x ' + fmt(m.h) + ' ft high'; });
    var p = [scopeOf(e, askPct(e, a))].concat(per).filter(Boolean);
    return p.length ? p.join(' + ') : null;
  }
  function adPct(e, a) { return (e.addp || {})[a.k]; }
  // A line whose amount is (part of) the room: '- line, 1/2 of room - SF from Clean Claims room measurements', or measured SF + the room part.
  function wln(name, q, unit, sc) { if (!sc) return ln(name, q, unit); return q ? '- ' + name + ': ' + fmt(q) + ' ' + unit + ' + ' + sc + ' - ' + ccFor(unit) : '- ' + covName(name, sc) + ' - ' + ccFor(unit); }
  function areaQty(e) { var t = TYPES[e.t]; if (has(e.area)) return num(e.area); return mainQty(e) * ((t.area.est || {})[unitOf(e)] || 0); }
  function followBase(e) { return TYPES[e.t].area ? areaQty(e) : entrySF(e); }
  // Auto line on/off: the tech's own choice wins; otherwise lines with offFor start OFF for those variants (e.g. carpet pad when carpet is detached).
  // Count rows with a fixed size (canvas runners: 4 ft x 15 ft = 60 SF each). SF follows the count until the tech edits it.
  function rowSF(row) { S.rsf = S.rsf || {}; return has(S.rsf[row.id]) ? num(S.rsf[row.id]) : num(S.rows[row.id]) * row.per; }
  function rowLine(row) { var q = num(S.rows[row.id]), sf = rowSF(row), u = row.per_unit || 'EA'; return has(S.rsf[row.id]) ? '- ' + row.line + ': ' + fmt(sf) + ' SF (' + fmt(q) + ' ' + u + ')' : '- ' + row.line + ': ' + fmt(q) + ' ' + u + ' x ' + fmt(row.per) + ' SF = ' + fmt(sf) + ' SF'; }
  // "Next room, same items": keep every item and its choices, clear the numbers the tech typed (counts that start at 1 go back to 1).
  function sameItems(st) {
    var n = emptyState(); n.open = st.open || {}; n.seq = st.seq || 0; n.stype = stypeOf(st);
    n.entries = st.entries.map(function (e) {
      var t = TYPES[e.t], ms = {}, ask = {};
      Object.keys(e.ms || {}).forEach(function (k) { ms[k] = k === 'sf' ? SF0 : ''; });
      Object.keys(e.ask || {}).forEach(function (k) { var a = e.ask[k]; ask[k] = { on: a.on, o: a.o, q: '' }; });
      return { id: e.id, t: e.t, ms: ms, mat: e.mat, v: e.v, u: e.u, whole: e.whole || false, fr: null, mp: Object.keys(e.mp || {}).reduce(function (o, k) { o[k] = ''; return o; }, {}), rs: !!e.rs, hv: e.hv || '', ml: (e.ml || []).map(function (l) { return { mat: l.mat, q: '', pct: '', nolath: l.nolath }; }), q: defQ(t), ask: ask, layers: (e.layers || []).map(function () { return ''; }), off: JSON.parse(JSON.stringify(e.off || {})), addq: {}, area: '', behind: '' };
    });
    n.custom = (st.custom || []).map(function (c) { return { d: c.d, q: '', u: c.u }; });
    var TOGR = {}; CAT.sections.forEach(function (s) { (s.rows || []).forEach(function (r) { if (r.tog) TOGR[r.id] = 1; }); });
    n.rfr = {}; Object.keys(st.rows || {}).forEach(function (r) { if (TOGR[r] && num(st.rows[r]) > 0) n.rows[r] = '1'; });
    if (st.ccov && st.ccov.on) { n.ccov = { on: true, s: {} }; Object.keys(st.ccov.s || {}).forEach(function (k) { n.ccov.s[k] = ''; }); }
    if (st.xclean && st.xclean.mode) { var xs = {}; Object.keys(st.xclean.s || {}).forEach(function (k) { xs[k] = ''; }); n.xclean = { mode: st.xclean.mode, s: xs, m: JSON.parse(JSON.stringify(st.xclean.m || {})), hv: JSON.parse(JSON.stringify(st.xclean.hv || {})) }; }
    n.quick = true; n.keptRows = Object.keys(st.rows || {}).filter(function (r) { return num(st.rows[r]) > 0; });
    return n;
  }
  function addonOff(e, a) { if (e.off[a.k] != null) return !!e.off[a.k]; return !!(a.offFor && e.v && a.offFor.indexOf(e.v) >= 0); }
  function addonQty(e, a) { return has(e.addq[a.k]) ? num(e.addq[a.k]) : (a.q != null ? a.q : followBase(e)); }
  function addonUnit(a) { return a.unit || 'SF'; }
  function unitLabel(u) { return { LF: 'Linear feet', SF: 'Square feet', HR: 'Hours', MO: 'Months' }[u] || 'How many'; }
  function askQty(e, a) {
    var st = e.ask[a.k] || {};
    if (has(st.q)) return num(st.q);
    var base = a.def === 'sf' ? entrySF(e) : 0;
    if (a.def === 'sf' && has(st.dp)) { var p = pctOk(st.dp); if (p) return Math.round(base * p) / 100; }
    return base;
  }
  // Some toggles and auto lines only apply to one material (e.g. the lath line only on plaster).
  function askShown(e, a) { return !a.onlyMat || e.mat === a.onlyMat; }
  function askOpt(e, a) { var st = e.ask[a.k] || {}; return a.opts ? (a.opts.filter(function (o) { return o.k === st.o; })[0] || null) : null; }
  function layerQty(e, i) { if (has(e.layers[i])) return num(e.layers[i]); return i === 0 ? entrySF(e) : layerQty(e, i - 1); }

  // v27u (Benson, Dec 12): HEPA vacuuming type. Walls and ceilings start at Exposed framing (was the light / stud-wall wording).
  // Light stays available for floors and finished surfaces. Detailed stays available (subfloor starts there; it was the ceiling joist line).
  var HEPA = [
    { k: 'exposed', l: 'Exposed framing' },
    { k: 'sheathing', l: 'Exposed framing with sheathing wall' },
    { k: 'light', l: 'Light' },
    { k: 'detailed', l: 'Detailed' }
  ];
  function hepaOpt(k) { for (var i = 0; i < HEPA.length; i++) if (HEPA[i].k === k) return HEPA[i]; return null; }
  function hepaKey(stored, def) { var k = stored || def || 'exposed'; return hepaOpt(k) ? k : (hepaOpt(def) ? def : 'exposed'); }
  function hepaPhrase(key, surf) { var o = hepaOpt(key) || HEPA[0]; return 'HEPA vacuuming - ' + o.l + (surf ? ', ' + surf : ''); }
  function surfHepaDef(s) { return (s && s.hepa) || (s && s.k === 'f' ? 'light' : 'exposed'); }
  function addonLine(e, a) { if (!a || a.k !== 'hepa') return a ? a.line : ''; return hepaPhrase(hepaKey(e && e.hv, a.def), a.surf); }
  function xHepaKey(s) { var hv = S.xclean && S.xclean.hv; return hepaKey(hv && hv[s.k], surfHepaDef(s)); }
  function xLineName(s, m) { return m.k === 'hepa' ? hepaPhrase(xHepaKey(s), s.surf || s.word) : s.lines[m.k]; }

  // ---------- output text ----------
  function ln(name, q, unit) { return '- ' + name + ': ' + (q ? fmt(q) + ' ' + unit : 'qty ?'); }
  function entryLines(e, follow) {
    var t = TYPES[e.t], L = [], q = mainQty(e), sf = entrySF(e), u = unitOf(e), nm, beh = e.behind ? ' behind ' + e.behind : '';
    function withBeh(line) { return beh ? line.replace(/^([^,]+)/, '$1' + beh) : line; }
    if (t.measures) {
      var cs = cutsOf(e);
      if (!cs.length) { L.push('- ' + withBeh(t.title) + ': measure ?'); return L; }
      cs.forEach(function (m) { var mq = num(e.ms[m.k]); nm = withBeh(tpl(e, m.line)); if (m.whole) { L.push('- ' + covName(nm, scopeOf(e)) + ' - ' + CC); return; } if (perimOn(e, m)) { L.push('- ' + covName(nm, perimPhrase(e, m)) + ' - ' + ccFor('LF')); return; } L.push(m.h ? (mq ? '- ' + nm + ': ' + fmt(mq) + ' LF x ' + fmt(m.h) + ' ft = ' + fmt(cutSF(e, m)) + ' SF' : '- ' + nm + ': qty ?') : ln(nm, mq, 'SF')); });
    } else if (t.variants) {
      var v = t.variants.filter(function (x) { return x.k === e.v; })[0];
      L.push(wln(v ? rsLine(e, tpl(e, v.line)) : t.title + ' [choose one]', q, u, t.whole && e.whole ? scopeOf(e) : null));
    } else L.push(wln(withBeh(rsLine(e, tpl(e, mline(e)))), q, u, t.whole && e.whole ? scopeOf(e) : null));
    var sc = scopeOf(e);
    if (!q && !scAll(e)) return L;
    if (t.layers) e.layers.forEach(function (x, i) { L.push(wln(t.layers.line, layerQty(e, i), 'SF', sc)); });
    (t.addons || []).forEach(function (a) { if (a.main && askShown(e, a) && !addonOff(e, a)) L.push(wln(addonLine(e, a), addonQty(e, a), addonUnit(a), a.q == null ? scAll(e, adPct(e, a)) : null)); });
    if (t.mlayers) mlLines(e, L);
    (t.asks || []).forEach(function (a) { var st = e.ask[a.k]; if (askShown(e, a) && st && st.on) { var op = askOpt(e, a); L.push(wln(a.opts ? (op ? op.line : a.label + ' [choose one]') : a.line, askQty(e, a), a.unit, a.def === 'sf' ? askScope(e, a) : null)); } });
    var fcov = floorCovered(e);
    (t.addons || []).forEach(function (a) { if (a.main || !askShown(e, a) || addonOff(e, a) || fcov) return; follow(addonLine(e, a), addonQty(e, a), scAll(e, adPct(e, a)), false, (a.k === 'hepa' && a.rk) ? ('hepa:' + a.rk) : null); });
    return L;
  }
  // v27t: Extra Cleaning is one block. Area (SF, % of the room, or the rest of the room) plus every method picked.
  function xcleanLines() {
    var d = xcleanDef(), x = S.xclean;
    if (!d || !x || !x.mode) return [];
    var surfs = d.surfaces.filter(function (s) { return x.s && x.s[s.k] != null; });
    var meths = d.methods.filter(function (m) { return x.m && x.m[m.k]; });
    if (!surfs.length || !meths.length) return ['- Additional cleaning: [choose one]'];
    var L = [];
    if (x.mode === 'rest') {
      L.push('Cleaned the rest of the room - ' + joinWords(surfs.map(function (s) { return s.word; })) + ', minus the affected area already accounted for');
      surfs.forEach(function (s) { meths.forEach(function (m) { L.push('- ' + xLineName(s, m) + ', rest of the room, minus the affected area already accounted for'); }); });
      return L;
    }
    if (x.mode === 'sf') {
      L.push('Additional area - ' + joinWords(surfs.map(function (s) { var q = num(x.s[s.k]); return q ? s.word + ' ' + fmt(q) + ' SF' : s.word; })));
      surfs.forEach(function (s) { var q = num(x.s[s.k]); meths.forEach(function (m) { L.push(ln(xLineName(s, m), q, 'SF') + ' (additional area)'); }); });
      return L;
    }
    L.push('Room coverage - ' + joinWords(surfs.map(function (s) { return s.word; })));
    surfs.forEach(function (s) { var sc = fracPhrase(x.s[s.k], s.of); meths.forEach(function (m) { L.push(wln(xLineName(s, m), 0, 'SF', sc)); }); });
    return L;
  }
  // Follow-on work (HEPA, clean, anti-microbial) from every tear-out is merged by line,
  // so the same surface never gets two lines. % of the room replaces those lines (ccRepl).
  function roomText() {
    var L = ['Scope type: ' + stypeLabel(), (S.name || '').trim() ? S.name.trim().toUpperCase() : 'ROOM'], fol = [], idx = {}, REPL = ccRepl();
    function follow(line, q, sc, force, rk) { if (!force && rk && REPL[rk]) return; if (!force && !rk && REPL[line]) return; if (!q && !sc) return; if (idx[line] == null) { idx[line] = fol.length; fol.push({ line: line, q: 0, sc: [] }); } var f = fol[idx[line]]; f.q += q || 0; if (sc && f.sc.indexOf(sc) < 0) f.sc.push(sc); }
    var any = false;
    CAT.sections.forEach(function (s) {
      var lines = [];
      if (s.kind === 'entries') S.entries.forEach(function (e) { if (TYPES[e.t].sec === s.id) entryLines(e, follow).forEach(function (x) { lines.push(x); }); });
      else (s.rows || []).forEach(function (row) { var q = num(S.rows[row.id]); if (!q) return; if (row.tog) { follow(row.line, 0, fracPhrase((S.rfr || {})[row.id], row.of)); return; } if (row.follow) follow(row.line, q); else if (row.per) lines.push(rowLine(row)); else lines.push('- ' + row.line + ': ' + fmt(q) + ' ' + row.unit); });
      if (s.flow) xcleanLines().forEach(function (x) { lines.push(x); });
      if (lines.length) { any = true; L.push(''); L.push(s.title + ':'); lines.forEach(function (x) { L.push(x); }); }
    });
    ccActive().forEach(function (x) { x.lines.forEach(function (l) { follow(l, 0, fracPhrase(S.ccov.s[x.k], x.of), true); }); });
    if (fol.length) { any = true; L.push(''); L.push('Cleaning / Anti-microbial:'); fol.forEach(function (f) { L.push(wln(f.line, f.q, 'SF', f.sc.join(' + ') || null)); }); }
    var cl = S.custom.filter(function (c) { return (c.d || '').trim(); });
    if (cl.length) { any = true; L.push(''); L.push('Other:'); cl.forEach(function (c) { var q = num(c.q); L.push('- ' + c.d.trim() + ': ' + (q ? fmt(q) + ' ' + (c.u || 'EA') : 'qty ?')); }); }
    if (!any) { L.push(''); L.push('(nothing added yet)'); }
    if ((S.notes || '').trim()) { L.push(''); L.push('Notes: ' + S.notes.trim()); }
    return L.join('\n');
  }
  function copyText(t) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
    return new Promise(function (res, rej) {
      var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta); ok ? res() : rej(new Error('copy failed'));
    });
  }
  function missingCount(txt) { return (txt.match(/qty \?|measure \?|\[choose one\]|\[enter %\]/g) || []).length; }

  // ---------- rendering ----------
  var ATTR = { mlq: 'data-mlq', mlpct: 'data-mlpct', pct: 'data-pct', rpct: 'data-rpct', apct: 'data-apct', adpct: 'data-adpct', rsf: 'data-rsf', q: 'data-q', mq: 'data-mq', aq: 'data-aq', lq: 'data-lq', ar: 'data-ar', ad: 'data-ad', row: 'data-row', cpct: 'data-cpct', ccovp: 'data-ccovp', xcsf: 'data-xcsf', xcpct: 'data-xcpct', adp: 'data-adp', ipct: 'data-ipct' };
  function stepper(kind, key, val, unit, label, extra) {
    return '<div class="sb-qty"><button type="button" class="sb-step" data-act="step" data-k="' + kind + '" data-key="' + key + '" data-d="-1" aria-label="Less">−</button>' +
      '<input type="text" inputmode="decimal" class="sb-qin" ' + ATTR[kind] + '="' + key + '" value="' + (val ? fmt(val) : '') + '" placeholder="' + (kind === 'row' ? '0' : 'qty') + '" aria-label="' + esc(label) + '">' +
      '<button type="button" class="sb-step" data-act="step" data-k="' + kind + '" data-key="' + key + '" data-d="1" aria-label="More">+</button><span class="sb-u">' + unit + '</span>' + (extra || '') + '</div>';
  }
  function xText(e, m) { return m.h ? '<span class="sb-x" data-sfx="' + e.id + '|' + m.k + '">x ' + fmt(m.h) + ' ft = <b>' + fmt(cutSF(e, m)) + ' SF</b></span>' : ''; }
  function chips(act, eid, k, opts, sel, cls) {
    return '<div class="sb-opts' + (cls ? ' ' + cls : '') + '">' + opts.map(function (o) { return '<button type="button" class="sb-opt' + (sel === o.k ? ' sel' : '') + '" data-act="' + act + '" data-e="' + eid + '" data-k="' + (k || '') + '" data-v="' + esc(o.k) + '">' + esc(o.l) + '</button>'; }).join('') + '</div>';
  }
  // Exposed framing and the sheathing option span the row; Light and Detailed sit side by side.
  function hepaChips(act, eid, k, sel) {
    return '<div class="sb-opts sb-hepa" role="radiogroup" aria-label="HEPA vacuuming type">' + HEPA.map(function (o) {
      var on = sel === o.k, wide = o.k === 'exposed' || o.k === 'sheathing';
      return '<button type="button" class="sb-opt' + (on ? ' sel' : '') + (wide ? ' sb-hwide' : '') + '" role="radio" aria-checked="' + (on ? 'true' : 'false') + '" data-act="' + act + '" data-e="' + (eid || '') + '" data-k="' + (k || '') + '" data-v="' + o.k + '">' + esc(o.l) + '</button>';
    }).join('') + '</div>';
  }
  // Own-% picker for an insulation toggle or auto line: chips show the % in use; 'match' returns it to the covering's %.
  function ownPctHtml(e, a, act, attr, own, label) { var w = wholeDef(e), eff = has(own) ? own : e.fr, key = e.id + '|' + a.k;
    return '<div class="sb-ask sb-frac sb-ownp' + (pctOk(eff) ? '' : ' need') + '"><div class="sb-pq">' + esc(label) + ': % of ' + esc(w.of) + (has(own) ? ' <button type="button" class="linkish sb-reset" data-act="' + act + 'r" data-e="' + e.id + '" data-k="' + a.k + '">↺ match ' + esc(fracPhrase(e.fr, w.of).replace(/ of .*/, '')) + '</button>' : ' <span class="sb-pqs">(same as the tear-out unless you change it)</span>') + '</div>' +
      pctChips(act, e.id, a.k, eff) + pctBox(attr, key, own, label + ' %') + '</div>'; }
  function insPerimHtml(e, a) {
    return insPerimCuts(e).map(function (m) {
      var own = ((e.ask[a.k] || {}).mp || {})[m.k], eff = insCutPct(e, a, m), kk = a.k + '|' + m.k;
      return '<div class="sb-ask sb-frac' + (pctOk(eff) ? '' : ' need') + '"><div class="sb-pq">' + esc(a.label) + ', ' + esc(m.l) + ' cut: % of room perimeter' + (own != null ? ' <button type="button" class="linkish sb-reset" data-act="inspctr" data-e="' + e.id + '" data-k="' + kk + '">↺ match this cut</button>' : ' <span class="sb-pqs">(same as this cut unless you change it)</span>') + '</div>' +
        pctChips('inspct', e.id, kk, eff) + pctBox('data-ipct', e.id + '|' + kk, own != null ? own : (PCT.indexOf(String(eff)) < 0 ? eff : ''), a.label + ' ' + m.l + ' %') + '</div>';
    }).join('');
  }
  function insMeasHtml(e, a) {
    var st = e.ask[a.k] || {}, custom = has(st.q), eff = custom ? '' : (has(st.dp) ? st.dp : '100');
    var h = '<div class="sb-ask sb-frac' + (custom || pctOk(eff) ? '' : ' need') + '"><div class="sb-pq">' + esc(a.label) + ': % of this removal';
    if (custom || (has(st.dp) && pctOk(st.dp) !== 100)) h += ' <button type="button" class="linkish sb-reset" data-act="askdpr" data-e="' + e.id + '" data-k="' + a.k + '">↺ 100% of the removal</button>';
    else h += ' <span class="sb-pqs">(100% of the removal unless you change it)</span>';
    h += '</div>' + pctChips('askdp', e.id, a.k, eff) + pctBox('data-adp', e.id + '|' + a.k, custom ? '' : (has(st.dp) ? st.dp : ''), 'Insulation % of this removal') + '<div class="sb-hint">100% is the whole tear-out. Pick less if only some of it had insulation, or type the square feet.</div></div>';
    h += '<div class="sb-fl"><span class="sb-fn">' + esc(a.label) + ' square feet</span>' + stepper('aq', e.id + '|' + a.k, askQty(e, a), a.unit, a.label, '') + '</div>';
    return h;
  }
  function onlyRoom(e) { return !!scAll(e) && !entrySF(e) && !(TYPES[e.t].measures && cutsOf(e).some(function (m) { return !m.whole && !perimOn(e, m); })); }
  function pctChips(act, eid, k, val) { return '<div class="sb-opts sb-pcts">' + PCT.map(function (p) { var on = pctOk(val) === num(p); return '<button type="button" class="sb-opt' + (on ? ' sel' : '') + '" data-act="' + act + '" data-e="' + eid + '" data-k="' + (k || '') + '" data-v="' + p + '">' + p + '%</button>'; }).join('') + '</div>'; }
  function pctBox(attr, key, val, label) { return '<label class="sb-pctbox"><span>Other %</span><input type="text" inputmode="numeric" enterkeyhint="next" class="sb-qk sb-pin" ' + attr + '="' + key + '" value="' + esc(val && PCT.indexOf(String(val)) < 0 ? val : '') + '" placeholder="1-100" aria-label="' + esc(label) + '"><em>%</em></label>'; }
  function fracHtml(e, label, w) { return '<div class="sb-ask sb-frac' + (pctOk(e.fr) ? '' : ' need') + '" data-fr="' + e.id + '"><div class="sb-pq">' + esc(label) + ': ' + esc(w.prompt) + '</div>' + pctChips('frac', e.id, '', e.fr) + pctBox('data-pct', e.id, e.fr, w.prompt) + '<div class="sb-hint">No ' + (w.unit === 'LF' ? 'LF' : 'SF') + ' needed. It comes from the Clean Claims room measurements.</div></div>'; }
  // v27r: flood cut by linear feet or by % of the room perimeter.
  var CUTMODES = [{ k: 'lf', l: 'Linear feet' }, { k: 'pct', l: '% of room perimeter' }];
  function cutModeHtml(e, m) { return chips('cutmode', e.id, m.k, CUTMODES, perimOn(e, m) ? 'pct' : 'lf', 'sb-cutmode'); }
  function cutPctHtml(e, m) { var v = e.mp[m.k]; return '<div class="sb-ask sb-frac' + (pctOk(v) ? '' : ' need') + '" data-cp="' + e.id + '|' + m.k + '"><div class="sb-pq">' + esc(m.l) + ' cut: ' + esc(m.perim.prompt) + '</div>' + pctChips('cutpct', e.id, m.k, v) + pctBox('data-cpct', e.id + '|' + m.k, v, m.l + ' cut, % of room perimeter') + '<div class="sb-hint">No LF needed. It comes from the Clean Claims room measurements.</div></div>'; }
  var RSOPTS = [{ k: 'dr', l: 'Detach' }, { k: 'rs', l: 'Detach & reset' }];
  function ccPctHtml(x) { var v = S.ccov.s[x.k]; return '<div class="sb-ask sb-frac' + (pctOk(v) ? '' : ' need') + '" data-ccf="' + x.k + '"><div class="sb-pq">' + esc(x.l) + ': ' + esc(x.prompt) + '</div>' + pctChips('ccovp', '', x.k, v) + pctBox('data-ccovp', x.k, v, x.prompt) + '</div>'; }
  function ccovHtml(d) {
    var on = !!(S.ccov && S.ccov.on), h = '<div class="sb-row sb-togrow sb-ccov' + (on ? ' on' : '') + '"><button type="button" class="sb-tog' + (on ? ' on' : '') + '" data-act="ccovtog" aria-pressed="' + on + '"><span class="sb-sw"><i></i></span><span class="sb-lab">' + esc(d.label) + '</span><span class="sb-tag' + (on ? ' ed' : '') + '">' + (on ? 'ON' : 'OFF') + '</span></button>';
    if (!on) return h + '<div class="sb-hint">' + esc(d.sub) + '</div></div>';
    var act = ccActive();
    h += '<div class="sb-ask' + (act.length ? '' : ' need') + '"><div class="sb-pq">' + esc(d.sprompt) + '</div><div class="sb-opts sb-ccsurf">' + d.surfaces.map(function (x) { var o = ccOn(x.k); return '<button type="button" class="sb-opt' + (o ? ' sel' : '') + '" data-act="ccovs" data-e="" data-v="' + x.k + '" aria-pressed="' + o + '">' + (o ? '✓ ' : '') + esc(x.l) + '</button>'; }).join('') + '</div></div>';
    act.forEach(function (x) { h += ccPctHtml(x); });
    return h + '<div class="sb-hint">HEPA vacuum, clean and anti-microbial for the picked surfaces print as a % of the room and replace the tear-out cleaning lines for those surfaces (counted once). No SF needed. It comes from the Clean Claims room measurements.</div></div>';
  }
  function rowFracHtml(row) { var fr = (S.rfr || {})[row.id]; return '<div class="sb-ask sb-frac' + (pctOk(fr) ? '' : ' need') + '" data-rfr="' + row.id + '"><div class="sb-pq">Room coverage: ' + esc(row.prompt) + '</div>' + pctChips('rfrac', '', row.id, fr) + pctBox('data-rpct', row.id, fr, row.prompt) + '</div>'; }
  function rowTogHtml(row) { var on = num(S.rows[row.id]) > 0; return '<div class="sb-row sb-togrow' + (on ? ' on' : '') + '"><button type="button" class="sb-tog' + (on ? ' on' : '') + '" data-act="rowtog" data-k="' + row.id + '" aria-pressed="' + on + '"><span class="sb-sw"><i></i></span><span class="sb-lab">' + esc(row.label) + '</span><span class="sb-tag' + (on ? ' ed' : '') + '">' + (on ? 'ON' : 'OFF') + '</span></button>' + (on ? rowFracHtml(row) : '') + '</div>'; }
  function entryHtml(e) {
    var t = TYPES[e.t], h = '<div class="sb-ent" data-ent="' + e.id + '" id="ent-' + e.id + '"><div class="sb-eh"><b>' + esc(t.title) + (e.behind ? ' <span class="sb-beh">behind ' + esc(e.behind) + '</span>' : '') + '</b><button type="button" class="sb-del" data-act="delent" data-e="' + e.id + '" aria-label="Remove">×</button></div>';
    if (t.materials) h += '<div class="sb-ask' + (e.mat ? '' : ' need') + '"><div class="sb-pq">' + esc(t.mprompt) + '</div>' + chips('mat', e.id, '', t.materials, e.mat) + '</div>';
    if (t.measures) {
      var cs = cutsOf(e);
      h += '<div class="sb-ask' + (cs.length ? '' : ' need') + '"><div class="sb-pq">' + esc(t.prompt) + ' <span class="sb-pqs">(pick all that apply)</span></div><div class="sb-opts">' + t.measures.map(function (o) { var on = e.ms[o.k] != null; return '<button type="button" class="sb-opt' + (on ? ' sel' : '') + '" data-act="measure" data-e="' + e.id + '" data-v="' + esc(o.k) + '" aria-pressed="' + on + '">' + (on ? '✓ ' : '') + esc(o.l) + '</button>'; }).join('') + '</div></div>';
      cs.forEach(function (m) { if (m.whole) { h += fracHtml(e, m.l, m.whole); return; } if (m.perim) { h += '<div class="sb-fl sb-cut"><span class="sb-fn">' + esc(m.l) + ' cut</span>' + cutModeHtml(e, m) + '</div>'; if (perimOn(e, m)) { h += cutPctHtml(e, m); return; } } var lab2 = m.h ? m.l + ' cut, linear feet' : 'By SF, square feet'; h += '<div class="sb-fl sb-cut"><span class="sb-fn">' + esc(lab2) + '</span>' + stepper('mq', e.id + '|' + m.k, num(e.ms[m.k]), m.unit, t.title + ' ' + lab2, xText(e, m)) + '</div>'; });
      if (cs.length > 1) h += '<div class="sb-hint sb-tot" data-tot="' + e.id + '">Total wall: <b>' + fmt(entrySF(e)) + ' SF</b></div>';
    }
    if (t.variants) h += '<div class="sb-ask' + (e.v ? '' : ' need') + '"><div class="sb-pq">' + esc(t.prompt) + '</div>' + chips('variant', e.id, '', t.variants, e.v) + '</div>';
    if (t.reset) h += '<div class="sb-ask sb-reset-ask"><div class="sb-pq">' + esc(t.reset.prompt) + '</div>' + chips('rset', e.id, '', RSOPTS, e.rs ? 'rs' : 'dr') + '</div>';
    // v27l: the Additional layer button shows even before a cut is picked (Benson: no layer option on the wall covering).
    if (t.measures && !cutsOf(e).length) return h + (t.mlayers ? mlHtml(e) : '') + '</div>';
    if (t.whole) { var wo = !!e.whole; h += '<div class="sb-ask sb-togw' + (wo ? ' on' : '') + '"><button type="button" class="sb-tog' + (wo ? ' on' : '') + '" data-act="wholetog" data-e="' + e.id + '" aria-pressed="' + wo + '"><span class="sb-sw"><i></i></span><span class="sb-lab">' + esc(t.whole.l) + '</span><span class="sb-tag' + (wo ? ' ed' : '') + '">' + (wo ? 'ON' : 'OFF') + '</span></button></div>'; if (wo) h += fracHtml(e, t.whole.l, t.whole); }
    if (!t.measures && !(t.whole && e.whole)) {
      var u = unitOf(e), lab = unitLabel(u);
      var uc = t.units ? chips('unit', e.id, '', t.units.map(function (x) { return { k: x, l: x }; }), u, 'sb-units') : '';
      h += '<div class="sb-fl"><span class="sb-fn">' + lab + '</span>' + uc + stepper('q', e.id, mainQty(e), u, t.title + ' ' + lab, '') + '</div>';
    }
    if (t.mlayers) h += mlHtml(e);
    if (t.layers) {
      e.layers.forEach(function (x, i) { h += '<div class="sb-fl sb-layer"><span class="sb-fn">' + esc(t.layers.label) + ' ' + (i + 2) + ' (underneath)</span>' + stepper('lq', e.id + '|' + i, layerQty(e, i), 'SF', t.layers.label, '<button type="button" class="sb-del" data-act="dellayer" data-e="' + e.id + '" data-i="' + i + '" aria-label="Remove layer">×</button>') + '</div>'; });
      h += '<button type="button" class="sb-addlayer" data-act="addlayer" data-e="' + e.id + '">' + esc(t.layers.add) + '</button>';
    }
    (t.asks || []).forEach(function (a) {
      if (!askShown(e, a)) return;
      var st = e.ask[a.k], on = st && st.on === true;
      h += '<div class="sb-ask sb-togw' + (on ? ' on' : '') + '"><button type="button" class="sb-tog' + (on ? ' on' : '') + '" data-act="asktog" data-e="' + e.id + '" data-k="' + a.k + '" aria-pressed="' + on + '"><span class="sb-sw"><i></i></span><span class="sb-lab">' + esc(a.label) + '</span><span class="sb-tag' + (on ? ' ed' : '') + '">' + (on ? 'ON' : 'OFF') + '</span></button>';
      if (a.note) h += '<div class="sb-hint">' + esc(a.note) + '</div>';
      if (on && a.opts) h += '<div class="sb-ask' + (st.o ? '' : ' need') + '"><div class="sb-pq">' + esc(a.oprompt) + '</div>' + chips('askopt', e.id, a.k, a.opts, st.o) + '</div>';
      if (on && a.def === 'sf' && scopeOf(e)) h += ownPctHtml(e, a, 'askpct', 'data-apct', askPct(e, a), a.label);
      if (on && a.def === 'sf') h += insPerimHtml(e, a);
      if (on && a.def === 'sf' && insMeasCuts(e).length) h += insMeasHtml(e, a);
      else if (on && a.def === 'sf' && onlyRoom(e)) h += '';
      else if (on) h += '<div class="sb-fl"><span class="sb-fn">' + esc(a.label) + ' ' + (a.unit === 'LF' ? 'linear feet' : 'square feet') + '</span>' + stepper('aq', e.id + '|' + a.k, askQty(e, a), a.unit, a.label, '') + '</div>';
      h += '</div>';
    });
    if (t.area) h += '<div class="sb-fl"><span class="sb-fn">' + esc(t.area.label) + '</span>' + stepper('ar', e.id, areaQty(e), 'SF', t.area.label, '') + '<div class="sb-hint">' + esc(t.area.note) + '</div></div>';
    if (t.addons && t.addons.length && floorCovered(e)) h += '<div class="sb-hint sb-under">HEPA / clean / anti-microbial for this floor come from the other floor tear-out in this room (counted once).</div>';
    else if (t.addons && t.addons.length) {
      h += '<div class="sb-auto"><div class="sb-autoh">Added automatically. Change the number if you did more, or uncheck it if it did not happen.</div>';
      var RP = ccRepl(); if (t.addons.some(function (a) { return !a.main && ((a.k === 'hepa' && a.rk) ? RP['hepa:' + a.rk] : RP[a.line]); })) h += '<div class="sb-hint sb-ccnote">Cleaning for this surface comes from Extra Cleaning, % of the room (counted once).</div>';
      t.addons.forEach(function (a) {
        if (!askShown(e, a)) return;
        var on = !addonOff(e, a), edited = has(e.addq[a.k]), lab = addonLine(e, a);
        h += '<div class="sb-addw' + (on ? ' on' : '') + '"><button type="button" class="sb-add' + (on ? ' on' : '') + '" data-act="addon" data-e="' + e.id + '" data-k="' + a.k + '" aria-pressed="' + on + '"><span class="sb-box">' + (on ? '✓' : '') + '</span><span class="sb-lab">' + esc(lab) + '</span><span class="sb-tag' + (edited ? ' ed' : '') + '">' + (edited ? 'edited' : 'auto') + '</span></button>';
        if (on && a.k === 'hepa') h += hepaChips('hepa', e.id, a.k, hepaKey(e.hv, a.def));
        if (on && a.q == null && scopeOf(e)) { var pk = e.id + '|' + a.k, effp = has(adPct(e, a)) ? adPct(e, a) : e.fr; h += '<button type="button" class="linkish sb-pedit" data-act="adpctopen" data-e="' + e.id + '" data-k="' + a.k + '" aria-expanded="' + !!OPENP[pk] + '">' + (pctOk(effp) ? fmt(pctOk(effp)) + '%' : '[enter %]') + (has(adPct(e, a)) ? ' (changed)' : '') + ' · edit</button>'; if (OPENP[pk]) h += ownPctHtml(e, a, 'adpct', 'data-adpct', adPct(e, a), lab.replace(/,.*$/, '')); }
        if (on && a.q == null && onlyRoom(e)) h += '';
        else if (on) h += stepper('ad', e.id + '|' + a.k, addonQty(e, a), addonUnit(a), lab, edited ? '<button type="button" class="linkish sb-reset" data-act="resetad" data-e="' + e.id + '" data-k="' + a.k + '">' + (a.q != null ? '↺ back to ' + a.q : '↺ match tear-out') + '</button>' : '');
        h += '</div>';
      });
      h += '</div>';
    }
    if (t.hint) h += '<div class="sb-hint">' + esc(t.hint) + '</div>';
    return h + '</div>';
  }
  function flowHtml(d) {
    var x = S.xclean || { mode: '', s: {}, m: {} };
    var hints = {
      sf: 'Square feet beyond the tear-out. Tear-out cleaning stays on its own lines.',
      pct: 'Percent of the room, from the Clean Claims measurements. This replaces tear-out cleaning on the same surfaces so it is counted once. 25, 50, 75 or 100, or type a percent.',
      rest: 'The rest of the selected surfaces, minus the affected area already accounted for. Tear-out cleaning stays, so it is not counted twice.'
    };
    var h = '<div class="sb-flow"><div class="sb-stepn"><b>1</b><span>How much additional cleaning?</span></div><div class="sb-modes">';
    h += d.modes.map(function (o) { var on = x.mode === o.k; return '<button type="button" class="sb-opt' + (on ? ' sel' : '') + '" data-act="xcmode" data-v="' + o.k + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(o.l) + '</button>'; }).join('');
    h += '</div>';
    if (!x.mode) return h + '<p class="sb-hint">Square feet, a percent of the room, or the rest of the room. Then the surfaces and every method you did.</p></div>';
    h += '<p class="sb-hint">' + esc(hints[x.mode] || '') + '</p>';
    var surfs = d.surfaces.filter(function (s) { return x.s && x.s[s.k] != null; });
    h += '<div class="sb-stepn"><b>2</b><span>' + esc(d.sprompt) + '</span></div>';
    h += '<div class="sb-ask' + (surfs.length ? '' : ' need') + '"><div class="sb-opts sb-ccsurf">' + d.surfaces.map(function (s) { var o = x.s && x.s[s.k] != null; return '<button type="button" class="sb-opt' + (o ? ' sel' : '') + '" data-act="xcsurf" data-v="' + s.k + '" aria-pressed="' + (o ? 'true' : 'false') + '">' + (o ? '✓ ' : '') + esc(s.l) + '</button>'; }).join('') + '</div></div>';
    surfs.forEach(function (s) {
      if (x.mode === 'sf') h += '<div class="sb-fl"><span class="sb-fn">' + esc(s.l) + ', additional square feet</span>' + stepper('xcsf', s.k, num(x.s[s.k]), 'SF', s.l + ' additional square feet', '') + '</div>';
      else if (x.mode === 'pct') { var pv = x.s[s.k]; h += '<div class="sb-ask sb-frac' + (pctOk(pv) ? '' : ' need') + '" data-xcf="' + s.k + '"><div class="sb-pq">' + esc(s.l) + ': ' + esc(s.prompt) + '</div>' + pctChips('xcpct', '', s.k, pv) + pctBox('data-xcpct', s.k, pv, s.prompt) + '<div class="sb-hint">No SF needed. It comes from the Clean Claims room measurements.</div></div>'; }
    });
    if (!surfs.length) return h + '</div>';
    var meths = d.methods.filter(function (m) { return x.m && x.m[m.k]; });
    h += '<div class="sb-stepn"><b>3</b><span>' + esc(d.mprompt) + '</span></div>';
    h += '<div class="sb-ask' + (meths.length ? '' : ' need') + '"><div class="sb-opts sb-methods">' + d.methods.map(function (m) { var o = !!(x.m && x.m[m.k]); return '<button type="button" class="sb-opt' + (o ? ' sel' : '') + '" data-act="xcmeth" data-v="' + m.k + '" aria-pressed="' + (o ? 'true' : 'false') + '">' + (o ? '✓ ' : '') + esc(m.l) + '</button>'; }).join('') + '</div></div>';
    if (x.m && x.m.hepa) {
      h += '<div class="sb-stepn"><b>4</b><span>Which HEPA vacuuming?</span></div>';
      surfs.forEach(function (s) {
        var sel = xHepaKey(s);
        h += '<div class="sb-ask"><div class="sb-pq">' + esc(s.l) + '</div><p class="sb-hepaprev">' + esc(hepaPhrase(sel, s.surf || s.word)) + '</p>' + hepaChips('xchepa', '', s.k, sel) + '</div>';
      });
    }
    if (meths.length && x.mode === 'rest') h += '<p class="sb-hint">Scope note: Cleaned the rest of the room - ' + esc(joinWords(surfs.map(function (s) { return s.word; }))) + ', minus the affected area already accounted for.</p>';
    h += '<button type="button" class="linkish sb-xclear" data-act="xcclear">Clear additional cleaning</button></div>';
    return h;
  }
  // Collapsible sections use the Truck Checklist pattern (.section / .sec-head / chev / count). They start collapsed.
  function secCount(s) {
    if (s.kind === 'entries') return S.entries.filter(function (e) { return TYPES[e.t].sec === s.id; }).length;
    return (s.rows || []).filter(function (row) { return num(S.rows[row.id]) > 0; }).length + ((s.flow && S.xclean && S.xclean.mode) ? 1 : 0);
  }
  function countText(n) { return n ? n + ' entered' : ''; }
  function sectionHtml(s) {
    var open = !!(S.open && S.open[s.id]), n = secCount(s);
    var h = '<section class="section sb-sec' + (open ? ' open' : '') + (n ? ' has' : '') + '" data-sec="' + s.id + '"><div class="sec-top"><button type="button" class="sec-head" data-act="sec" data-s="' + s.id + '" aria-expanded="' + open + '"><span class="chev" aria-hidden="true">▶</span><span class="sb-si" aria-hidden="true">' + s.icon + '</span><span class="title">' + esc(s.title) + '</span><span class="count" data-count="' + s.id + '">' + countText(n) + '</span></button></div><div class="sb-sbody">';
    if (s.note) h += '<p class="sb-snote">' + esc(s.note) + '</p>';
    if (s.flow) h += flowHtml(s.flow);
    if (s.cover) h += ccovHtml(s.cover);
    if (s.kind === 'entries') {
      S.entries.forEach(function (e) { if (TYPES[e.t].sec === s.id) h += entryHtml(e); });
      var gp = null; h += '<div class="sb-addrow">' + s.types.map(function (t) { var g = ''; if (t.group && t.group !== gp) { gp = t.group; g = '<div class="sb-grp">' + esc(gp) + '</div>'; } if (t.single && S.entries.some(function (x) { return x.t === t.id; })) return g; return g + '<button type="button" class="sb-addbtn" data-act="addent" data-t="' + t.id + '">+ ' + esc(t.title) + '</button>'; }).join('') + '</div>';
    } else (s.rows || []).forEach(function (row) {
      var q = num(S.rows[row.id]);
      if (row.tog) { h += rowTogHtml(row); return; }
      if (row.per) {
        var ed = has(S.rsf[row.id]);
        h += '<div class="sb-row sb-perrow' + (q ? ' on' : '') + '"><span class="sb-lab">' + esc(row.label) + '</span>' + stepper('row', row.id, q, row.per_unit, row.label, '') +
          '<div class="sb-fl sb-persf"><span class="sb-fn">= Square feet (' + fmt(row.per) + ' SF each)</span>' + stepper('rsf', row.id, rowSF(row), 'SF', row.label + ' square feet', ed ? '<button type="button" class="linkish sb-reset" data-act="resetrsf" data-r="' + row.id + '">↺ match runners</button>' : '') + '</div></div>';
        return;
      }
      h += '<div class="sb-row' + (q ? ' on' : '') + '"><span class="sb-lab">' + esc(row.label) + '</span>' + stepper('row', row.id, q, row.unit, row.label, '') + (row.note ? '<div class="sb-hint">' + esc(row.note) + '</div>' : '') + '</div>';
    });
    return h + '</div></section>';
  }
  function customHtml() {
    return S.custom.map(function (c, i) { return '<div class="sb-cust"><input type="text" data-cf="d" data-i="' + i + '" value="' + esc(c.d) + '" placeholder="What was done" aria-label="Description"><input type="text" inputmode="decimal" data-cf="q" data-i="' + i + '" value="' + esc(c.q) + '" placeholder="qty" aria-label="Quantity"><select data-cf="u" data-i="' + i + '" aria-label="Unit">' + ['EA', 'SF', 'LF', 'HR'].map(function (u) { return '<option' + (c.u === u ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select><button type="button" class="sb-del" data-act="delcustom" data-i="' + i + '" aria-label="Remove">×</button></div>'; }).join('');
  }
  // Quick entry (v27b): right after "Next room, same items", one compact list of every kept item's number boxes.
  function qBox(attr, key, val, unit, label) { return '<label class="sb-qb"><span>' + esc(label) + '</span><input type="text" inputmode="decimal" enterkeyhint="next" class="sb-qk" ' + attr + '="' + key + '" value="' + (val ? fmt(val) : '') + '" placeholder="0"><em>' + esc(unit) + '</em></label>'; }
  function entrySummary(e) { var t = TYPES[e.t], bits = [], m = matOf(e), v = t.variants ? t.variants.filter(function (x) { return x.k === e.v; })[0] : null; if (m) bits.push(m.l); (e.ml || []).forEach(function (l) { var lm = matBy(e, l.mat); if (lm) bits.push('+ ' + lm.l); }); if (v) bits.push(v.l); if (t.reset) bits.push(e.rs ? 'Detach & reset' : 'Detach'); return bits.join(' · '); }
  function quickHtml() {
    var h = '<section class="sb-card sb-quick"><h3 class="sb-h">⚡ Quick entry: same items, new numbers</h3><label for="sb-name">Room name</label><input id="sb-name" type="text" data-f="name" value="' + esc(S.name) + '" placeholder="e.g. Bedroom 2" autocomplete="off" enterkeyhint="next" class="sb-qk"><div class="sb-names">' + NAMES.map(function (n) { return '<button type="button" class="sb-nm" data-act="name" data-n="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '</div>';
    CAT.sections.forEach(function (sec) {
      var rows = [];
      if (sec.kind === 'entries') S.entries.forEach(function (e) {
        var t = TYPES[e.t]; if (t.sec !== sec.id) return;
        var b = '';
        if (t.measures) cutsOf(e).forEach(function (m) { if (m.whole) { b += fracHtml(e, m.l, m.whole); return; } if (perimOn(e, m)) { b += cutPctHtml(e, m); return; } b += qBox('data-mq', e.id + '|' + m.k, num(e.ms[m.k]), m.unit, m.h ? m.l + ' cut' : 'By SF'); });
        else if (t.whole && e.whole) b += fracHtml(e, t.whole.l, t.whole);
        else b += qBox('data-q', e.id, mainQty(e), unitOf(e), unitLabel(unitOf(e)));
        if (t.area) b += qBox('data-ar', e.id, areaQty(e), 'SF', t.area.label.replace(/ \(SF\)$/, ''));
        (t.asks || []).forEach(function (a) {
          var st = e.ask[a.k]; if (!(askShown(e, a) && st && st.on)) return;
          if (a.def === 'sf' && scopeOf(e)) b += ownPctHtml(e, a, 'askpct', 'data-apct', askPct(e, a), a.label);
          if (a.def === 'sf') b += insPerimHtml(e, a);
          if (a.def === 'sf' && insMeasCuts(e).length) b += insMeasHtml(e, a);
          else if (!(a.def === 'sf' && onlyRoom(e))) b += qBox('data-aq', e.id + '|' + a.k, askQty(e, a), a.unit, a.label);
        });
        (t.addons || []).forEach(function (a) {
          if (a.k !== 'hepa' || !askShown(e, a) || addonOff(e, a) || floorCovered(e)) return;
          b += '<div class="sb-ask"><div class="sb-pq">' + esc(addonLine(e, a)) + '</div>' + hepaChips('hepa', e.id, a.k, hepaKey(e.hv, a.def)) + '</div>';
        });
        e.layers.forEach(function (_, i) { b += qBox('data-lq', e.id + '|' + i, layerQty(e, i), 'SF', (t.layers.label || 'Layer') + ' ' + (i + 2)); });
        var sm = entrySummary(e);
        rows.push('<div class="sb-qrow"><div class="sb-qn">' + esc(t.title) + (sm ? ' <span>' + esc(sm) + '</span>' : '') + '</div>' + b + '</div>');
      });
      else (sec.rows || []).forEach(function (row) {
        if ((S.keptRows || []).indexOf(row.id) < 0) return;
        if (row.tog) { rows.push('<div class="sb-qrow"><div class="sb-qn">' + esc(row.label) + '</div>' + rowFracHtml(row) + '</div>'); return; }
        rows.push('<div class="sb-qrow"><div class="sb-qn">' + esc(row.per ? 'Canvas runners (4 ft x 15 ft)' : row.label) + '</div>' + qBox('data-row', row.id, num(S.rows[row.id]), row.per ? row.per_unit : row.unit, row.per ? 'How many' : (row.unit === 'SF' ? 'Square feet' : 'How many')) + '</div>');
      });
      if (sec.flow && S.xclean && S.xclean.mode) {
        var xd = sec.flow, xx = S.xclean;
        xd.surfaces.forEach(function (s) {
          if (!xx.s || xx.s[s.k] == null) return;
          if (xx.mode === 'sf') rows.push('<div class="sb-qrow"><div class="sb-qn">Additional ' + esc(s.word) + '</div>' + qBox('data-xcsf', s.k, num(xx.s[s.k]), 'SF', 'Square feet') + '</div>');
          else if (xx.mode === 'pct') rows.push('<div class="sb-qrow"><div class="sb-qn">' + esc(s.l) + ' coverage</div><div class="sb-ask sb-frac' + (pctOk(xx.s[s.k]) ? '' : ' need') + '">' + pctChips('xcpct', '', s.k, xx.s[s.k]) + pctBox('data-xcpct', s.k, xx.s[s.k], s.prompt) + '</div></div>');
          if (xx.m && xx.m.hepa) { var hsel = xHepaKey(s); rows.push('<div class="sb-qrow"><div class="sb-qn">' + esc(hepaPhrase(hsel, s.surf || s.word)) + '</div>' + hepaChips('xchepa', '', s.k, hsel) + '</div>'); }
        });
        if (xx.mode === 'rest') {
          var rn = xd.surfaces.filter(function (s) { return xx.s && xx.s[s.k] != null; }).map(function (s) { return s.l; }).join(', ');
          var rm = xd.methods.filter(function (m) { return xx.m && xx.m[m.k]; }).map(function (m) { return m.l; }).join(', ');
          rows.push('<div class="sb-qrow"><div class="sb-qn">Cleaned the rest of the room</div><p class="sb-hint">' + esc(rn || 'No surfaces yet') + (rm ? ' · ' + esc(rm) : '') + '. Minus the affected area already accounted for.</p></div>');
        }
      }
      if (sec.cover) ccActive().forEach(function (x) { rows.unshift('<div class="sb-qrow"><div class="sb-qn">' + esc(sec.cover.label) + ' · ' + esc(x.l) + '</div>' + ccPctHtml(x) + '</div>'); });
      if (rows.length) h += '<div class="sb-qsec">' + esc(sec.title) + '</div>' + rows.join('');
    });
    h += '<p class="sb-hint">Auto lines (HEPA, clean, anti-microbial) update from these numbers. Tap Done to check them or to add or remove items.</p>';
    h += '<div class="sb-qact"><button type="button" class="btn primary wide" data-act="qdone">✓ Done</button><button type="button" class="btn wide" data-act="qmore">+ Add more items</button></div></section>';
    return h;
  }
  function render() {
    var h = CTX.back + '<section class="hero"><h1>📐 Scope Builder</h1><p class="sub">One room at a time. Enter only what you took out; the follow-on work fills in. Copy it into the room\'s Clean Claims notes, then tap Next room.</p></section>';
    h += stypeHtml();
    if (S.quick) h += quickHtml(); else {
    h += '<section class="sb-card"><label for="sb-name">Room name</label><input id="sb-name" type="text" data-f="name" value="' + esc(S.name) + '" placeholder="e.g. Bathroom" autocomplete="off"><div class="sb-names">' + NAMES.map(function (n) { return '<button type="button" class="sb-nm" data-act="name" data-n="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '</div></section>';
    h += '<div class="sb-tools"><button type="button" class="btn" data-act="expandall">Expand all</button><button type="button" class="btn" data-act="collapseall">Collapse all</button></div>';
    CAT.sections.forEach(function (s) { h += sectionHtml(s); });
    h += '<section class="sb-card"><h3 class="sb-h">Anything else</h3><div id="sb-custom">' + customHtml() + '</div><button type="button" class="btn wide" data-act="addcustom">+ Add a line</button><label class="sb-nl" for="sb-notes">Room notes</label><textarea id="sb-notes" data-f="notes" rows="3" placeholder="Source of loss, homeowner OK to discard, etc.">' + esc(S.notes) + '</textarea></section>';
    }
    h += '<section class="sb-card sb-out"><h3 class="sb-h">Scope for this room · ' + esc(stypeLabel()) + '</h3><div class="sb-warn" id="sb-warn" hidden></div><pre id="sb-pre" class="sb-pre"></pre><div class="sb-actions"><button type="button" class="btn primary wide sb-copybig" data-act="copy">📋 Copy scope for Clean Claims</button><button type="button" class="btn bolt wide sb-samebig" data-act="same">🔁 Next room, same items</button><button type="button" class="btn wide sb-nextbig" data-act="clear">➡️ Clear / Next room (blank)</button><p class="sb-hint">Same items copies this room\'s scope, then keeps everything you picked (materials, cuts, toggles, tear out / detach) and clears the numbers. Blank starts over with nothing picked.</p></div></section>';
    h += '<div class="sb-bar"><button type="button" class="btn primary sb-barbtn" data-act="copy">📋 Copy</button><button type="button" class="btn bolt sb-barbtn" data-act="same">🔁 Same items</button><button type="button" class="btn sb-barbtn" data-act="clear">Blank ➡️</button></div>';
    APP.innerHTML = h; refreshLive(); document.title = 'Scope Builder · ' + stypeLabel() + ' · HHR Toolbox';
  }
  function setVal(sel, v, act) { var i = APP.querySelector(sel); if (i && i !== act) i.value = v ? fmt(v) : ''; }
  // Update only live numbers so the keyboard stays open while typing.
  function refreshLive() {
    var txt = roomText(), pre = document.getElementById('sb-pre'); if (pre) pre.textContent = txt;
    var w = document.getElementById('sb-warn'), mc = missingCount(txt); if (w) { w.hidden = !mc; w.textContent = mc ? '⚠ ' + mc + ' line' + (mc > 1 ? 's need' : ' needs') + ' a number or a choice (shown as "?").' : ''; }
    var act = document.activeElement;
    S.entries.forEach(function (e) {
      var t = TYPES[e.t];
      cutsOf(e).forEach(function (m) { var x = APP.querySelector('[data-sfx="' + e.id + '|' + m.k + '"]'); if (x) x.innerHTML = 'x ' + fmt(m.h) + ' ft = <b>' + fmt(cutSF(e, m)) + ' SF</b>'; });
      var tt = APP.querySelector('[data-tot="' + e.id + '"]'); if (tt) tt.innerHTML = 'Total wall: <b>' + fmt(entrySF(e)) + ' SF</b>';
      (t.asks || []).forEach(function (a) { setVal('[data-aq="' + e.id + '|' + a.k + '"]', askQty(e, a), act); });
      e.layers.forEach(function (_, i) { setVal('[data-lq="' + e.id + '|' + i + '"]', layerQty(e, i), act); });
      if (t.area) setVal('[data-ar="' + e.id + '"]', areaQty(e), act);
      (t.addons || []).forEach(function (a) { setVal('[data-ad="' + e.id + '|' + a.k + '"]', addonQty(e, a), act); });
    });
    CAT.sections.forEach(function (s) { (s.rows || []).forEach(function (row) { if (row.per) setVal('[data-rsf="' + row.id + '"]', rowSF(row), act); }); });
    APP.querySelectorAll('input[data-q],input[data-mq]').forEach(function (i) { i.classList.toggle('need', !num(i.value)); });
    CAT.sections.forEach(function (s) { var n = secCount(s), c = APP.querySelector('[data-count="' + s.id + '"]'); if (c) { c.textContent = countText(n); c.closest('.section').classList.toggle('has', !!n); } });
  }

  // ---------- actions ----------
  function keep() { var y = window.scrollY; render(); window.scrollTo(0, y); }
  function split(key) { var p = key.split('|'); return { e: ent(p[0]), k: p[1] }; }
  function setByKind(kind, key, val) {
    if (kind === 'row') { S.rows[key] = val; return; }
    if (kind === 'pct') { var pe = ent(key); if (pe) pe.fr = val; return; }
    if (kind === 'mlq' || kind === 'mlpct') { var mp = split(key), ly = mp.e && mp.e.ml[parseInt(mp.k, 10)]; if (ly) ly[kind === 'mlq' ? 'q' : 'pct'] = val; return; }
    if (kind === 'rpct') { S.rfr = S.rfr || {}; S.rfr[key] = val; return; }
    if (kind === 'apct') { var ap = split(key); if (ap.e) { var as = ap.e.ask[ap.k] || (ap.e.ask[ap.k] = { on: true, q: '' }); if (has(val)) as.pct = val; else delete as.pct; } return; }
    if (kind === 'adpct') { var dp = split(key); if (dp.e) { dp.e.addp = dp.e.addp || {}; if (has(val)) dp.e.addp[dp.k] = val; else delete dp.e.addp[dp.k]; } return; }
    if (kind === 'rsf') { S.rsf[key] = val; return; }
    if (kind === 'ccovp') { if (S.ccov && S.ccov.s) S.ccov.s[key] = val; return; }
    if (kind === 'xcsf' || kind === 'xcpct') { if (S.xclean && S.xclean.s && S.xclean.s[key] != null) S.xclean.s[key] = val; return; }
    if (kind === 'adp') { var dp = split(key); if (dp.e) { var ds = dp.e.ask[dp.k] || (dp.e.ask[dp.k] = { on: true, q: '' }); if (has(val)) { ds.dp = val; delete ds.q; } else { delete ds.dp; delete ds.q; } } return; }
    if (kind === 'ipct') { var ib = key.split('|'), ie = ent(ib[0]); if (ie) { var is = ie.ask[ib[1]] || (ie.ask[ib[1]] = { on: true, q: '' }); is.mp = is.mp || {}; if (has(val)) is.mp[ib[2]] = val; else delete is.mp[ib[2]]; } return; }
    if (kind === 'cpct') { var cp = split(key); if (cp.e) { cp.e.mp = cp.e.mp || {}; cp.e.mp[cp.k] = val; } return; }
    var p = split(key), e = p.e; if (!e) return;
    if (kind === 'q') e.q = val;
    else if (kind === 'mq') e.ms[p.k] = val;
    else if (kind === 'ar') e.area = val;
    else if (kind === 'ad') e.addq[p.k] = val;
    else if (kind === 'lq') e.layers[parseInt(p.k, 10)] = val;
    else if (kind === 'aq') { var st = e.ask[p.k] || (e.ask[p.k] = { on: true, q: '' }); st.q = val; }
  }
  function curByKind(kind, key) {
    if (kind === 'xcsf') return num(S.xclean && S.xclean.s && S.xclean.s[key]);
    if (kind === 'row') return num(S.rows[key]);
    if (kind === 'rsf') return rowSF(CAT.sections.reduce(function (a, s) { return a || (s.rows || []).filter(function (r) { return r.id === key; })[0]; }, null));
    var p = split(key), e = p.e, t = TYPES[e.t];
    if (kind === 'mlq') { var cl = e.ml[parseInt(p.k, 10)]; return has(cl.q) ? num(cl.q) : entrySF(e); }
    if (kind === 'q') return mainQty(e); if (kind === 'mq') return num(e.ms[p.k]); if (kind === 'ar') return areaQty(e);
    if (kind === 'ad') return addonQty(e, t.addons.filter(function (a) { return a.k === p.k; })[0]);
    if (kind === 'lq') return layerQty(e, parseInt(p.k, 10));
    return askQty(e, t.asks.filter(function (a) { return a.k === p.k; })[0]);
  }
  function rowById(id) {
    var found = null;
    CAT.sections.forEach(function (s) { (s.rows || []).forEach(function (r) { if (r.id === id) found = r; }); });
    return found;
  }
  // v27t: row.step overrides the shared SF step. row.q0 is the value the first + uses when that row is still off (0).
  function stepOf(kind, key, unit) {
    if (kind === 'row') { var row = rowById(key); if (row && row.step) return row.step; }
    return unit === 'SF' ? SFSTEP : 1;
  }
  function stepped(kind, key, d, unit) {
    var cur = curByKind(kind, key), step = stepOf(kind, key, unit);
    if (d > 0 && !cur && kind === 'row') { var row = rowById(key); if (row && has(row.q0) && num(row.q0)) return num(row.q0); }
    return Math.max(0, Math.round((cur + d * step) * 100) / 100);
  }
  function openSec(id) { S.open = S.open || {}; S.open[id] = true; }
  function goTo(id) { var c = document.getElementById('ent-' + id); if (c) { c.scrollIntoView({ block: 'center' }); c.classList.add('flash'); setTimeout(function () { c.classList.remove('flash'); }, 1200); } }
  function onClick(ev) {
    var b = ev.target.closest('[data-act]'); if (!b) return;
    var act = b.getAttribute('data-act'), eid = b.getAttribute('data-e'), en = eid ? ent(eid) : null, k = b.getAttribute('data-k'), v = b.getAttribute('data-v');
    if (act === 'name') { S.name = b.getAttribute('data-n'); persist(); var ni = document.getElementById('sb-name'); if (ni) ni.value = S.name; refreshLive(); return; }
    if (act === 'stype') {
      if (v === stypeOf()) return;
      if (v === 'final') { var prevT = S; S = emptyState(); S.stype = 'final'; render(); window.scrollTo(0, 0); CTX.toast('Final scope. Blank scope, nothing carried over.', hasContent(prevT) ? function () { S = prevT; render(); } : undefined); return; }
      S.stype = 'initial'; keep(); CTX.toast('Initial inspection.');
      return;
    }
    if (act === 'copy') { copyText(roomText()).then(function () { CTX.toast('Copied. Paste it into this room\'s Clean Claims notes.'); }, function () { CTX.toast('Could not copy. Press and hold the scope text to copy it.'); }); return; }
    if (act === 'resetrsf') { delete S.rsf[b.getAttribute('data-r')]; persist(); keep(); return; }
    if (act === 'qdone' || act === 'qmore') {
      S.quick = false; S.open = {}; persistNow(); render();
      if (act === 'qmore') { var fs = APP.querySelector('.sb-tools'); if (fs) fs.scrollIntoView({ block: 'start' }); } else window.scrollTo(0, 0);
      return;
    }
    if (act === 'same') {
      if (!S.entries.length) { CTX.toast('Nothing picked yet. Add items first.'); return; }
      var was = (S.name || '').trim() || 'this room', prevS = S, txt0 = roomText(); S = sameItems(prevS); persistNow(); render(); window.scrollTo(0, 0);
      var undoSame = function () { S = prevS; persistNow(); render(); };
      copyText(txt0).then(function () { CTX.toast('Copied ' + was + '. Same items kept; name the room and enter new numbers.', undoSame); }, function () { CTX.toast('Same items kept from ' + was + ' (copy did not work; tap Undo to go back and copy).', undoSame); });
      focusQuick(1);
      return;
    }
    if (act === 'clear') {
      if (!S.entries.length && !S.name && !S.notes && !S.custom.length && !Object.keys(S.rows).some(function (r) { return num(S.rows[r]); }) && !(S.xclean && S.xclean.mode)) { CTX.toast('Already clear.'); return; }
      var prev = S; S = emptyState(); S.stype = stypeOf(prev); persistNow(); render(); window.scrollTo(0, 0);
      CTX.toast('Cleared for the next room.', function () { S = prev; persistNow(); render(); });
      return;
    }
    if (act === 'addent') { var ne = newEntry(TYPES[b.getAttribute('data-t')]); S.entries.push(ne); openSec(TYPES[ne.t].sec); persist(); keep(); goTo(ne.id); return; }
    if (act === 'sec') { var sid = b.getAttribute('data-s'), sec = b.closest('.section'), op = !sec.classList.contains('open'); S.open = S.open || {}; S.open[sid] = op; sec.classList.toggle('open', op); b.setAttribute('aria-expanded', op ? 'true' : 'false'); persist(); return; }
    if (act === 'expandall' || act === 'collapseall') { S.open = {}; CAT.sections.forEach(function (x) { S.open[x.id] = act === 'expandall'; }); persist(); keep(); return; }
    if (!en) {
      if (act === 'rowtog') { S.rows[k] = num(S.rows[k]) > 0 ? '' : '1'; if (!S.rows[k] && S.rfr) delete S.rfr[k]; persist(); keep(); return; }
      if (act === 'rfrac') { S.rfr = S.rfr || {}; S.rfr[k] = v; persist(); keep(); return; }
      if (act === 'xcmode') { var xz = S.xclean || (S.xclean = { mode: '', s: {}, m: {} }); xz.s = xz.s || {}; xz.m = xz.m || {}; xz.mode = v; persist(); keep(); return; }
      if (act === 'xcsurf') { var xs = S.xclean || (S.xclean = { mode: '', s: {}, m: {} }); xs.s = xs.s || {}; if (xs.s[v] != null) delete xs.s[v]; else xs.s[v] = ''; persist(); keep(); return; }
      if (act === 'xcmeth') { var xm = S.xclean || (S.xclean = { mode: '', s: {}, m: {} }); xm.m = xm.m || {}; if (xm.m[v]) delete xm.m[v]; else xm.m[v] = true; persist(); keep(); return; }
      if (act === 'xchepa') { var xh = S.xclean || (S.xclean = { mode: '', s: {}, m: {} }); xh.hv = xh.hv || {}; xh.hv[k] = v; persist(); keep(); return; }
      if (act === 'xcpct') { if (S.xclean && S.xclean.s) S.xclean.s[k] = v; persist(); keep(); return; }
      if (act === 'xcclear') { S.xclean = null; persist(); keep(); return; }
      if (act === 'ccovtog') { S.ccov = S.ccov || { on: false, s: {} }; S.ccov.on = !S.ccov.on; persist(); keep(); return; }
      if (act === 'ccovs') { S.ccov = S.ccov || { on: true, s: {} }; S.ccov.s = S.ccov.s || {}; if (S.ccov.s[v] != null) delete S.ccov.s[v]; else S.ccov.s[v] = ''; persist(); keep(); return; }
      if (act === 'ccovp') { if (S.ccov && S.ccov.s) S.ccov.s[k] = v; persist(); keep(); return; }
      if (act === 'step') {
        var kind = b.getAttribute('data-k'), key = b.getAttribute('data-key'), d = parseInt(b.getAttribute('data-d'), 10), unit = (b.parentNode.querySelector('.sb-u') || {}).textContent;
        var n = stepped(kind, key, d, unit);
        setByKind(kind, key, String(n)); persist();
        var el = APP.querySelector('[' + ATTR[kind] + '="' + key + '"]'); if (el) el.value = n ? fmt(n) : '';
        if (kind === 'row') { var rw = el && el.closest('.sb-row'); if (rw) rw.classList.toggle('on', n > 0); }
        if (kind === 'rsf') rsfReset(key);
        if (kind === 'ad') { var p = split(key); if (p.e && !(p.e.addq[p.k] === '' )) { keepTag(p.e, p.k); } }
        refreshLive(); return;
      }
      if (act === 'addcustom') { S.custom.push({ d: '', q: '', u: 'EA' }); persist(); document.getElementById('sb-custom').innerHTML = customHtml(); var last = APP.querySelectorAll('[data-cf="d"]'); if (last.length) last[last.length - 1].focus(); return; }
      if (act === 'delcustom') { S.custom.splice(parseInt(b.getAttribute('data-i'), 10), 1); persist(); document.getElementById('sb-custom').innerHTML = customHtml(); refreshLive(); return; }
      return;
    }
    if (act === 'delent') {
      var idx = S.entries.indexOf(en), gone = S.entries.splice(idx, 1)[0];
      persist(); keep(); CTX.toast('Removed.', function () { S.entries.splice(idx, 0, gone); persistNow(); render(); }); return;
    }
    if (act === 'mat') { en.mat = v; persist(); keep(); return; }
    if (act === 'measure') { en.ms = en.ms || {}; if (en.ms[v] != null) { delete en.ms[v]; if (en.mp) delete en.mp[v]; if (!wholeDef(en)) en.fr = null; } else en.ms[v] = v === 'sf' ? SF0 : ''; persist(); keep(); return; }
    if (act === 'wholetog') { en.whole = !en.whole; if (!en.whole) en.fr = null; persist(); keep(); return; }
    if (act === 'frac') { en.fr = v; persist(); keep(); return; }
    if (act === 'cutmode') { en.mp = en.mp || {}; if (v === 'pct') { if (en.mp[k] == null) en.mp[k] = ''; } else delete en.mp[k]; persist(); keep(); return; }
    if (act === 'cutpct') { en.mp = en.mp || {}; en.mp[k] = v; persist(); keep(); return; }
    if (act === 'rset') { en.rs = v === 'rs'; persist(); keep(); return; }
    if (act === 'mladd') { en.ml = en.ml || []; en.ml.push({ mat: null, q: '', pct: '' }); persist(); keep(); return; }
    if (act === 'mllath') { var ll = en.ml[parseInt(k, 10)]; ll.nolath = !ll.nolath; persist(); keep(); return; }
    if (act === 'mldel') { en.ml.splice(parseInt(k, 10), 1); persist(); keep(); return; }
    if (act === 'mlmat') { en.ml[parseInt(k, 10)].mat = v; persist(); keep(); return; }
    if (act === 'mlopen') { var lk = en.id + '|' + k; OPENL[lk] = !OPENL[lk]; keep(); return; }
    if (act === 'mlreset') { en.ml[parseInt(k, 10)].q = ''; persist(); keep(); return; }
    if (act === 'mlpct') { en.ml[parseInt(k, 10)].pct = v; persist(); keep(); return; }
    if (act === 'askpct') { var ak = en.ask[k] || (en.ask[k] = { on: true, q: '' }); ak.pct = v; persist(); keep(); return; }
    if (act === 'askdp') { var dq = en.ask[k] || (en.ask[k] = { on: true, q: '' }); dq.dp = v; delete dq.q; persist(); keep(); return; }
    if (act === 'askdpr') { if (en.ask[k]) { delete en.ask[k].dp; delete en.ask[k].q; } persist(); keep(); return; }
    if (act === 'inspct' || act === 'inspctr') { var ik = k.split('|'), iq = en.ask[ik[0]] || (en.ask[ik[0]] = { on: true, q: '' }); iq.mp = iq.mp || {}; if (act === 'inspctr') delete iq.mp[ik[1]]; else iq.mp[ik[1]] = v; persist(); keep(); return; }
    if (act === 'askpctr') { if (en.ask[k]) delete en.ask[k].pct; persist(); keep(); return; }
    if (act === 'adpct') { en.addp = en.addp || {}; en.addp[k] = v; persist(); keep(); return; }
    if (act === 'adpctopen') { var opk = en.id + '|' + k; OPENP[opk] = !OPENP[opk]; keep(); return; }
    if (act === 'adpctr') { if (en.addp) delete en.addp[k]; persist(); keep(); return; }
    if (act === 'variant') { en.v = v; persist(); keep(); return; }
    if (act === 'unit') { en.u = v; persist(); keep(); return; }
    if (act === 'asktog') { var st = en.ask[k] || { q: '' }; st.on = !st.on; en.ask[k] = st; persist(); keep(); return; }
    if (act === 'askopt') { var so = en.ask[k] || (en.ask[k] = { on: true, q: '' }); so.o = v; persist(); keep(); return; }
    if (act === 'addon') { var ao = (TYPES[en.t].addons || []).filter(function (x) { return x.k === k; })[0]; en.off[k] = !addonOff(en, ao); persist(); keep(); return; }
    if (act === 'hepa') { en.hv = v; persist(); keep(); return; }
    if (act === 'resetad') { delete en.addq[k]; persist(); keep(); return; }
    if (act === 'addlayer') { en.layers.push(''); persist(); keep(); return; }
    if (act === 'dellayer') { en.layers.splice(parseInt(b.getAttribute('data-i'), 10), 1); persist(); keep(); return; }
  }
  function rsfReset(key) { var i = APP.querySelector('[data-rsf="' + key + '"]'), q = i && i.closest('.sb-qty'); if (!q) return; var r = q.querySelector('[data-act="resetrsf"]'); if (has(S.rsf[key]) && !r) q.insertAdjacentHTML('beforeend', '<button type="button" class="linkish sb-reset" data-act="resetrsf" data-r="' + key + '">↺ match runners</button>'); if (!has(S.rsf[key]) && r) r.remove(); }
  function keepTag(e, k) { var tag = APP.querySelector('[data-act="addon"][data-e="' + e.id + '"][data-k="' + k + '"] .sb-tag'); if (tag && has(e.addq[k])) { tag.textContent = 'edited'; tag.classList.add('ed'); } }
  function focusQuick(i) { var b = APP.querySelectorAll('.sb-quick .sb-qk'); var el = b[i] || b[0]; if (el) { el.focus(); if (el.select) el.select(); } }
  // Enter / Next on the phone keypad moves to the next quick-entry box; the last one closes the keyboard.
  function onKey(ev) {
    if (ev.key !== 'Enter' || !ev.target.classList || !ev.target.classList.contains('sb-qk')) return;
    ev.preventDefault();
    var b = Array.prototype.slice.call(APP.querySelectorAll('.sb-quick .sb-qk')), i = b.indexOf(ev.target);
    if (i >= 0 && i < b.length - 1) { b[i + 1].focus(); if (b[i + 1].select) b[i + 1].select(); } else ev.target.blur();
  }
  function onInput(ev) {
    var t = ev.target, f = t.getAttribute('data-f');
    if (f) { S[f] = t.value; persist(); refreshLive(); return; }
    for (var kind in ATTR) {
      var key = t.getAttribute(ATTR[kind]);
      if (key != null) {
        setByKind(kind, key, t.value.trim());
        if (kind === 'row') { var rw = t.closest('.sb-row'); if (rw) rw.classList.toggle('on', num(t.value) > 0); }
        if (kind === 'ad') { var p = split(key); keepTag(p.e, p.k); }
        if (kind === 'rsf') rsfReset(key);
        if (kind === 'adpct') { var lp = split(key), lk = lp.e && APP.querySelector('[data-act="adpctopen"][data-e="' + lp.e.id + '"][data-k="' + lp.k + '"]'); if (lk) { var ev2 = has(adPct(lp.e, { k: lp.k })) ? adPct(lp.e, { k: lp.k }) : lp.e.fr; lk.textContent = (pctOk(ev2) ? fmt(pctOk(ev2)) + '%' : '[enter %]') + (has(adPct(lp.e, { k: lp.k })) ? ' (changed)' : '') + ' · edit'; } }
        if (kind === 'pct' || kind === 'rpct' || kind === 'apct' || kind === 'adpct' || kind === 'mlpct' || kind === 'cpct' || kind === 'ccovp' || kind === 'xcpct' || kind === 'adp' || kind === 'ipct') { var box = t.closest('.sb-frac'); if (box) { box.classList.toggle('need', !pctOk(t.value)); box.querySelectorAll('.sb-pcts .sb-opt').forEach(function (o) { o.classList.toggle('sel', pctOk(t.value) === num(o.getAttribute('data-v'))); }); } }
        persist(); refreshLive(); return;
      }
    }
    var cf = t.getAttribute('data-cf'); if (cf) { S.custom[parseInt(t.getAttribute('data-i'), 10)][cf] = t.value; persist(); refreshLive(); }
  }
  window.addEventListener('pagehide', function () { if (S) persistNow(); });
  document.addEventListener('visibilitychange', function () { if (S && document.visibilityState === 'hidden') persistNow(); });

  window.HHRScope = {
    render: function (app, catalog, ctx) {
      wipeSaved(); APP = app; CAT = catalog; CTX = ctx; S = loadState(); TYPES = {};
      CAT.sections.forEach(function (s) { if (s.types) s.types.forEach(function (t) { t.sec = s.id; TYPES[t.id] = t; }); });
      S.rsf = S.rsf || {};
      S.entries = (S.entries || []).filter(function (e) { return TYPES[e.t]; });
      // v27j: one wall / one ceiling entry. A saved second+ entry becomes an Additional layer on the first (its material; its own SF / % only if different).
      var firstOf = {};
      S.entries = S.entries.filter(function (e) {
        var t = TYPES[e.t]; e.ml = e.ml || []; e.ask = e.ask || {}; (t.asks || []).forEach(function (x) { if (x.on0 && !e.ask[x.k]) e.ask[x.k] = { on: true }; }); if (!t.single) return true;
        var f = firstOf[e.t]; if (!f) { firstOf[e.t] = e; return true; }
        var esf = entrySF(e), fsf = entrySF(f), ly = { mat: e.mat === f.mat ? null : e.mat, q: esf && esf !== fsf ? String(esf) : '', pct: wholeDef(e) && e.fr !== f.fr ? (e.fr || '') : '' };
        f.ml.push(ly); Object.keys(e.ask || {}).forEach(function (k) { if (!f.ask[k] && e.ask[k] && e.ask[k].on) f.ask[k] = e.ask[k]; });
        return false;
      });
      // v27e: countertops and backsplash are SF only. A saved LF/EA number is cleared (not relabeled) so it asks for SF again.
      S.entries.forEach(function (e) { var t = TYPES[e.t]; if (t.fromU && !t.units && (e.u || t.fromU) !== t.unit) { e.q = ''; e.u = t.unit; } });
      S.entries.forEach(function (e) { if (!e.ms) { e.ms = {}; if (e.m) { e.ms[e.m] = e.q || ''; e.q = ''; } } });
      APP.onclick = onClick; APP.oninput = onInput; APP.onchange = onInput; APP.onkeydown = onKey;
      render();
    },
    _text: function () { return roomText(); }, _state: function () { return S; }
  };
})();
