/* HHR Toolbox (Hydro Heroes Restoration): plain JS, no build step.
   The hub lists separate facets from checklists/index.json. Each facet has its own data file and
   its own localStorage key, and they never share content:
     Truck Checklist   -> checklists/truck.json       -> hhc:state:truck
     Inspection Backpack -> checklists/inspection.json -> hhc:state:inspection
     Training Checklist (was 30/60/90) -> checklists/onboarding.json -> hhc:state:onboarding@<person>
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
  var NUM = { byNum: {}, byId: {}, ready: null };
  var AREA_TITLE_KEY = { 'Truck Checklist': 'truck', 'Inspection Backpack': 'inspection', 'IICRC Water Damage Guide': 'guide', 'Shop Checklist': 'shop', 'Mitigation Training Checklist': 'onboarding', 'Mitigation Training Manual': 'manual', 'Employee Handbook': 'handbook' };
  function loadNumbering() {
    if (NUM.ready) return NUM.ready;
    NUM.ready = getJSON('numbering.json').then(function (d) {
      NUM.byNum = d || {};
      NUM.areaNum = {};
      Object.keys(NUM.byNum).forEach(function (k) {
        var e = NUM.byNum[k]; if (!e || !e.id) return;
        var ak = AREA_TITLE_KEY[e.area]; if (ak) NUM.byId[ak + '::' + e.id] = k;
        if (ak && k.indexOf('.') < 0) NUM.areaNum[ak] = k;
      });
    }).catch(function () { NUM.byNum = {}; NUM.areaNum = {}; });
    return NUM.ready;
  }
  function numOf(area, id) { return (NUM.byId && NUM.byId[area + '::' + id]) || ''; }
  function numSpan(area, id) { var n = numOf(area, id); return n ? '<span class="num">' + esc(n) + '</span> ' : ''; }
  function numText(area, id) { var n = numOf(area, id); return n ? n + ' ' : ''; }
  function peerNum(n) {
    if (!n) return '';
    var onb = NUM.areaNum && NUM.areaNum.onboarding, man = NUM.areaNum && NUM.areaNum.manual;
    if (onb && (n === onb || n.indexOf(onb + '.') === 0)) return man ? man + n.slice(onb.length) : '';
    if (man && (n === man || n.indexOf(man + '.') === 0)) return onb ? onb + n.slice(man.length) : '';
    return '';
  }
  function itemLabel(area, id, name) { return numText(area, id) + name; }
  function load(key, dflt) { try { var v = localStorage.getItem(PREFIX + key); return v ? JSON.parse(v) : dflt; } catch (e) { return dflt; } }
  function save(key, val) { try { localStorage.setItem(PREFIX + key, JSON.stringify(val)); } catch (e) {} if (KEEP.is(key)) KEEP.put(key, val); }
  // ---------- v27j: keep the profile safe across reloads, app updates and storage resets ----------
  // localStorage alone can be dropped by the phone (iOS home-screen apps, "best-effort" storage eviction, low space).
  // Profile-type keys are mirrored to IndexedDB, a Cache Storage entry the service worker never deletes ('hhc-keep'),
  // and (profile only) a long-lived cookie. On boot, anything missing from localStorage is put back from a mirror.
  // Keys never include the app version, so a version bump can never orphan them.
  var KEEP = (function () {
    var DB = 'hhc-keep', STORE = 'kv', CACHE = 'hhc-keep', COOKIE = 'hhc_profile';
    var EXACT = ['profile', 'profilePosted', 'tourSeen', 'people:onboarding'];
    function is(k) { return EXACT.indexOf(k) >= 0 || /^handbookAck(History)?:/.test(k); }
    var dbp = null;
    function db() {
      if (dbp) return dbp;
      dbp = new Promise(function (res, rej) {
        try { var r = indexedDB.open(DB, 1); r.onupgradeneeded = function () { r.result.createObjectStore(STORE); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; } catch (e) { rej(e); }
      });
      dbp.catch(function () { dbp = null; });
      return dbp;
    }
    function cookiePath() { return location.pathname.replace(/[^/]*$/, '') || '/'; }
    function setCookie(val) {
      try { var v = encodeURIComponent(JSON.stringify(val)); if (v.length > 3800) return;
        document.cookie = COOKIE + '=' + v + '; Max-Age=34560000; Path=' + cookiePath() + '; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); } catch (e) {}
    }
    function getCookie() {
      try { var m = document.cookie.match(new RegExp('(?:^|; )' + COOKIE + '=([^;]*)')); return m ? JSON.parse(decodeURIComponent(m[1])) : null; } catch (e) { return null; }
    }
    function cacheReq(k) { return new Request(cookiePath() + '__hhc_keep__/' + encodeURIComponent(k)); }
    function put(k, val) {
      if (k === 'profile' && val) setCookie(val);
      db().then(function (d) { try { d.transaction(STORE, 'readwrite').objectStore(STORE).put(JSON.stringify(val), k); } catch (e) {} }, function () {});
      try { if (window.caches) caches.open(CACHE).then(function (c) { return c.put(cacheReq(k), new Response(JSON.stringify(val), { headers: { 'Content-Type': 'application/json' } })); }).catch(function () {}); } catch (e) {}
    }
    function idbAll() {
      return db().then(function (d) { return new Promise(function (res) {
        var out = {};
        try { var st = d.transaction(STORE, 'readonly').objectStore(STORE), cur = st.openCursor();
          cur.onsuccess = function () { var c = cur.result; if (!c) return res(out); out[c.key] = c.value; c.continue(); };
          cur.onerror = function () { res(out); }; } catch (e) { res(out); }
      }); }, function () { return {}; });
    }
    function cacheAll() {
      if (!window.caches) return Promise.resolve({});
      return caches.open(CACHE).then(function (c) { return c.keys().then(function (reqs) {
        return Promise.all(reqs.map(function (r) { return c.match(r).then(function (x) { return x ? x.text() : null; }).then(function (t) {
          var k = decodeURIComponent(r.url.split('/__hhc_keep__/')[1] || ''); return [k, t]; }); }));
      }); }).then(function (pairs) { var out = {}; pairs.forEach(function (p) { if (p[0] && p[1] != null) out[p[0]] = p[1]; }); return out; }).catch(function () { return {}; });
    }
    function has(k) { try { return localStorage.getItem(PREFIX + k) != null; } catch (e) { return false; } }
    function setLS(k, raw) { try { localStorage.setItem(PREFIX + k, raw); return true; } catch (e) { return false; } }
    function profileScore(o) { if (!o || typeof o !== 'object' || !o.name) return -1; return Object.keys(o).filter(function (k) { return o[k]; }).length; }
    // older/other keys a profile could have been saved under (versioned keys, other prefixes). Kept, never deleted.
    function migrateLegacy() {
      if (has('profile')) return false;
      var best = null, bestScore = -1;
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i); if (k === PREFIX + 'profile') continue;
          if (!/^(hhc|hhr|crew)[-_:.]?/i.test(k) || !/profile$|registration$|:me$|:reg$/i.test(k)) continue;
          var o = null; try { o = JSON.parse(localStorage.getItem(k)); } catch (e) {}
          var sc = profileScore(o); if (sc > bestScore) { best = o; bestScore = sc; }
        }
      } catch (e) {}
      if (best) { setLS('profile', JSON.stringify(best)); return true; }
      return false;
    }
    // synchronous part of boot: legacy keys, then the cookie copy
    function restoreSync() {
      var did = migrateLegacy();
      if (!has('profile')) { var c = getCookie(); if (profileScore(c) >= 0) { setLS('profile', JSON.stringify(c)); did = true; } }
      return did;
    }
    // async part: IndexedDB, then the kept cache. Calls done(true) if anything came back. Then mirrors what is in localStorage now.
    function restoreAsync(done) {
      Promise.all([idbAll(), cacheAll()]).then(function (r) {
        var did = false;
        [r[0], r[1]].forEach(function (src) { Object.keys(src).forEach(function (k) {
          if (!is(k) || has(k)) return; var raw = src[k]; if (raw == null || raw === 'null') return;
          if (k === 'profile') { var o = null; try { o = JSON.parse(raw); } catch (e) {} if (profileScore(o) < 0) return; }
          if (setLS(k, raw)) did = true;
        }); });
        backfill();
        if (done) done(did);
      }, function () { if (done) done(false); });
    }
    function backfill() { // first run of this version on a phone that already has a profile: copy it into the mirrors
      try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf(PREFIX) !== 0) continue; var kk = k.slice(PREFIX.length);
        if (is(kk)) { var v = null; try { v = JSON.parse(localStorage.getItem(k)); } catch (e) {} if (v != null) put(kk, v); } } } catch (e) {}
    }
    function persist() { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(function (p) { if (!p) return navigator.storage.persist(); }).catch(function () {}); } catch (e) {} }
    return { is: is, put: put, restoreSync: restoreSync, restoreAsync: restoreAsync, persist: persist };
  })();
  function toast(msg, undo) {
    var t = $('#toast'); t.innerHTML = ''; t.appendChild(document.createTextNode(msg));
    if (undo) { var b = document.createElement('button'); b.type = 'button'; b.className = 'toast-undo'; b.textContent = 'Undo'; b.addEventListener('click', function () { t.classList.remove('show'); t.innerHTML = ''; undo(); }); t.appendChild(b); }
    t.classList.add('show'); clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); t.innerHTML = ''; }, undo ? 5000 : 2200);
  }
  function fmtDate(ts) { var d = new Date(ts); return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
  function fmtDay(iso) { if (!iso) return ''; var p = iso.split('-'); return p.length === 3 ? (+p[1]) + '/' + (+p[2]) + '/' + p[0] : iso; }
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function newState() { return { checked: {}, qty: {}, low: {}, no: {}, note: {}, date: {}, initials: {}, signoff: {}, open: {}, fields: {}, startedAt: Date.now(), updatedAt: Date.now() }; }
  function getState(id) { var s = load('state:' + skey(id), null) || newState(); ['checked', 'qty', 'low', 'no', 'note', 'date', 'initials', 'signoff', 'open', 'fields'].forEach(function (k) { s[k] = s[k] || {}; });
    if (s.tech && !s.fields.tech) s.fields.tech = s.tech; if (s.truck && !s.fields.truck) s.fields.truck = s.truck;
    var al = cache[id] && cache[id].idAliases, moved = false; // renamed item ids: carry saved progress over once
    if (al) Object.keys(al).forEach(function (o) { ['checked', 'qty', 'low', 'no', 'note', 'date', 'initials', 'signoff'].forEach(function (k) { if (s[k][o] !== undefined) { if (s[k][al[o]] === undefined) s[k][al[o]] = s[k][o]; delete s[k][o]; moved = true; } }); });
    // v17 truck: checkbox + Low/Missing became ✓ / ✗ (have it / don't). Old checked = ✓, old Low/Missing = ✗ (✗ wins if both were set).
    if (cache[id] && (cache[id].itemFields || []).indexOf('yesno') >= 0 && Object.keys(s.low).length) {
      Object.keys(s.low).forEach(function (k) { if (s.low[k]) { s.no[k] = true; delete s.checked[k]; } }); s.low = {}; moved = true; }
    if (cache[id] && cache[id].removedIds) cache[id].removedIds.forEach(function (r) { // items taken off the list: drop their saved answers
      ['checked', 'qty', 'low', 'no', 'note', 'date', 'initials', 'signoff'].forEach(function (k) { if (s[k][r] !== undefined) { delete s[k][r]; moved = true; } }); });
    // v20 trucks: Large Extraction -> Extraction Truck (Pepe), Big Box -> GMC Box Truck; anything else (Small Box, Other, free text) is unset
    if ((id === 'truck' || (cache[id] && cache[id].id === 'truck')) && s.fields) {
      var TRUCK_MAP = { 'Large Extraction Truck': 'Extraction Truck (Pepe)', 'Big Box Truck': 'GMC Box Truck' };
      var TRUCKS = ['Blue Van 1', 'Blue Van 2', 'GMC Box Truck', 'Extraction Truck (Pepe)'];
      var t = s.fields.truck || '';
      if (t === 'Other') t = s.fields.truckOther || '';
      if (TRUCK_MAP[t]) t = TRUCK_MAP[t];
      if (TRUCKS.indexOf(t) < 0) t = '';
      if (t !== (s.fields.truck || '') || s.fields.truckOther) { s.fields.truck = t; delete s.fields.truckOther; moved = true; }
    }
    if ((id === 'onboarding' || (cache[id] && cache[id].id === 'onboarding')) && !s.phaseManual && s.fields && s.fields.phase) { delete s.fields.phase; moved = true; }
    if (moved) save('state:' + skey(id), s);
    return s; }
  function putState(id, s) { s.updatedAt = Date.now(); save('state:' + skey(id), s); }
  // ---------- per-person progress (Training Checklist): one person per phone by default; extra people are tucked away ----------
  function multi(id) { return !!(cache[id] && cache[id].people); }
  function people(id) {
    var p = load('people:' + id, null);
    if (!p) { // first run: the existing single progress becomes the first person's
      var old = load('state:' + id, null), pr0 = getProfile();
      var key = (pr0 && pr0.key) || 'p1';
      p = { list: [{ key: key, name: (pr0 && pr0.name) || (old && old.fields && old.fields.employee) || '' }], cur: key };
      if (old) save('state:' + id + '@' + key, old);
      save('people:' + id, p);
    }
    return p;
  }
  function skey(id) { return multi(id) ? id + '@' + people(id).cur : id; }
  var ROLES = ['Tech', 'Trainee', 'Trainer', 'Office'];
  function getProfile() { return load('profile', null); }
  function personKey() {
    var pe = load('people:onboarding', null);
    if (pe && pe.cur) return pe.cur;
    var pr = getProfile();
    return (pr && pr.key) || 'p1';
  }
  function applyProfile(pr) { // device profile + prefill truck / training fields
    var prev = getProfile() || {}, next = {};
    [prev, pr || {}].forEach(function (src) { Object.keys(src).forEach(function (k) { next[k] = src[k]; }); });
    pr = next;
    pr.key = pr.key || personKey() || 'p1';
    save('profile', pr);
    if (pr.name) { save('last:truck:tech', pr.name); save('last:onboarding:employee', pr.name); }
    if (pr.startDate) save('last:onboarding:hireDate', pr.startDate);
    var pe = load('people:onboarding', null) || { list: [], cur: pr.key };
    var found = false;
    pe.list.forEach(function (x) { if (x.key === pr.key) { x.name = pr.name || x.name; found = true; } });
    if (!found) pe.list.unshift({ key: pr.key, name: pr.name || '' });
    if (!pe.cur) pe.cur = pr.key;
    save('people:onboarding', pe);
    function patch(id) { var s = load('state:' + id, null); if (!s) return; s.fields = s.fields || {}; if (pr.name && !s.fields.employee) s.fields.employee = pr.name; if (pr.name && !s.fields.tech) s.fields.tech = pr.name;
      if (pr.startDate && (id === 'onboarding@' + pr.key || id === 'onboarding')) { s.fields.hireDate = pr.startDate; if (!s.phaseManual) delete s.fields.phase; }
      else if (pr.startDate && !s.fields.hireDate) s.fields.hireDate = pr.startDate; save('state:' + id, s); }
    patch('onboarding'); patch('onboarding@' + pr.key); patch('truck');
  }
  var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  var SIZES = ['S','M','L','XL','2XL','3XL'];
  var TRAINING_NAME = 'Mitigation Training Checklist';
  var MANUAL_NAME = 'Mitigation Training Manual';
  function pad2(n) { return String(+n).padStart(2, '0'); }
  function daysInMonth(m) { return [0,31,29,31,30,31,30,31,31,30,31,30,31][+m] || 31; }
  function parseBirthday(s) { var p = String(s || '').split('-'); return { month: p[0] || '', day: p[1] || '' }; }
  function profileComplete(pr) {
    pr = pr || getProfile();
    return !!(pr && pr.name && pr.role && pr.startDate && pr.phone && pr.birthday && pr.candy && pr.drink && pr.tshirt && pr.sweatshirt && pr.emergency && pr.emergencyPhone);
  }
  function firstName(n) { n = String(n || '').trim(); return n.split(/\s+/)[0] || n; }
  function refreshProfileBtn() {
    var btn = document.getElementById('profileBtn'); if (!btn) return;
    var pr = getProfile(), ok = profileComplete(pr), lab = btn.querySelector('.profile-label');
    btn.classList.toggle('setup', !ok);
    if (ok) { if (lab) lab.textContent = firstName(pr.name); btn.setAttribute('aria-label', 'Profile, ' + pr.name); }
    else { if (lab) lab.textContent = 'Set up profile'; btn.setAttribute('aria-label', 'Set up profile'); }
  }
  function isProfilePerson(cl) {
    var pr = getProfile();
    if (!pr || !pr.key) return !!(pr && pr.name) && !multi(cl.id);
    return !multi(cl.id) || people(cl.id).cur === pr.key;
  }
  function knowYouNotes(pr) {
    return 'birthday=' + (pr.birthday || '') + ' candy=' + (pr.candy || '') + ' drink=' + (pr.drink || '') + ' tshirt=' + (pr.tshirt || '') + ' sweatshirt=' + (pr.sweatshirt || '') + ' emergency=' + (pr.emergency || '') + (pr.emergencyPhone ? ' emergencyPhone=' + pr.emergencyPhone : '');
  }
  function guessedReg() {
    var pr = getProfile() || {}, pe = load('people:onboarding', null), cur = pe && pe.list.filter(function (x) { return x.key === pe.cur; })[0];
    return {
      name: pr.name || load('last:onboarding:employee', '') || load('last:truck:tech', '') || (cur && cur.name) || '',
      role: pr.role || '', startDate: pr.startDate || load('last:onboarding:hireDate', '') || todayISO(), phone: pr.phone || '', key: pr.key || (pe && pe.cur) || 'p1',
      birthday: pr.birthday || '', candy: pr.candy || '', drink: pr.drink || '', tshirt: pr.tshirt || '', sweatshirt: pr.sweatshirt || '',
      emergency: pr.emergency || '', emergencyPhone: pr.emergencyPhone || ''
    };
  }
  function manReads() {
    var r = load('manualRead:' + personKey(), {}), moved = false, al = Object.assign({ 'm-d7-your-binder-your-responsibility': 'm-d7-hhr-toolbox-is-your-training-record' }, (cache.manual && cache.manual.idAliases) || {});
    Object.keys(al).forEach(function (o) { if (r[o]) { if (r[al[o]] === undefined) r[al[o]] = r[o]; delete r[o]; moved = true; } });
    if (moved) save('manualRead:' + personKey(), r);
    return r;
  }
  function manToggleRead(id) { var r = manReads(); if (r[id]) delete r[id]; else r[id] = todayISO(); save('manualRead:' + personKey(), r); return r; }
  function manReadSummary(m) {
    m = m || cache.manual;
    var r = manReads(), all = m ? manItems(m) : [];
    var total = all.length || 57, done = all.length ? all.filter(function (x) { return r[x.id]; }).length : Object.keys(r).length;
    var ids = all.length ? all.filter(function (x) { return r[x.id]; }).map(function (x) { return x.id; }) : Object.keys(r).sort();
    var pct = total ? Math.round(done * 100 / total) : 0, bySec = {};
    if (m) m.sections.forEach(function (sec) { var n = (sec.items || []).length, d = (sec.items || []).filter(function (it) { return r[it.id]; }).length; bySec[sec.id] = { done: d, total: n, pct: n ? Math.round(d * 100 / n) : 0 }; });
    return { done: done, total: total, pct: pct, ids: ids, bySec: bySec, line: 'Manual read: ' + done + ' / ' + total + ' (' + pct + '%)', short: 'Manual read: ' + done + ' / ' + total, uiShort: MANUAL_NAME + ': ' + done + ' / ' + total };
  }
  function manReadBadge(on) { return on ? '<span class="man-check" aria-label="Read">✓</span>' : '<span class="go" aria-hidden="true">›</span>'; }


  // ---------- info fields (top card + summary) ----------
  function infoFields(cl) { var ids = cl.infoFields; return summaryFields(cl).filter(function (f) { return !ids || ids.indexOf(f.id) >= 0; }); }
  function autoPhase(iso) { if (!iso) return ''; var d = Math.floor((new Date(todayISO()) - new Date(iso)) / 864e5); return d <= 30 ? '30-Day' : d <= 60 ? '60-Day' : '90-Day'; }
  function isPhaseManual(s) { return !!(s && s.phaseManual); }
  function phaseOf(s) { return isPhaseManual(s) && s.fields && s.fields.phase ? s.fields.phase : autoPhase((s.fields || {}).hireDate); }
  function phaseHint(s) { return isPhaseManual(s) ? 'Set by trainer <button type="button" class="linkish" id="phaseReset">Reset to auto</button>' : 'Auto'; }
  function fieldVal(cl, s, f) {
    var v = s.fields[f.id];
    if (f.auto === 'phase' || f.id === 'phase') v = phaseOf(s);
    if (f.other && v === f.other) v = s.fields[f.id + 'Other'] || f.other;
    return v ? (f.type === 'date' ? fmtDay(v) : v) : '';
  }
  function prefill(cl, s) {
    summaryFields(cl).forEach(function (f) {
      if (!s.fields[f.id] && f.type !== 'date' && !f.auto && f.remember !== false) s.fields[f.id] = load('last:' + cl.id + ':' + f.id, '');
      var pr = getProfile();
      var mine = isProfilePerson(cl);
      if (pr && pr.name && (f.id === 'tech' || (f.id === 'employee' && mine))) s.fields[f.id] = pr.name;
      if (f.id === 'hireDate' && mine && pr && pr.startDate) s.fields[f.id] = pr.startDate;
      if (!s.fields[f.id] && f.default === 'today') s.fields[f.id] = todayISO();
      if (f.other && s.fields[f.id] && (f.choices || []).indexOf(s.fields[f.id]) < 0) { s.fields[f.id + 'Other'] = s.fields[f.id]; s.fields[f.id] = f.other; } // old free-text value
      if (f.type === 'select' && !f.choose && !f.auto && (f.choices || []).indexOf(s.fields[f.id]) < 0) s.fields[f.id] = (f.choices || [''])[0];
    });
  }
  function fieldHtml(cl, s, f) {
    if (f.id === 'tech' || f.id === 'employee') {
      var prN = getProfile();
      if (!prN || !prN.name) return '<div class="fld profile-needed" data-fl="' + esc(f.id) + '">' + esc(f.label) + '<a class="btn bolt wide" href="#/profile">Set up your profile first</a></div>';
      if (f.id === 'tech' || isProfilePerson(cl)) {
        s.fields[f.id] = prN.name;
        return '<div class="fld fld-ro" data-fl="' + esc(f.id) + '">' + esc(f.label) + '<div class="ro-val">' + esc(prN.name) + '</div><a class="fld-edit" href="#/profile">Edit in Profile</a></div>';
      }
    }
    var label = f.label;
    if (f.id === 'hireDate' && isProfilePerson(cl) && getProfile()) label = 'Confirm start date';
    var h = '<label class="fld" data-fl="' + esc(f.id) + '">' + esc(label);
    if (f.type === 'select') {
      var val = f.auto ? phaseOf(s) : s.fields[f.id];
      h += '<select data-sf="' + esc(f.id) + '">' + (f.choose || f.auto ? '<option value="">' + esc(f.choose || 'Set the start date') + '</option>' : '') + signOpts(f.choices || [], val) + '</select></label>';
      if (f.auto) h += '<div class="fld-hint" data-hint="' + esc(f.id) + '">' + phaseHint(s) + '</div>';
      if (f.other) h += '<label class="fld" data-fl="' + esc(f.id) + 'Other"' + (s.fields[f.id] === f.other ? '' : ' hidden') + '>' + esc(f.label) + ' (other)<input data-sf="' + esc(f.id) + 'Other" type="text" placeholder="' + esc(f.otherPlaceholder || '') + '" value="' + esc(s.fields[f.id + 'Other'] || '') + '"></label>';
      return h;
    }
    if (f.type === 'textarea') return h + '<textarea data-sf="' + esc(f.id) + '" rows="3" placeholder="' + esc(f.placeholder || '') + '">' + esc(s.fields[f.id] || '') + '</textarea></label>';
    return h + '<input data-sf="' + esc(f.id) + '" type="' + (f.type || 'text') + '" placeholder="' + esc(f.placeholder || '') + '" value="' + esc(s.fields[f.id] || '') + '"></label>';
  }
  function onField(cl, s, el) {
    var id = el.dataset.sf; if (!id) return false;
    var f = summaryFields(cl).filter(function (x) { return x.id === id; })[0];
    s.fields[id] = el.tagName === 'TEXTAREA' ? el.value : el.value.trim();
    if (f && f.remember !== false && f.type !== 'date' && !f.auto) save('last:' + cl.id + ':' + id, s.fields[id]);
    if (f && f.other) { var o = APP.querySelector('[data-fl="' + id + 'Other"]'); if (o) o.hidden = s.fields[id] !== f.other; }
    if (f && f.auto) {
      if (s.fields[id]) s.phaseManual = true;
      else { s.phaseManual = false; s.fields[id] = autoPhase(s.fields[f.autoFrom || 'hireDate']) || ''; el.value = s.fields[id]; }
      var hn = APP.querySelector('[data-hint="' + id + '"]'); if (hn) hn.innerHTML = phaseHint(s);
    }
    summaryFields(cl).forEach(function (a) {
      if (a.auto && (a.autoFrom || 'hireDate') === id && !isPhaseManual(s)) {
        delete s.fields[a.id];
        var se = APP.querySelector('select[data-sf="' + a.id + '"]'); if (se) se.value = autoPhase(s.fields[id]) || '';
        var hn2 = APP.querySelector('[data-hint="' + a.id + '"]'); if (hn2) hn2.innerHTML = phaseHint(s);
      }
    });
    if (multi(cl.id) && id === (cl.personField || 'employee')) {
      var p = people(cl.id); p.list.forEach(function (x) { if (x.key === p.cur) x.name = s.fields[id]; }); save('people:' + cl.id, p);
      var po = APP.querySelector('#personSel option[value="' + p.cur + '"]'); if (po) po.textContent = s.fields[id] || '(no name yet)';
    }
    if (f && f.id === 'hireDate' && isProfilePerson(cl)) applyProfile({ startDate: s.fields[id] });
    var fl = el.closest('.fld'); if (fl) fl.classList.remove('missing');
    putState(cl.id, s); return true;
  }
  function infoCardHtml(cl, s) {
    if (!cl.infoCard) return '';
    var h = '<section class="sum-block info-card" id="infoCard"><h2>' + esc(cl.infoCard) + '</h2><div class="form">' + infoFields(cl).map(function (f) { return fieldHtml(cl, s, f); }).join('') + '</div><p class="info-msg" id="infoMsg" hidden></p>';
    if (multi(cl.id)) {
      var p = people(cl.id);
      h += '<details class="people"' + (p.list.length > 1 ? ' open' : '') + '><summary>Training more than one person on this phone?</summary><div class="form"><label class="fld">Whose progress<select id="personSel">' +
        p.list.map(function (x) { return '<option value="' + esc(x.key) + '"' + (x.key === p.cur ? ' selected' : '') + '>' + esc(x.name || '(no name yet)') + '</option>'; }).join('') +
        '<option value="__add">➕ Add another person</option></select></label></div><p class="fld-hint">Each person keeps separate progress on this phone.</p></details>';
    }
    return h + '</section>';
  }

  // ---------- submit (Google Form, offline queue, text fallback) + local history ----------
  var submitCfg = null, HOW = { sent: 'sent to office', queued: 'saved, will send when back online', shared: 'shared by text' };
  function getSubmitCfg() { return submitCfg ? Promise.resolve(submitCfg) : getJSON('checklists/submit.json').then(function (d) { submitCfg = d; return d; }, function () { return {}; }); }
  function hm(ts) { return new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
  function submittedHtml(cl, s) {
    var x = s.submitted; if (!x) return '';
    return '<div class="sub-ok ' + esc(x.how) + '"><b>✅ Submitted ' + esc(hm(x.at)) + (x.by ? ' by ' + esc(x.by) : '') + '</b><span>' + esc(HOW[x.how] || '') + '</span>' +
      (cl.submitNewCheck ? '<button class="btn primary wide" id="newCheckBtn">Start new check</button>' : '') + '</div>';
  }
  function historyHtml(cl) {
    var hs = load('history:' + cl.id, []); if (!hs.length) return '';
    return '<details class="hist" id="hist"><summary><b>Recent submissions (' + hs.length + ')</b></summary><ul class="hist-list">' + hs.map(function (x) {
      return '<li><details><summary>' + esc(fmtDate(x.at)) + ' · ' + esc(x.who || '(no name)') + (x.what ? ' · ' + esc(x.what) : '') + '<br><span class="hist-score">' + esc(x.score) + '</span> <span class="hist-how ' + esc(x.how) + '">' + esc(HOW[x.how] || x.how) + '</span></summary><pre class="share">' + esc(x.text) + '</pre></details></li>';
    }).join('') + '</ul></details>';
  }
  function submitCardHtml(cl, s) {
    if (!cl.submit) return '';
    return '<section class="sum-block submit-card" id="submitCard">' + (cl.submitHint ? '<p class="fld-hint">' + esc(cl.submitHint) + '</p>' : '') +
      (cl.submitNotes ? '<div class="form">' + fieldHtml(cl, s, cl.submitNotes) + '</div>' : '') +
      '<button class="btn bolt wide big-submit" id="submitBtn">' + esc(cl.submitLabel || 'Submit') + '</button>' +
      '<button class="btn wide" id="textBtn">💬 Also text it</button>' +
      '<div id="submitted">' + submittedHtml(cl, s) + '</div><div id="histWrap">' + historyHtml(cl) + '</div>' +
      '<a class="sum-link" href="#/c/' + esc(cl.id) + '/summary">View full summary ›</a></section>';
  }
  function shareText(cl, text) {
    if (navigator.share) navigator.share({ title: cl.title, text: text }).catch(function (err) { if (err && err.name !== 'AbortError') copy(text); });
    else copy(text);
  }
  function payload(cl, s, rep) {
    var F = {}; summaryFields(cl).forEach(function (f) { F[f.id] = fieldVal(cl, s, f); });
    var at = fmtDate(Date.now()), L = function (a) { return a.join('\n'); }, mn = function (it) { return it.qty ? ' (min ' + it.qty + ')' : ''; };
    if (has(cl, 'yesno')) return { name: F.tech, truck: F.truck, date: F.date, submittedAt: at, score: rep.st.done + ' / ' + rep.st.total + ' (' + rep.st.pct + '%)',
      missing: L(rep.flagged.map(function (f) { return '- ✗ ' + itemLabel(cl.id, f.it.id, f.it.name) + mn(f.it); })),
      notes: L(rep.flagged.filter(function (f) { return f.note; }).map(function (f) { return '- ✗ ' + itemLabel(cl.id, f.it.id, f.it.name) + ': ' + f.note; })),
      unanswered: L(rep.unchecked.map(function (f) { return '- ' + itemLabel(cl.id, f.it.id, f.it.name) + mn(f.it); })) };
    var done = [], open = [], who = {}, st = {};
    allItems(cl).forEach(function (x) {
      var id = x.item.id;
      if (s.checked[id]) { var by = signedBy(cl, s, id); if (by) who[by] = 1; done.push('- ' + itemLabel(cl.id, id, x.item.name) + ' (' + itemMeta(cl, s, id).join(' · ') + ')'); st[id] = 'done|' + (s.date[id] || '') + '|' + by; }
      else { open.push('- ' + itemLabel(cl.id, id, x.item.name)); st[id] = 'open'; }
    });
    var rs = manReadSummary();
    st._manualRead = rs.ids;
    return { employee: F.employee, startDate: F.hireDate, phase: F.phase, submittedAt: at, signedOffBy: Object.keys(who).join(', '),
      completed: rep.st.done + ' / ' + rep.st.total + ' (' + rep.st.pct + '%)', completedItems: L(done), openItems: L(open),
      notes: rs.line + (s.fields.notes ? '\n' + s.fields.notes : ''), itemStatus: JSON.stringify(st) };
  }
  function postForm(action, body) { return fetch(action, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body }); }
  function enqueue(q) { var a = load('submitQueue', []); a.push(q); save('submitQueue', a); }
  var flushing = false;
  function flushQueue() {
    if (flushing || navigator.onLine === false || !load('submitQueue', []).length) return;
    flushing = true; var n = 0;
    function done() { flushing = false; if (n) { toast('Sent ' + n + ' saved submission' + (n > 1 ? 's' : '') + ' to the office ✓'); if (/^checklist:/.test(view)) route(); } }
    (function next() {
      var a = load('submitQueue', []); if (!a.length) return done();
      var q = a[0];
      postForm(q.action, q.body).then(function () {
        save('submitQueue', load('submitQueue', []).filter(function (x) { return x.id !== q.id; })); n++;
        var hs = load('history:' + q.cl, []); hs.forEach(function (h) { if (h.qid === q.id) h.how = 'sent'; }); save('history:' + q.cl, hs);
        var st = load('state:' + q.skey, null); if (st && st.submitted && st.submitted.qid === q.id) { st.submitted.how = 'sent'; save('state:' + q.skey, st); }
        next();
      }, done);
    })();
  }
  function doSubmit(cl, s, after) {
    var miss = [];
    summaryFields(cl).forEach(function (f) { if (!f.required) return; var v = s.fields[f.id]; if (!v || (f.other && v === f.other && !s.fields[f.id + 'Other'])) miss.push(f); });
    $all('.fld.missing', APP).forEach(function (e) { e.classList.remove('missing'); });
    var msg = $('#infoMsg');
    if (miss.length) {
      miss.forEach(function (f) { var l = APP.querySelector('[data-fl="' + f.id + (f.other && s.fields[f.id] === f.other ? 'Other' : '') + '"]'); if (l) l.classList.add('missing'); });
      var names = miss.map(function (f) { return (f.id === 'hireDate' && isProfilePerson(cl) && getProfile()) ? 'Confirm start date' : f.label; });
      if (msg) { msg.hidden = false; msg.textContent = 'Please fill in: ' + names.join(', ') + '.'; }
      var card = $('#infoCard'); if (card) { card.scrollIntoView({ block: 'start' }); window.scrollBy(0, -80); }
      var fi = APP.querySelector('.fld.missing input, .fld.missing select'); if (fi) fi.focus({ preventScroll: true });
      toast('Fill in ' + names.join(' and ') + ' first'); return;
    }
    if (msg) msg.hidden = true;
    var rep = buildReport(cl, s);
    if (cl.submitWarnUnanswered && rep.unchecked.length && !confirm(rep.unchecked.length + ' item' + (rep.unchecked.length > 1 ? 's are' : ' is') + ' not answered yet. Submit anyway?')) return;
    function go(cfg) {
      var c = (cfg || {})[cl.id] || {}, data = payload(cl, s, rep), at = Date.now();
      function fin(how, qid) {
        s.submitted = { at: at, by: data.name || data.employee || '', how: how, qid: qid || null }; putState(cl.id, s);
        var hs = load('history:' + cl.id, []);
        hs.unshift({ at: at, who: s.submitted.by, what: has(cl, 'yesno') ? data.truck : data.phase, score: has(cl, 'yesno') ? '✓ ' + data.score + (rep.flagged.length ? ' · ✗ ' + rep.flagged.length : '') : data.completed + ' done', how: how, qid: qid || null, text: rep.text });
        save('history:' + cl.id, hs.slice(0, 10)); after();
      }
      if (!c.formAction) { shareText(cl, rep.text); fin('shared'); return; } // office form not set up yet: share sheet / copy
      var body = new URLSearchParams(); Object.keys(c.fields || {}).forEach(function (k) { if (c.fields[k] && data[k] !== undefined) body.append(c.fields[k], data[k]); });
      var q = { id: 'q' + at, skey: skey(cl.id), cl: cl.id, action: c.formAction, body: body.toString(), at: at };
      if (navigator.onLine === false) { enqueue(q); fin('queued', q.id); toast('No signal. Saved, will send when back online.'); return; }
      postForm(q.action, q.body).then(function () { fin('sent'); toast('Submitted ✓ sent to office'); },
        function () { enqueue(q); fin('queued', q.id); toast('Could not reach the office. Saved, will send later.'); });
    }
    if (submitCfg) go(submitCfg); else getSubmitCfg().then(go); // sync when preloaded, so the share sheet keeps the tap
  }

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
  function flagMap(cl, s) { return has(cl, 'yesno') ? s.no : s.low; }
  function stats(cl, s) { var total = 0, done = 0, flagged = 0, fm = flagMap(cl, s);
    allItems(cl).forEach(function (x) { total++; if (s.checked[x.item.id]) done++; if (fm[x.item.id]) flagged++; });
    return { total: total, done: done, flagged: flagged, pct: total ? Math.round(done * 100 / total) : 0 }; }
  function getIndex() { return indexData ? Promise.resolve(indexData) : getJSON('checklists/index.json').then(function (d) { indexData = d; return d; }); }
  function entries(idx) { var out = []; idx.groups.forEach(function (g) { g.items.forEach(function (c) { if (!c.soon) out.push(c); }); }); return out; }
  function entry(id) { return getIndex().then(function (idx) { var e = entries(idx).filter(function (c) { return c.id === id; })[0]; if (!e) throw new Error('Not found: ' + id); return e; }); }
  function groupOf(id) { return ((indexData && indexData.groups) || []).filter(function (g) { return g.items.some(function (c) { return c.id === id; }); })[0]; }
  function backToGroup(id) { var g = groupOf(id); return g ? '<a class="back" href="#/g/' + esc(g.id) + '">‹ ' + esc(g.title) + '</a>' : '<a class="back" href="#/">‹ HHR Toolbox</a>'; }
  function cardHref(c) { return c.type === 'handbook' ? '#/handbook' : c.type === 'guide' ? '#/guide' : c.type === 'manual' ? '#/manual' : c.type === 'scope' ? '#/scope' : '#/c/' + esc(c.id); }
  function getData(id) { if (cache[id]) return Promise.resolve(cache[id]); return entry(id).then(function (e) { return getJSON(e.file).then(function (d) { cache[id] = d; return d; }); }); }
  function clearHandlers() { APP.onclick = null; APP.oninput = null; APP.onchange = null; }

  // ---------- training manual: section list -> topic list -> one topic (#/manual, #/manual/<sec>, #/manual/<sec>/<item>) ----------
  var MAN_BASE = 'training-manual/';
  var manMissing = false; // until manual.json ships, ask once per app start
  function getManual() { if (manMissing) return Promise.resolve(null); return getData('manual').catch(function () { manMissing = true; return null; }); }
  function manItems(m) {
    var out = [];
    ((m && m.sections) || []).forEach(function (sec, si) { (sec.items || []).forEach(function (it, ii) { out.push({ sec: sec, item: it, id: it.id || ('m' + (si + 1) + '-' + (ii + 1)) }); }); });
    return out;
  }
  function mdInline(t) {
    return esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, a, u) { return /^(https?:|#|mailto:|tel:)/.test(u) ? '<a href="' + u + '"' + (/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : '') + '>' + a + '</a>' : a; });
  }
  function md(src) { // small markdown subset: headings, lists, quotes, paragraphs, bold/italic/code/links
    var out = '', list = null, para = [];
    function flushP() { if (para.length) { out += '<p>' + mdInline(para.join(' ')) + '</p>'; para = []; } }
    function flushL() { if (list) { out += '</' + list + '>'; list = null; } }
    String(src || '').split(/\r?\n/).forEach(function (ln) {
      var m;
      if (!ln.trim()) { flushP(); flushL(); return; }
      if ((m = ln.match(/^(#{1,4})\s+(.*)$/))) { flushP(); flushL(); var lv = Math.min(m[1].length + 2, 6); out += '<h' + lv + '>' + mdInline(m[2]) + '</h' + lv + '>'; return; }
      if ((m = ln.match(/^\s*[-*•]\s+(.*)$/)) || (m = ln.match(/^\s*\d+[.)]\s+(.*)$/))) {
        var t = /^\s*\d/.test(ln) ? 'ol' : 'ul'; flushP(); if (list !== t) { flushL(); out += '<' + t + '>'; list = t; } out += '<li>' + mdInline(m[1]) + '</li>'; return; }
      if ((m = ln.match(/^>\s?(.*)$/))) { flushP(); flushL(); out += '<blockquote>' + mdInline(m[1]) + '</blockquote>'; return; }
      flushL(); para.push(ln.trim());
    });
    flushP(); flushL(); return out;
  }
  function manImg(im) {
    if (typeof im === 'string') im = { src: im };
    var src = im.src || im.file || im.path || im.url || ''; if (!src) return '';
    if (!/^(https?:|data:|\/)/.test(src)) src = MAN_BASE + src.replace(/^\.\//, '');
    var cap = im.caption || '', cred = im.credit || '';
    return '<figure class="man-fig"><img src="' + esc(src) + '" alt="' + esc(im.alt || cap) + '" loading="lazy">' +
      (cap || cred ? '<figcaption>' + esc(cap) + (cred ? (cap ? '<br>' : '') + '<span class="man-credit">' + esc(cred) + '</span>' : '') + '</figcaption>' : '') + '</figure>';
  }
  function cliIds(it) { return [].concat(it.checklistItemId || []).filter(Boolean); }
  function manSec(m, id) { return ((m && m.sections) || []).filter(function (s) { return s.id === id; })[0]; }
  function manFind(m, sid, iid) { // resolve a section + item, including leftover #/manual/<itemId> links
    if (m && m.idAliases && m.idAliases[iid]) iid = m.idAliases[iid]; // merged topics (Dec 2026 reorganization)
    var all = manItems(m), hit = all.filter(function (x) { return x.id === iid || cliIds(x.item).indexOf(iid) >= 0; })[0];
    if (hit) return hit;
    var sec = manSec(m, sid); if (!sec) return null;
    hit = all.filter(function (x) { return x.sec === sec && (x.id === iid || cliIds(x.item).indexOf(iid) >= 0); })[0];
    return hit || null;
  }
  function manHref(sec, item) {
    if (!sec) return '#/manual';
    var sid = typeof sec === 'string' ? sec : sec.id;
    if (!item) return '#/manual/' + encodeURIComponent(sid);
    var iid = typeof item === 'string' ? item : (item.id || (cliIds(item)[0] || ''));
    return '#/manual/' + encodeURIComponent(sid) + '/' + encodeURIComponent(iid);
  }
  function splitTrainer(body) {
    var i = String(body || '').search(/(?:^|\n)#{2,4}\s*Check your understanding\b/i);
    if (i < 0) i = String(body || '').search(/\*Trainer:/i);
    if (i < 0) return { body: body || '', q: '' };
    return { body: body.slice(0, i).trim(), q: body.slice(i).trim() };
  }
  function rememberMan(sec, item) { if (sec && item) save('manual:last', { sec: sec.id || sec, item: item.id || item, at: Date.now() }); }
  function lastMan(m) {
    var last = load('manual:last', null); if (!last) return null;
    return manFind(m, last.sec, last.item);
  }
  function manSearchHits(m, raw) {
    var q = raw.trim().toLowerCase(); if (!q) return [];
    var toks = q.split(/\s+/).filter(Boolean);
    function bag(x) { return (numText('manual', x.id) + peerNum(numOf('manual', x.id)) + ' ' + (x.item.title || '') + ' ' + (x.item.summary || '') + ' ' + (x.item.body || '')).toLowerCase(); }
    function score(x) {
      var t = (x.item.title || '').toLowerCase(), s = (x.item.summary || '').toLowerCase(), b = bag(x), n = 0;
      toks.forEach(function (w) { if (t.indexOf(w) >= 0) n += 6; else if (s.indexOf(w) >= 0) n += 3; else if (b.indexOf(w) >= 0) n += 1; else n -= 20; });
      return n;
    }
    var want = raw.trim();
    var peer = peerNum(want);
    if (NUM.byNum[want] || (peer && NUM.byNum[peer])) {
      var mid = (NUM.byNum[want] && AREA_TITLE_KEY[NUM.byNum[want].area] === 'manual') ? NUM.byNum[want].id : ((NUM.byNum[peer] || {}).id);
      var hit = manItems(m).filter(function (x) { return x.id === mid; })[0];
      if (hit) return [{ x: hit, s: 100 }];
    }
    return manItems(m).map(function (x) { return { x: x, s: score(x) }; }).filter(function (r) { return r.s > 0; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 20);
  }
  function renderManual(m, secId, itemId) {
    clearHandlers();
    if (!m || !m.sections || !m.sections.length) {
      view = 'manual'; document.title = MANUAL_NAME + ' · HHR Toolbox';
      APP.innerHTML = backToGroup('manual') + '<section class="hero"><h1>📗 ' + MANUAL_NAME + '</h1><p class="sub">Coming soon. The manual is being written. For now, use the 📘 How to notes on the ' + TRAINING_NAME + '.</p></section>';
      return;
    }
    if (itemId) { renderManTopic(m, secId, itemId); return; }
    if (secId) { renderManSection(m, secId); return; }
    renderManHome(m);
  }
  function renderManHome(m) {
    view = 'manual'; document.title = MANUAL_NAME + ' · HHR Toolbox';
    var last = lastMan(m);
    var h = backToGroup('manual');
    h += '<section class="hero"><h1>📗 ' + numSpan('manual', 'manual') + esc(MANUAL_NAME) + '</h1><p class="sub">Open a section, then a topic. Search titles and text below.</p></section>' +
      (m.intro ? '<details class="sum-block man-intro"><summary><b>How to use this manual</b></summary><div class="man-body">' + md(m.intro) + '</div></details>' : '');
    var rs = manReadSummary(m);
    h += '<div class="man-prog"><div class="caption" id="manReadCap">' + esc(rs.line) + '</div><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + rs.pct + '"><i style="width:' + rs.pct + '%"></i></div></div>';
    if (last) h += '<a class="sum-block man-continue" href="' + manHref(last.sec, last) + '"><span class="man-kicker">Continue reading</span><b>' + numSpan('manual', last.id) + esc(last.item.title) + '</b><span class="s">' + numText('manual', last.sec.id) + esc(last.sec.title) + '</span></a>';
    h += '<div class="tools"><div class="search"><input id="mq" type="search" placeholder="Search the manual…" autocomplete="off" aria-label="Search the training manual"><button id="mqx" aria-label="Clear search" hidden>×</button></div></div>';
    h += '<div id="msecs" class="list">';
    m.sections.forEach(function (sec) {
      var n = (sec.items || []).length, secR = rs.bySec[sec.id] || { done: 0, total: n, pct: 0 };
      h += '<a class="cl-card" data-msec="' + esc(sec.id) + '" href="' + manHref(sec) + '"><span class="ico" aria-hidden="true">📗</span><div><div class="t">' + numSpan('manual', sec.id) + esc(sec.title) + '</div><div class="s">' + n + ' topic' + (n === 1 ? '' : 's') + ' · ' + secR.done + ' / ' + n + ' read</div><div class="mini"><i style="width:' + secR.pct + '%"></i></div></div><span class="go" aria-hidden="true">›</span></a>';
    });
    h += '</div><div id="mres" hidden></div>';
    APP.innerHTML = h;
    function show(q) {
      var hits = manSearchHits(m, q); $('#mqx').hidden = !q.trim();
      var cont = $('.man-continue'); if (cont) cont.hidden = !!q.trim();
      if (!q.trim()) { $('#msecs').hidden = false; $('#mres').hidden = true; $('#mres').innerHTML = ''; return; }
      $('#msecs').hidden = true; $('#mres').hidden = false;
      if (!hits.length) { $('#mres').innerHTML = '<p class="wg-sub">No topics match “' + esc(q.trim()) + '”.</p>'; return; }
      $('#mres').innerHTML = '<p class="wg-sub">' + hits.length + ' topic' + (hits.length > 1 ? 's' : '') + ' for “' + esc(q.trim()) + '”</p>' + hits.map(function (r) {
        var on = !!manReads()[r.x.id];
        return '<a class="cl-card man-hit' + (on ? ' is-read' : '') + '" href="' + manHref(r.x.sec, r.x) + '"><div><div class="t">' + numSpan('manual', r.x.id) + esc(r.x.item.title) + '</div><div class="s">' + numText('manual', r.x.sec.id) + esc(r.x.sec.title) + (r.x.item.summary ? ' · ' + esc(r.x.item.summary) : '') + '</div></div>' + manReadBadge(on) + '</a>';
      }).join('');
    }
    APP.oninput = function (e) { if (e.target.id === 'mq') show(e.target.value); };
    APP.onclick = function (e) { if (e.target.closest && e.target.closest('#mqx')) { $('#mq').value = ''; show(''); $('#mq').focus(); } };
  }
  function renderManSection(m, secId) {
    var sec = manSec(m, secId);
    if (!sec) { var hit = manFind(m, '', secId); if (hit) { location.hash = manHref(hit.sec, hit); return; } renderManHome(m); return; }
    view = 'manual:' + sec.id; document.title = sec.title + ' · ' + MANUAL_NAME;
    var h = '<a class="back" href="#/manual">‹ ' + MANUAL_NAME + '</a>';
    h += '<section class="hero"><h1>' + numSpan('manual', sec.id) + esc(sec.title) + '</h1><p class="sub">' + (sec.items || []).length + ' topics</p></section><div class="list man-topics">';
    var reads = manReads();
    (sec.items || []).forEach(function (it, i) {
      var x = { sec: sec, item: it, id: it.id || ('m' + (i + 1)) }, on = !!reads[x.id];
      h += '<a class="cl-card' + (on ? ' is-read' : '') + '" data-mitem="' + esc(x.id) + '" href="' + manHref(sec, x) + '"><div><div class="t">' + numSpan('manual', x.id) + esc(it.title) + '</div>' + (it.summary ? '<div class="s">' + esc(it.summary) + '</div>' : '') + '</div>' + manReadBadge(on) + '</a>';
    });
    APP.innerHTML = h + '</div>';
  }
  function renderManTopic(m, secId, itemId) {
    var hit = manFind(m, secId, itemId);
    if (!hit) { renderManSection(m, secId); return; }
    if (hit.sec.id !== secId) { location.replace(manHref(hit.sec, hit)); return; }
    rememberMan(hit.sec, hit);
    view = 'manual:' + hit.sec.id + '/' + hit.id; document.title = hit.item.title + ' · ' + MANUAL_NAME;
    var all = manItems(m), idx = -1; all.forEach(function (x, i) { if (x.id === hit.id) idx = i; });
    var prev = idx > 0 ? all[idx - 1] : null, next = idx >= 0 && idx < all.length - 1 ? all[idx + 1] : null;
    var parts = splitTrainer(hit.item.body || '');
    var ids = cliIds(hit.item);
    var h = '<a class="back" href="' + manHref(hit.sec) + '">‹ Back to section</a>';
    var mnum = numOf('manual', hit.id), cnum = peerNum(mnum);
    h += '<article class="man-topic" id="man-' + esc(hit.id) + '"><p class="man-kicker">' + numSpan('manual', hit.sec.id) + esc(hit.sec.title) + ' · ' + (idx + 1) + ' of ' + all.length + '</p>';
    h += '<h1>' + numSpan('manual', hit.id) + esc(hit.item.title) + '</h1>';
    if (cnum) h += '<p class="xref">' + (ids.length ? '<a href="#/c/onboarding/' + esc(ids[0]) + '">Checklist ' + esc(cnum) + '</a>' : 'Checklist ' + esc(cnum)) + '</p>';
    if (hit.item.summary) h += '<p class="sub">' + esc(hit.item.summary) + '</p>';
    var readOn = manReads()[hit.id];
    h += '<button class="btn' + (readOn ? ' wide big-read on' : ' bolt wide big-read') + '" id="markRead" aria-pressed="' + (readOn ? 'true' : 'false') + '">' + (readOn ? 'Read ✓ <span class="s">' + esc(fmtDay(readOn)) + ' · tap to undo</span>' : 'Mark as read') + '</button>';
    h += '<div class="man-body">' + md(parts.body) + '</div>';
    h += (hit.item.images || []).map(manImg).join('');
    if (parts.q) h += '<details class="man-q sum-block"><summary><b>Check your understanding</b><span class="s"> Trainer questions — tap to open</span></summary><div class="man-body">' + md(parts.q) + '</div></details>';
    if (ids.length) h += '<a class="btn wide man-cli" href="#/c/onboarding/' + esc(ids[0]) + '">✓ Go to ' + TRAINING_NAME + (cnum ? ' ' + cnum : ' item') + '</a>';
    h += '<nav class="man-pn">' + (prev ? '<a class="btn" href="' + manHref(prev.sec, prev) + '">‹ Prev<span class="s">' + numText('manual', prev.id) + esc(prev.item.title) + '</span></a>' : '<span></span>') +
      (next ? '<a class="btn" href="' + manHref(next.sec, next) + '">Next ›<span class="s">' + numText('manual', next.id) + esc(next.item.title) + '</span></a>' : '<span></span>') + '</nav></article>';
    APP.innerHTML = h;
    APP.onclick = function (e) {
      var t = e.target.closest('#markRead'); if (!t) return;
      var rec = manToggleRead(hit.id)[hit.id];
      t.className = 'btn ' + (rec ? 'wide big-read on' : 'bolt wide big-read');
      t.setAttribute('aria-pressed', rec ? 'true' : 'false');
      t.innerHTML = rec ? 'Read ✓ <span class="s">' + esc(fmtDay(rec)) + ' · tap to undo</span>' : 'Mark as read';
    };
  }
  function addManualLinks(cl) { // 'Read in manual' on checklist items that have a manual entry — deep-links to the topic page
    getManual().then(function (m) {
      if (!m || view.indexOf('checklist:' + cl.id) !== 0) return;
      manItems(m).forEach(function (x) { cliIds(x.item).forEach(function (cid) {
        var li = APP.querySelector('.item[data-id="' + cid + '"]'); if (!li || $('.man-link', li)) return;
        var ex = $('.extra', li); if (!ex) { ex = document.createElement('div'); ex.className = 'extra'; li.insertBefore(ex, $('.howto', li)); }
        var a = document.createElement('a'); a.className = 'man-link'; a.href = manHref(x.sec, x);
        var mn = numOf('manual', x.id); a.textContent = mn ? ('📗 Manual ' + mn) : '📗 Read in manual'; ex.appendChild(a);
      }); });
    });
  }
  function jumpChecklistItem(id) {
    var li = APP.querySelector('.item[data-id="' + id + '"]'); if (!li) return;
    var sec = li.closest('.section'); if (sec) setOpen(sec, true);
    li.scrollIntoView({ block: 'start' }); window.scrollBy(0, -80); li.classList.add('flash');
    setTimeout(function () { li.classList.remove('flash'); }, 1600);
  }


  // ---------- first-run registration + How to use this app ----------
  function knowYouFieldsHtml(pr) {
    var b = parseBirthday(pr.birthday), max = b.month ? daysInMonth(b.month) : 31, dh = '<option value="">Day…</option>', i;
    for (i = 1; i <= max; i++) { var v = pad2(i); dh += '<option value="' + v + '"' + (b.day === v ? ' selected' : '') + '>' + i + '</option>'; }
    return '<label class="fld" data-fl="birthday">Birthday <span class="fld-hint">(month and day only — no year)</span><span class="fld-pair"><select id="regBMonth" aria-label="Birth month"><option value="">Month…</option>' +
      MONTHS.map(function (name, i) { var v = pad2(i + 1); return '<option value="' + v + '"' + (b.month === v ? ' selected' : '') + '>' + name + '</option>'; }).join('') +
      '</select><select id="regBDay" aria-label="Birth day">' + dh + '</select></span></label>' +
      '<label class="fld" data-fl="candy">Favorite candy bar / snack<input id="regCandy" type="text" autocomplete="off" placeholder="Candy bar or snack" value="' + esc(pr.candy || '') + '"></label>' +
      '<label class="fld" data-fl="drink">Favorite drink<input id="regDrink" type="text" autocomplete="off" placeholder="Drink" value="' + esc(pr.drink || '') + '"></label>' +
      '<label class="fld" data-fl="tshirt">T-shirt size<select id="regTshirt"><option value="">Choose a size…</option>' + SIZES.map(function (x) { return '<option' + (pr.tshirt === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld" data-fl="sweatshirt">Sweatshirt size<select id="regSweatshirt"><option value="">Choose a size…</option>' + SIZES.map(function (x) { return '<option' + (pr.sweatshirt === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld" data-fl="emergency">Emergency contact name<input id="regEmerName" type="text" autocomplete="off" placeholder="Contact name" value="' + esc(pr.emergency || '') + '"></label>' +
      '<label class="fld" data-fl="emergencyPhone">Emergency contact phone<input id="regEmerPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="Contact phone" value="' + esc(pr.emergencyPhone || '') + '"></label>';
  }
  function bindBirthdayDays() {
    var mo = $('#regBMonth'), dy = $('#regBDay'); if (!mo || !dy) return;
    mo.addEventListener('change', function () {
      var keep = dy.value, max = daysInMonth(mo.value), h = '<option value="">Day…</option>', i;
      for (i = 1; i <= max; i++) { var v = pad2(i); h += '<option value="' + v + '"' + (keep === v ? ' selected' : '') + '>' + i + '</option>'; }
      dy.innerHTML = h; if (+keep > max) dy.value = '';
    });
  }
  function profileFormHtml(pr, title, sub, withKnowYou) {
    return '<section class="hero"><h1>' + esc(title) + '</h1><p class="sub">' + esc(sub) + '</p><div class="form" id="regForm">' +
      '<label class="fld" data-fl="name">Full name<input id="regName" type="text" autocomplete="name" placeholder="Your full name" value="' + esc(pr.name) + '"></label>' +
      '<label class="fld" data-fl="role">Role<select id="regRole"><option value="">Choose a role…</option>' + ROLES.map(function (r) { return '<option' + (pr.role === r ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld" data-fl="startDate">Start date<input id="regStart" type="date" value="' + esc(pr.startDate || todayISO()) + '"></label>' +
      '<label class="fld" data-fl="phone">Phone<input id="regPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="Mobile number" value="' + esc(pr.phone) + '"></label>' +
      (withKnowYou ? knowYouFieldsHtml(pr) : '') +
      '</div><p class="info-msg" id="infoMsg" hidden></p></section>';
  }
  function readVal(id, fallback) { var el = $('#' + id); return el ? (el.value || '').trim() : (fallback || ''); }
  function readProfileForm() {
    var prev = getProfile() || {}, g = guessedReg(), month = $('#regBMonth') && $('#regBMonth').value, day = $('#regBDay') && $('#regBDay').value, birthday;
    if ($('#regBMonth') || $('#regBDay')) birthday = (month && day) ? (pad2(month) + '-' + pad2(day)) : '';
    else birthday = g.birthday || '';
    return {
      name: readVal('regName', g.name), role: readVal('regRole', g.role), startDate: readVal('regStart', g.startDate) || todayISO(), phone: readVal('regPhone', g.phone),
      key: prev.key || g.key || 'p1', birthday: birthday, candy: readVal('regCandy', g.candy), drink: readVal('regDrink', g.drink),
      tshirt: readVal('regTshirt', g.tshirt), sweatshirt: readVal('regSweatshirt', g.sweatshirt),
      emergency: readVal('regEmerName', g.emergency), emergencyPhone: readVal('regEmerPhone', g.emergencyPhone)
    };
  }
  function validateProfileForm(needCore, needKnowYou) {
    if (needCore === undefined) needCore = !!$('#regName');
    if (needKnowYou === undefined) needKnowYou = !!$('#regBMonth') || !!$('#regCandy');
    var pr = readProfileForm(), miss = [];
    if (needCore) {
      if (!pr.name) miss.push(['name', 'Full name']);
      if (!pr.role) miss.push(['role', 'Role']);
      if (!pr.startDate) miss.push(['startDate', 'Start date']);
      if (!pr.phone) miss.push(['phone', 'Phone']);
    }
    if (needKnowYou) {
      if (!pr.birthday) miss.push(['birthday', 'Birthday']);
      if (!pr.candy) miss.push(['candy', 'Favorite candy bar / snack']);
      if (!pr.drink) miss.push(['drink', 'Favorite drink']);
      if (!pr.tshirt) miss.push(['tshirt', 'T-shirt size']);
      if (!pr.sweatshirt) miss.push(['sweatshirt', 'Sweatshirt size']);
      if (!pr.emergency) miss.push(['emergency', 'Emergency contact name']);
      if (!pr.emergencyPhone) miss.push(['emergencyPhone', 'Emergency contact phone']);
    }
    $all('.fld.missing', APP).forEach(function (e) { e.classList.remove('missing'); });
    var msg = $('#infoMsg');
    if (miss.length) {
      miss.forEach(function (m) { var l = APP.querySelector('[data-fl="' + m[0] + '"]'); if (l) l.classList.add('missing'); });
      if (msg) { msg.hidden = false; msg.textContent = 'Please fill in: ' + miss.map(function (m) { return m[1]; }).join(', ') + '.'; }
      var fi = APP.querySelector('.fld.missing input, .fld.missing select'); if (fi) fi.focus();
      return null;
    }
    if (msg) msg.hidden = true;
    return pr;
  }
  function postProfileToTraining(pr, kind) { // training form only; no new form. kind is REGISTRATION or PROFILE UPDATE
    getSubmitCfg().then(function (cfg) {
      var c = (cfg || {}).onboarding || {}; if (!c.formAction) return;
      getJSON('checklists/onboarding.json').then(function (cl) {
        cache[cl.id] = cl;
        var s = getState(cl.id); s.fields = s.fields || {}; s.fields.employee = pr.name; s.fields.hireDate = pr.startDate;
        var data = payload(cl, s, buildReport(cl, s));
        if (!s.phaseManual) delete s.fields.phase;
        data.employee = pr.name; data.startDate = pr.startDate; data.phase = phaseOf(s);
        data.notes = kind + ' role=' + pr.role + ' phone=' + (pr.phone || '') + ' ' + knowYouNotes(pr);
        var body = new URLSearchParams(); Object.keys(c.fields || {}).forEach(function (k) { if (c.fields[k] && data[k] !== undefined) body.append(c.fields[k], data[k]); });
        var q = { id: 'q' + Date.now(), skey: skey(cl.id), cl: cl.id, action: c.formAction, body: body.toString(), at: Date.now() };
        var hello = kind === 'REGISTRATION';
        if (navigator.onLine === false) { enqueue(q); toast(hello ? ('Welcome, ' + pr.name + '. Saved, will send when back online.') : 'Saved, will send when back online.'); return; }
        postForm(q.action, q.body).then(function () { toast(hello ? ('Welcome, ' + pr.name + ' — sent to the office') : 'Saved — sent to the office'); },
          function () { enqueue(q); toast(hello ? ('Welcome, ' + pr.name + '. Saved, will send later.') : 'Saved, will send later.'); });
      }).catch(function () {});
    });
  }
  // ---------- v25: Employee Handbook acknowledgement (sign in the app) ----------
  var ACK_ITEM = 'd7-read-and-sign-employee-handbook';
  var ACK_TEXT = 'I have received and read the Hydro Heroes Employee Handbook, understand it, and agree to follow its policies. I understand policies may change and that it is my responsibility to ask questions.';
  var ACK_MAX_SIG = 40000; // keep the signature data URL well under a Google Sheets cell (50,000 characters)
  function ackKey() { return 'handbookAck:' + personKey(); }
  function ackRec() { return load(ackKey(), null); }
  function ackSigned(hb) { var r = ackRec(); return !!(r && hb && r.version === hb.version); }
  function ackStatusHtml(hb, where) {
    var r = ackRec();
    if (ackSigned(hb)) return '<div class="ack-card ack-ok" data-ack="' + where + '"><span class="ack-badge">✅ Signed on ' + esc(fmtDay(r.date)) + '</span><span class="s">' + esc(r.name) + ' · ' + esc(hb.version) + (r.how === 'queued' ? ' · will send when back online' : '') + '</span><a class="sum-link" href="#/handbook/sign">View acknowledgement ›</a></div>';
    var again = r && r.version !== hb.version;
    return '<div class="ack-card ack-need" data-ack="' + where + '"><b>' + (again ? '✍️ The handbook was updated. Please sign the new version.' : '✍️ Handbook acknowledgement not signed yet') + '</b>' +
      (again ? '<span class="s">You signed ' + esc(r.version) + ' on ' + esc(fmtDay(r.date)) + '.</span>' : '') +
      '<a class="btn bolt wide" href="#/handbook/sign">Read &amp; sign the acknowledgement ›</a></div>';
  }
  function checkAckItem(rec) { // the training checklist item is checked (with the signing date) when the employee signs
    var s = getState('onboarding');
    if (!s.checked[ACK_ITEM]) { s.checked[ACK_ITEM] = true; s.date[ACK_ITEM] = rec.date; putState('onboarding', s); return true; }
    return false;
  }
  function sigDataUrl(cv) { // downscale onto white so the PNG stays small; fall back to JPEG if needed
    var w = 360, h = Math.round(w * cv.height / cv.width), c = document.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(cv, 0, 0, w, h);
    var u = c.toDataURL('image/png'); if (u.length > ACK_MAX_SIG) u = c.toDataURL('image/jpeg', 0.6);
    return u.length > ACK_MAX_SIG ? '' : u;
  }
  function postAck(rec) {
    return getSubmitCfg().then(function (cfg) {
      var c = (cfg || {}).handbookAck || (cfg || {}).onboarding || {};
      var pr = getProfile() || {};
      var data = { employee: rec.name, startDate: pr.startDate || '', phase: 'Handbook acknowledgement', submittedAt: fmtDate(rec.at), signedOffBy: '',
        completed: 'HANDBOOK ACK', completedItems: rec.text, openItems: '',
        notes: 'HANDBOOK ACK version=' + rec.version + ' (' + rec.hbDate + ') agreed=yes signedDate=' + rec.date + ' signature=' + (rec.sig ? 'drawn' : 'typed') + ' typedName=' + (rec.typed || '') + (rec.sigNote ? ' note=' + rec.sigNote : ''),
        itemStatus: JSON.stringify({ type: 'handbookAck', version: rec.version, handbookDate: rec.hbDate, agreed: true, name: rec.name, date: rec.date, typedName: rec.typed || '', signature: rec.sig || '', note: rec.sigNote || '' }) };
      if (!c.formAction) return 'none';
      var body = new URLSearchParams(); Object.keys(c.fields || {}).forEach(function (k) { if (c.fields[k] && data[k] !== undefined) body.append(c.fields[k], data[k]); });
      var q = { id: 'q' + Date.now(), skey: 'handbook', cl: 'handbook', action: c.formAction, body: body.toString(), at: Date.now() };
      rec.qid = q.id;
      if (navigator.onLine === false) { enqueue(q); return 'queued'; }
      return postForm(q.action, q.body).then(function () { return 'sent'; }, function () { enqueue(q); return 'queued'; });
    });
  }
  function renderAck(hb) {
    clearHandlers(); view = 'handbook:sign'; document.title = 'Handbook acknowledgement · HHR Toolbox'; window.scrollTo(0, 0);
    var r = ackRec(), signed = ackSigned(hb), pr = guessedReg();
    var h = '<a class="back" href="#/handbook">‹ Employee Handbook</a><section class="hero"><h1>✍️ Handbook acknowledgement</h1><p class="sub">' + esc(hb.docTitle) + '</p><p class="hb-ver">Version: <b>' + esc(hb.version) + '</b> · ' + esc(hb.date) + '</p></section>';
    h += '<section class="sum-block ack-form" id="ackForm"><p class="ack-text">' + esc(ACK_TEXT) + '</p>';
    if (signed) {
      h += '<div class="ack-card ack-ok"><span class="ack-badge">✅ Signed on ' + esc(fmtDay(r.date)) + '</span><span class="s">' + esc(r.name) + ' · ' + esc(r.version) + ' · ' + esc(r.how === 'sent' ? 'sent to the office' : r.how === 'queued' ? 'will send when back online' : 'saved on this phone') + '</span></div>' +
        (r.sig ? '<img class="ack-sig-img" alt="Your signature" src="' + esc(r.sig) + '">' : '<p class="ack-typed">Signed (typed): <b>' + esc(r.typed) + '</b></p>') + '</section>';
      APP.innerHTML = h; return;
    }
    h += '<div class="form"><label class="fld"><span>Your name</span><input id="ackName" type="text" autocomplete="name" value="' + esc(pr.name || '') + '" placeholder="Full name"></label>' +
      '<div class="ack-ro"><span>Date</span><b id="ackDate">' + esc(fmtDay(todayISO())) + '</b></div>' +
      '<div class="ack-ro"><span>Handbook version</span><b>' + esc(hb.version) + ' (' + esc(hb.date) + ')</b></div></div>' +
      '<label class="ack-agree"><input type="checkbox" id="ackAgree"> <span>I agree to the statement above.</span></label>' +
      '<div class="form"><div class="ack-ro"><span>Sign with your finger</span></div><canvas id="ackPad" class="ack-pad" width="700" height="240" aria-label="Signature pad"></canvas><button type="button" class="btn" id="ackClear">Clear signature</button>' +
      '<label class="fld"><span>Can\'t draw? Type your full name as your signature</span><input id="ackTyped" type="text" placeholder="Typed signature"></label></div>' +
      '<p class="fld-msg" id="ackMsg" hidden></p><button class="btn bolt wide big-submit" id="ackSubmit">Sign and send</button>' +
      '<p class="fld-hint">This sends your name, today\'s date, the handbook version, your agreement and your signature to the office.</p></section>';
    APP.innerHTML = h;
    var cv = $('#ackPad'), ctx = cv.getContext('2d'), drawing = false, inked = false, last = null;
    ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b1f3a';
    function pt(e) { var b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * cv.width / b.width, y: (e.clientY - b.top) * cv.height / b.height }; }
    cv.addEventListener('pointerdown', function (e) { e.preventDefault(); drawing = true; last = pt(e); try { cv.setPointerCapture(e.pointerId); } catch (x) {} ctx.beginPath(); ctx.arc(last.x, last.y, 1.5, 0, 7); ctx.fill(); inked = true; });
    cv.addEventListener('pointermove', function (e) { if (!drawing) return; e.preventDefault(); var p = pt(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; inked = true; });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { cv.addEventListener(ev, function () { drawing = false; }); });
    APP.oninput = APP.onchange = function () { var m = $('#ackMsg'); if (m) m.hidden = true; };
    $('#ackClear').onclick = function () { ctx.clearRect(0, 0, cv.width, cv.height); inked = false; };
    $('#ackSubmit').onclick = function () {
      var name = $('#ackName').value.trim(), typed = $('#ackTyped').value.trim(), msg = $('#ackMsg'), miss = [];
      if (!name) miss.push('your name'); if (!$('#ackAgree').checked) miss.push('check “I agree”'); if (!inked && !typed) miss.push('a signature (draw it, or type your name)');
      if (miss.length) { msg.textContent = 'Please add: ' + miss.join(', ') + '.'; msg.hidden = false; return; }
      var sig = inked ? sigDataUrl(cv) : '';
      var rec = { version: hb.version, hbDate: hb.date, name: name, date: todayISO(), at: Date.now(), text: ACK_TEXT, agreed: true, typed: typed || (sig ? '' : name), sig: sig,
        sigNote: inked && !sig ? 'drawn signature too large to send; typed name used' : '' };
      if (inked && !sig && !typed) rec.typed = name;
      $('#ackSubmit').disabled = true;
      postAck(rec).then(function (how) {
        rec.how = how; save(ackKey(), rec);
        var hist = load('handbookAckHistory:' + personKey(), []); hist.unshift({ version: rec.version, date: rec.date, how: how }); save('handbookAckHistory:' + personKey(), hist.slice(0, 10));
        checkAckItem(rec);
        toast(how === 'sent' ? '✅ Signed — sent to the office' : how === 'queued' ? '✅ Signed — will send when back online' : '✅ Signed — saved on this phone');
        renderAck(hb);
      });
    };
  }
  function renderSigViewer() { // for the office: paste the "Item status (JSON)" cell (or a data URL) to see the signature
    clearHandlers(); view = 'handbook:signature'; document.title = 'Signature viewer · HHR Toolbox'; window.scrollTo(0, 0);
    APP.innerHTML = '<a class="back" href="#/handbook">‹ Employee Handbook</a><section class="hero"><h1>Signature viewer</h1><p class="sub">For the office. Paste the “Item status (JSON)” cell from a HANDBOOK ACK row of the Training Checklist responses sheet.</p></section>' +
      '<section class="sum-block"><textarea id="sigIn" rows="6" placeholder="Paste here"></textarea><div id="sigOut"></div></section>';
    APP.oninput = function (e) {
      if (e.target.id !== 'sigIn') return; var v = e.target.value.trim(), o = $('#sigOut'), j = null;
      try { j = JSON.parse(v); } catch (x) { j = { signature: v }; }
      var src = (j && j.signature) || '';
      o.innerHTML = (j && j.name ? '<p><b>' + esc(j.name) + '</b> · ' + esc(fmtDay(j.date || '')) + ' · ' + esc(j.version || '') + (j.agreed ? ' · agreed' : '') + '</p>' : '') +
        (/^data:image\/(png|jpeg);base64,/.test(src) ? '<img class="ack-sig-img" alt="Signature" src="' + esc(src) + '">' : (j && j.typedName ? '<p>Typed signature: <b>' + esc(j.typedName) + '</b></p>' : '<p class="fld-hint">No signature image found.</p>'));
    };
  }
  function postRegistration(pr) { postProfileToTraining(pr, 'REGISTRATION'); }
  function postProfileUpdate(pr) { postProfileToTraining(pr, 'PROFILE UPDATE'); }
  function renderProfile() {
    clearHandlers(); view = 'profile'; document.title = 'Profile · HHR Toolbox';
    var pr = guessedReg();
    APP.innerHTML = '<a class="back" href="#/">‹ HHR Toolbox</a>' +
      profileFormHtml(pr, 'Profile', 'This is saved on this phone — there is no password. It fills in the Truck Checklist and the ' + TRAINING_NAME + '. This is not official paperwork. Complete W-4, I-9, state forms, and direct deposit in ADP\'s online onboarding portal (ADP emails you an invite). Ask Benson if you have not received it. All fields are required. We never ask for your Social Security number, home address, or banking information.', true) +
      '<div class="actions"><button class="btn bolt wide big-submit" id="regSave">Save profile</button></div>' +
      '<p class="fld-hint ack-prof" style="margin:12px 14px">📘 Employee Handbook: ' + (ackRec() ? '✅ signed ' + esc(ackRec().version) + ' on ' + esc(fmtDay(ackRec().date)) + ' · <a href="#/handbook/sign">View</a>' : '✍️ not signed yet · <a href="#/handbook/sign">Read &amp; sign</a>') + '</p>' +
      '<p class="fld-hint" style="margin:12px 14px">Training more than one person on this phone? Open the ' + TRAINING_NAME + ' — the switcher is tucked under Trainee info.</p>';
    bindBirthdayDays();
    refreshProfileBtn();
    APP.onclick = function (e) {
      if (!e.target.closest || !e.target.closest('#regSave')) return;
      var next = validateProfileForm(true, true); if (!next) return;
      var first = !load('profilePosted', false);
      applyProfile(next);
      refreshProfileBtn();
      if (first) { postRegistration(next); save('profilePosted', true); location.hash = load('tourSeen') ? '#/' : '#/howto'; }
      else { postProfileUpdate(next); location.hash = '#/'; }
    };
  }
  var TOUR = [
    { ico: '🏠', t: 'Home & sections', b: 'The home screen has two groups. <b>Field Tools</b> holds the Truck Checklist and the IICRC Water Damage Guide. <b>Training & Resources</b> holds the Mitigation Training Checklist, the Mitigation Training Manual, and the Employee Handbook. Use the Profile button at the top to set or edit your info — Profile is not official paperwork; complete W-4, I-9, state forms, and direct deposit in ADP\'s online onboarding portal (ADP emails you an invite; ask Benson if you have not received it). Everything saves on this phone and works without signal.' },
    { ico: '🚚', t: 'Truck Checklist', b: 'Your name comes from your Profile (tap Edit in Profile to change it). Choose the truck at the top — Blue Van 1, Blue Van 2, GMC Box Truck, or Extraction Truck (Pepe). For each item, tap the green <b>✓</b> if the minimum is on the truck, or the red <b>✗</b> if it is not (you can add a note). Each section has a <b>Mark all ✓</b> button; if some items are already ✗, you can keep those or change them all. Then tap <b>Submit</b> to send the check to the office. You can also text it.' },
    { ico: '🎓', t: 'Mitigation Training Checklist', b: 'This is the 7 / 30 / 90-day training list for mitigation techs. Your name comes from your Profile; confirm your start date at the top (Phase updates automatically unless a trainer sets it). Official new-hire paperwork (W-4, I-9, state forms, direct deposit) is completed in ADP\'s online onboarding portal, not in this app. Check off items as you learn them, have your trainer sign off, and tap <b>Submit progress</b> after each session so the office has your latest.' },
    { ico: '📗', t: 'Mitigation Training Manual', b: 'Open a section, then a topic. Read it, then tap the big <b>Mark as read</b> button (it turns into “Read ✓” with the date; tap again to undo). Your reading progress shows on the manual home and on the Mitigation Training Checklist. Search finds topics by title or text.' },
    { ico: '📘', t: 'IICRC guide & handbook', b: 'The <b>IICRC Water Damage Guide</b> has categories, material cards, and an Ask a Question search for the field. The <b>Employee Handbook</b> has pay, PTO, vehicles, and company policy. Hydro Heroes rules are labeled as company rules, not IICRC requirements.' },
    { ico: '⚡', t: 'Add to your home screen', b: 'Add HHR Toolbox to your home screen so it opens like an app and keeps working offline. <b>iPhone:</b> Safari → Share → Add to Home Screen. <b>Android:</b> Chrome menu → Install app / Add to Home screen. Already added? You are set. You can open this tour any time from “How to use this app” on the home screen.' }
  ];
  function renderTour() {
    clearHandlers(); view = 'howto'; document.title = 'How to use this app · HHR Toolbox';
    var h = '<a class="back" href="#/">‹ HHR Toolbox</a><section class="hero"><h1>How to use HHR Toolbox</h1><p class="sub">Swipe the cards, or use Next. Tap Skip or Done when you are ready.</p></section>';
    h += '<div class="tour" id="tour"><div class="tour-track" id="tourTrack">';
    TOUR.forEach(function (c, i) { h += '<article class="tour-card" data-t="' + i + '"><div class="tico">' + c.ico + '</div><h2>' + esc(c.t) + '</h2><p>' + c.b + '</p><p class="tour-n">' + (i + 1) + ' / ' + TOUR.length + '</p></article>'; });
    h += '</div></div><div class="tour-dots" id="tourDots">' + TOUR.map(function (_, i) { return '<button class="tour-dot' + (i === 0 ? ' on' : '') + '" data-t="' + i + '" aria-label="Card ' + (i + 1) + '"></button>'; }).join('') + '</div>';
    h += '<div class="tour-nav"><button class="btn" id="tourPrev" hidden>‹ Back</button><button class="btn bolt" id="tourNext">Next ›</button></div>';
    h += '<button class="btn wide" id="tourSkip">Skip</button>';
    APP.innerHTML = h;
    var track = $('#tourTrack'), i = 0;
    function go(n) {
      i = Math.max(0, Math.min(TOUR.length - 1, n));
      var card = track.querySelector('[data-t="' + i + '"]'); if (card) card.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
      $all('.tour-dot', APP).forEach(function (d, j) { d.classList.toggle('on', j === i); });
      $('#tourPrev').hidden = i === 0;
      $('#tourNext').textContent = i === TOUR.length - 1 ? 'Done' : 'Next ›';
      $('#tourSkip').hidden = i === TOUR.length - 1;
    }
    if (track) track.addEventListener('scroll', function () {
      var w = track.clientWidth || 1, mid = track.scrollLeft + w / 2, at = Math.round(track.scrollLeft / w);
      var cards = $all('.tour-card', track); cards.forEach(function (c) { var r = c.getBoundingClientRect(), tr = track.getBoundingClientRect(); if (r.left - tr.left < w / 2 && r.right - tr.left > w / 2) at = +c.dataset.t; });
      if (at !== i) { i = at; $all('.tour-dot', APP).forEach(function (d, j) { d.classList.toggle('on', j === i); }); $('#tourPrev').hidden = i === 0; $('#tourNext').textContent = i === TOUR.length - 1 ? 'Done' : 'Next ›'; $('#tourSkip').hidden = i === TOUR.length - 1; }
    }, { passive: true });
    function done() { save('tourSeen', true); location.hash = '#/'; }
    APP.onclick = function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.id === 'tourNext') { if (i >= TOUR.length - 1) done(); else go(i + 1); }
      else if (t.id === 'tourPrev') go(i - 1);
      else if (t.id === 'tourSkip') done();
      else if (t.classList.contains('tour-dot')) go(+t.dataset.t);
    };
  }


  // ---------- router ----------
  function route() { loadNumbering().then(routeGo).catch(showError); }
  function routeGo() {
    var parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    refreshProfileBtn();
    if (parts[0] === 'register' || parts[0] === 'about' || parts[0] === 'me' || parts[0] === 'profile') { renderProfile(); return; }
    if (parts[0] === 'howto') { renderTour(); return; }
    if (parts[0] === 'handbook') {
      if (parts[1] === 'sign') { getData('handbook').then(renderAck).catch(showError); return; }
      if (parts[1] === 'signature') { renderSigViewer(); return; }
      if (view === 'handbook' && parts[1]) { jumpTo(parts[1]); return; }
      window.scrollTo(0, 0);
      getData('handbook').then(function (hb) { renderHandbook(hb); if (parts[1]) jumpTo(parts[1]); }).catch(showError);
      return;
    }
    if (parts[0] === 'manual') {
      window.scrollTo(0, 0);
      getManual().then(function (m) { renderManual(m, parts[1], parts[2]); }).catch(showError);
      return;
    }
    if (parts[0] === 'scope') {
      window.scrollTo(0, 0);
      getData('scope').then(function (cat) {
        clearHandlers(); view = 'scope';
        if (!window.HHRScope) throw new Error('Scope Builder is still loading. Try again.');
        window.HHRScope.render(APP, cat, { back: backToGroup('scope'), toast: toast });
      }).catch(showError);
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
      getData(parts[1]).then(function (cl) {
        if (parts[2] === 'summary') renderSummary(cl);
        else { renderChecklist(cl); if (parts[2]) jumpChecklistItem(parts[2]); }
      }).catch(showError);
    } else if (parts[0] === 'g' && parts[1]) { renderGroup(parts[1]).catch(showError);
    } else { renderHome().catch(showError); }
  }
  function showError(e) { view = 'error'; APP.innerHTML = '<div class="hero"><h1>Something went wrong</h1><p class="sub">' + esc(e.message) + '</p><p><a href="#/">Back to the hub</a></p></div>'; console.warn(e); }

  // ---------- home hub ----------
  function groupData(g) { return Promise.all(g.items.map(function (c) { return c.soon ? null : c.type === 'manual' ? getManual() : getData(c.id).catch(function () { return null; }); })); }
  // Landing page: one big tile per group, with checklist progress on each tile.
  function renderHome() {
    clearHandlers(); view = 'home';
    return getIndex().then(function (idx) {
      return Promise.all(idx.groups.map(groupData)).then(function (all) {
        var html = '<section class="hero"><h1>HHR Toolbox</h1><p class="sub">Everything saves on this phone and works offline.</p></section>';
        if (!profileComplete()) html += '<a class="profile-banner" href="#/profile">Finish your profile</a>';
        html += '<a class="howto-link" href="#/howto">❓ How to use this app</a><div class="tiles">';
        idx.groups.forEach(function (g, gi) {
          var prog = '';
          g.items.forEach(function (c, i) { var d = all[gi][i]; if (c.type === 'checklist' && d) { var st = stats(d, getState(c.id)); prog += '<span class="tp" data-prog="' + esc(c.id) + '">' + numSpan(c.id, c.id) + esc(c.short || c.title) + ' <b>' + st.done + ' / ' + st.total + '</b></span>'; } });
          html += '<a class="tile" data-group="' + esc(g.id) + '" href="#/g/' + esc(g.id) + '"><span class="tico" aria-hidden="true">' + esc(g.icon) + '</span><span class="tt">' + esc(g.title) + '</span><span class="ts">' + esc(g.subtitle || '') + '</span>' + (prog ? '<span class="tprog">' + prog + '</span>' : '') + '<span class="go" aria-hidden="true">›</span></a>';
        });
        html += '</div>' + a2hsCard() + '<p class="foot">Hydro Heroes Restoration · Centralia, WA</p>';
        APP.innerHTML = html; bindA2hs(); refreshProfileBtn(); document.title = 'HHR Toolbox · Hydro Heroes Restoration';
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
          if (c.soon) { var sid = c.id || 'shop'; html += '<div class="cl-card soon"><span class="ico" aria-hidden="true">' + esc(c.icon || '🕒') + '</span><div><div class="t">' + numSpan(sid, sid) + esc(c.title) + '</div><div class="s">Coming soon</div></div></div>'; return; }
          var d = datas[i], meta = '', bar = '';
          if (c.type === 'checklist' && d) { var st = stats(d, getState(c.id)); meta = st.done + ' / ' + st.total + ' done'; bar = '<div class="mini"><i style="width:' + st.pct + '%"></i></div>'; }
          if (c.type === 'handbook' && d) { meta = 'Version ' + esc(d.date) + ' · ' + (ackSigned(d) ? '✅ Signed ' + esc(fmtDay(ackRec().date)) : '✍️ Not signed yet'); }
          if (c.type === 'manual') { meta = d && d.sections && d.sections.length ? d.sections.length + ' sections' : 'Coming soon'; }
          if (c.type === 'scope' && d) { meta = d.sections.length + ' sections'; }
          if (c.type === 'guide' && d) { meta = d.categories.length + ' categories · ' + d.qa.length + ' Q&amp;A'; }
          html += '<a class="cl-card" data-card="' + esc(c.id) + '" href="' + cardHref(c) + '"><span class="ico" aria-hidden="true">' + esc(c.icon) + '</span><div><div class="t">' + numSpan(c.id, c.id) + esc(c.title) + '</div><div class="s">' + esc(c.subtitle) + (meta ? ' · ' + meta : '') + '</div>' + bar + '</div><span class="go" aria-hidden="true">›</span></a>';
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

  // ---------- checklist (truck, training, future ones) ----------
  function renderChecklist(cl) {
    clearHandlers(); view = 'checklist:' + cl.id;
    var s = getState(cl.id); prefill(cl, s); if (cl.submit) getSubmitCfg();
    if (cl.id === 'onboarding' && ackRec() && !s.checked[ACK_ITEM]) { checkAckItem(ackRec()); s = getState(cl.id); }
    document.title = cl.title + ' · HHR Toolbox';
    var h = backToGroup(cl.id);
    h += '<section class="hero"><h1>' + numSpan(cl.id, cl.id) + esc(cl.title) + '</h1><p class="sub">' + esc(cl.subtitle || '') + '</p>' +
      '<div class="big" aria-live="polite"><span class="n" id="doneN">0</span><span class="of">/ <span id="totalN">0</span></span><span class="pct" id="pctN">0%</span></div>' +
      '<div class="caption" id="caption"></div><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" id="bar"><i id="barFill"></i></div>' +
      '<div class="flags" id="flags"></div>' + (has(cl, 'yesno') ? '<p class="yn-hint">Do we have it? Tap <b class="y">✓</b> if the minimum is on the truck, <b class="n">✗</b> if not (add a note).</p>' : '') +
      '<div class="ready" id="ready"><span class="bolt" aria-hidden="true">⚡</span><strong>' + esc(cl.readyMessage || 'All done!') + '</strong><p>' + (has(cl, 'yesno') ? 'Every item has ✓. Nice work!' : 'Every item is checked. Nice work!') + '</p><a class="btn primary wide" href="#/c/' + esc(cl.id) + '/summary" style="display:block;text-decoration:none">View summary &amp; share</a></div>' +
      ((cl.manualLinks || cl.id === 'onboarding') ? '<p class="man-read-line"><a href="#/manual">' + esc(manReadSummary().uiShort) + '</a></p>' : '') +
      '</section>';
    h += infoCardHtml(cl, s);
    h += '<div class="tools"><div class="search"><input id="q" type="search" placeholder="Search items…" autocomplete="off" aria-label="Search items"><button id="qx" aria-label="Clear search" hidden>×</button></div>' +
      '<button class="btn" id="expandAll">Expand all</button><button class="btn" id="collapseAll">Collapse all</button></div>';
    cl.categories.forEach(function (c) {
      h += '<section class="section" data-cat="' + esc(c.id) + '"><div class="sec-top"><button class="sec-head" aria-expanded="false"><span class="chev" aria-hidden="true">▶</span>' + numSpan(cl.id, c.id) + '<span class="title">' + esc(c.name) + '</span><span class="count"></span><span class="done" aria-label="Section complete">✓</span></button>' + (has(cl, 'yesno') ? '<button type="button" class="mark-all" data-cat="' + esc(c.id) + '">Mark all ✓</button>' : '') + '</div><div class="sec-bar"><i></i></div><ul class="items">';
      if (c.note) h += '<li class="sec-note">' + esc(c.note) + '</li>';
      c.items.forEach(function (it) {
        var extra = '';
        if (has(cl, 'qty')) extra += '<label class="qty">Qty on truck <input data-f="qty" type="number" inputmode="numeric" min="0" step="1" aria-label="Qty on truck for ' + esc(it.name) + '"></label>';
        if (has(cl, 'low')) extra += '<button class="low" aria-pressed="false">Low / Missing</button>';
        if (has(cl, 'date')) extra += '<label class="qty">Date <input data-f="date" type="date" aria-label="Date for ' + esc(it.name) + '"></label>';
        if (has(cl, 'signoff')) extra += '<label class="qty">Signed off by <select data-f="signoff" class="signoff" aria-label="Signed off by for ' + esc(it.name) + '">' + signOpts(signers(cl), signedBy(cl, s, it.id)) + '</select></label>';
        if (it.howto) extra += '<button class="howto-btn" aria-expanded="false">📘 How to</button>';
        if (has(cl, 'initials')) extra += '<label class="qty">Sup initials <input data-f="initials" class="ini" maxlength="4" autocapitalize="characters" aria-label="Supervisor initials for ' + esc(it.name) + '"></label>';
        var xref = '';
        if (cl.id === 'onboarding') { var pn = peerNum(numOf('onboarding', it.id)); if (pn) xref = '<div class="xref">Manual ' + esc(pn) + '</div>'; }
        var lab = '<div class="label">' + numSpan(cl.id, it.id) + '<div class="name">' + esc(it.name) + '</div>' + xref + (it.qty ? '<div class="req">Min: <b>' + esc(it.qty) + '</b></div>' : '') + (it.phase ? '<div class="req phase">⏱ ' + esc(it.phase) + '</div>' : '') + '</div>';
        if (has(cl, 'yesno')) {
          h += '<li class="item yn-item" data-id="' + esc(it.id) + '"><div class="row">' + lab + '<div class="yn" role="group" aria-label="Do we have ' + esc(it.name) + '?">' +
            '<button class="yn-yes" aria-pressed="false" aria-label="Yes, we have ' + esc(it.name) + ' (minimum met)">✓</button>' +
            '<button class="yn-no" aria-pressed="false" aria-label="No, we don\'t have ' + esc(it.name) + '">✗</button></div></div>' +
            '<div class="yn-note" hidden><input data-f="note" type="text" maxlength="120" placeholder="Note (optional), e.g. only 10 air movers" aria-label="Note for ' + esc(it.name) + '"></div></li>';
          return;
        }
        h += '<li class="item" data-id="' + esc(it.id) + '"><div class="row"><button class="check" role="checkbox" aria-checked="false" aria-label="' + esc(it.name) + '">✓</button>' + lab + '</div>' +
          (extra ? '<div class="extra">' + extra + '</div>' : '') + (it.howto ? howtoHtml(it.howto) : '') + '</li>';
      });
      h += '</ul></section>';
    });
    if (cl.submit) h += submitCardHtml(cl, s) + '<div class="sticky-cta"><button class="btn primary wide" id="toSubmit">' + esc(cl.submitLabel || 'Submit') + ' ›</button></div>';
    else h += '<div class="sticky-cta"><a class="btn primary wide" href="#/c/' + esc(cl.id) + '/summary" style="display:block;text-align:center;text-decoration:none">Finish &amp; summary ›</a></div>';
    h += '<div class="actions"><button class="btn danger wide" id="resetBtn">Start new check</button></div><p class="foot">Started ' + esc(fmtDate(s.startedAt)) + ' · saved on this phone' + (cl.version ? '<br>Source: ' + esc(cl.version) : '') + '</p>';
    APP.innerHTML = h;
    $all('.item', APP).forEach(function (li) {
      var id = li.dataset.id; setItem(li, !!s.checked[id], !!flagMap(cl, s)[id]);
      $all('input[data-f], select[data-f]', li).forEach(function (inp) { var v = s[inp.dataset.f][id]; if (v !== undefined && v !== '') inp.value = v; });
    });
    $all('.section', APP).forEach(function (sec) { setOpen(sec, !!s.open[sec.dataset.cat]); });
    refresh(cl, s, true);
    if (cl.manualLinks) addManualLinks(cl);

    APP.onclick = function (e) {
      var t = e.target.closest('button'); if (!t) return;
      var li = t.closest('.item'), sec = t.closest('.section');
      if (t.classList.contains('check')) {
        var id = li.dataset.id; s.checked[id] = !s.checked[id]; if (!s.checked[id]) delete s.checked[id];
        if (s.checked[id] && has(cl, 'date') && !s.date[id]) { s.date[id] = todayISO(); $('input[data-f="date"]', li).value = s.date[id]; }
        setItem(li, !!s.checked[id], !!s.low[id]); putState(cl.id, s); refresh(cl, s);
        if (navigator.vibrate && s.checked[id]) navigator.vibrate(10);
      } else if (t.classList.contains('yn-yes') || t.classList.contains('yn-no')) {
        var iy = li.dataset.id, yes = t.classList.contains('yn-yes'), was = yes ? !!s.checked[iy] : !!s.no[iy];
        delete s.checked[iy]; delete s.no[iy];
        if (!was) { if (yes) s.checked[iy] = true; else s.no[iy] = true; } // tap the selected one again to clear it
        setItem(li, !!s.checked[iy], !!s.no[iy]); putState(cl.id, s); refresh(cl, s);
        if (!was && !yes) { var ni = $('.yn-note input', li); if (ni && !ni.value) ni.focus({ preventScroll: true }); }
        if (navigator.vibrate && !was) navigator.vibrate(10);
      } else if (t.classList.contains('howto-btn')) {
        var hp = $('.howto', li), op = hp.hidden; hp.hidden = !op; t.setAttribute('aria-expanded', op ? 'true' : 'false'); t.classList.toggle('on', op);
      } else if (t.classList.contains('low')) {
        var id2 = li.dataset.id; s.low[id2] = !s.low[id2]; if (!s.low[id2]) delete s.low[id2];
        setItem(li, !!s.checked[id2], !!s.low[id2]); putState(cl.id, s); refresh(cl, s);
      } else if (t.classList.contains('sec-head')) {
        var open = !sec.classList.contains('open'); setOpen(sec, open); s.open[sec.dataset.cat] = open; putState(cl.id, s);
      } else if (t.classList.contains('mark-all')) {
        markAllSection(cl, s, t.getAttribute('data-cat'));
      } else if (t.id === 'phaseReset') {
        s.phaseManual = false; delete s.fields.phase;
        var se = APP.querySelector('select[data-sf="phase"]'); if (se) se.value = autoPhase(s.fields.hireDate) || '';
        var hn = APP.querySelector('[data-hint="phase"]'); if (hn) hn.innerHTML = phaseHint(s);
        putState(cl.id, s);
      } else if (t.id === 'expandAll' || t.id === 'collapseAll') {
        var o = t.id === 'expandAll'; $all('.section', APP).forEach(function (x) { setOpen(x, o); s.open[x.dataset.cat] = o; }); putState(cl.id, s);
      } else if (t.id === 'resetBtn' || t.id === 'newCheckBtn') {
        if (t.id === 'newCheckBtn' || confirm('Start a new check? This clears everything entered on this checklist.')) {
          var ns = newState(); ns.fields = s.fields; summaryFields(cl).forEach(function (f) { if (f.default === 'today') delete ns.fields[f.id]; });
          if (cl.submitNotes) delete ns.fields[cl.submitNotes.id];
          putState(cl.id, ns); toast('New check started'); renderChecklist(cl); window.scrollTo(0, 0);
        }
      } else if (t.id === 'submitBtn') {
        doSubmit(cl, s, function () { $('#submitted').innerHTML = submittedHtml(cl, s); $('#histWrap').innerHTML = historyHtml(cl); $('#submitted').scrollIntoView({ block: 'center' }); });
      } else if (t.id === 'textBtn') { shareText(cl, buildReport(cl, s).text);
      } else if (t.id === 'toSubmit') { $('#submitCard').scrollIntoView({ block: 'start', behavior: 'smooth' });
      } else if (t.id === 'qx') { $('#q').value = ''; filter(''); }
    };
    APP.oninput = function (e) {
      if (e.target.id === 'q') { filter(e.target.value); return; }
      if (e.target.dataset && e.target.dataset.sf) { onField(cl, s, e.target); return; }
      var li = e.target.closest('.item'), f = e.target.dataset.f; if (!li || !f) return;
      var v = f === 'initials' ? e.target.value.toUpperCase() : e.target.value;
      if (v === '') delete s[f][li.dataset.id]; else s[f][li.dataset.id] = v;
      putState(cl.id, s);
    };
    APP.onchange = function (e) {
      if (e.target.id === 'personSel') { // switch whose training progress is shown (secondary; default is one person per phone)
        var p = people(cl.id), v = e.target.value, added = v === '__add';
        if (added) { v = 'p' + Date.now(); p.list.push({ key: v, name: '' }); }
        p.cur = v; save('people:' + cl.id, p); renderChecklist(cl);
        toast(added ? 'New person added. Enter their name.' : 'Showing ' + ((p.list.filter(function (x) { return x.key === v; })[0] || {}).name || 'this person')); return;
      }
      if (e.target.tagName === 'SELECT') APP.oninput(e);
    };
    function filter(q) {
      q = q.trim().toLowerCase(); $('#qx').hidden = !q;
      $all('.section', APP).forEach(function (sec) {
        var any = false;
        $all('.item', sec).forEach(function (li) {
          var hay = (li.textContent || '') + ' ' + (($('.title', sec) && $('.title', sec).textContent) || '');
          var m = !q || hay.toLowerCase().indexOf(q) >= 0; li.classList.toggle('hide', !m); if (m) any = true;
        });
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
    var ck = $('.check', li); if (ck) ck.setAttribute('aria-checked', on ? 'true' : 'false');
    var y = $('.yn-yes', li), n = $('.yn-no', li), nt = $('.yn-note', li);
    if (y) y.setAttribute('aria-pressed', on ? 'true' : 'false'); if (n) n.setAttribute('aria-pressed', flag ? 'true' : 'false'); if (nt) nt.hidden = !flag;
    var low = $('.low', li); if (low) low.setAttribute('aria-pressed', flag ? 'true' : 'false');
  }
  function sectionSnap(c, s) { return c.items.map(function (it) { return { id: it.id, checked: !!s.checked[it.id], no: !!s.no[it.id], note: s.note[it.id] || '' }; }); }
  function restoreSnap(c, s, snap) {
    snap.forEach(function (x) {
      if (x.checked) s.checked[x.id] = true; else delete s.checked[x.id];
      if (x.no) s.no[x.id] = true; else delete s.no[x.id];
      if (x.note) s.note[x.id] = x.note; else delete s.note[x.id];
    });
  }
  function applyMarkAll(c, s, includeNo) {
    c.items.forEach(function (it) {
      if (s.no[it.id] && !includeNo) return;
      delete s.no[it.id]; delete s.note[it.id]; s.checked[it.id] = true;
    });
  }
  function paintSection(cl, s, cat) {
    var sec = $('.section[data-cat="' + cat + '"]', APP); if (!sec) return;
    $all('.item', sec).forEach(function (li) { setItem(li, !!s.checked[li.dataset.id], !!s.no[li.dataset.id]); });
    refresh(cl, s);
  }
  function confirmMarkAll(n, cb) {
    var wrap = document.createElement('div');
    wrap.className = 'confirm-mask';
    wrap.innerHTML = '<div class="confirm-box" role="dialog" aria-modal="true"><p>' + n + ' item' + (n === 1 ? ' is' : 's are') + ' ✗ — change them too?</p><div class="actions"><button type="button" class="btn" data-a="keep">Keep ✗</button><button type="button" class="btn bolt" data-a="change">Change all</button></div></div>';
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (e) {
      var a = e.target.closest('[data-a]'); if (!a && e.target !== wrap) return;
      var which = a && a.getAttribute('data-a'); wrap.remove();
      if (which === 'keep') cb(false); else if (which === 'change') cb(true);
    });
  }
  function markAllSection(cl, s, cat) {
    var c = cl.categories.filter(function (x) { return x.id === cat; })[0]; if (!c) return;
    var nNo = c.items.filter(function (it) { return s.no[it.id]; }).length;
    function go(includeNo) {
      var snap = sectionSnap(c, s);
      applyMarkAll(c, s, includeNo);
      putState(cl.id, s); paintSection(cl, s, cat);
      toast('Marked ' + c.name + ' ✓', function () {
        restoreSnap(c, s, snap); putState(cl.id, s); paintSection(cl, s, cat); toast('Undone');
      });
    }
    if (!nNo) go(true); else confirmMarkAll(nNo, go);
  }
  function setOpen(sec, open) { sec.classList.toggle('open', open); $('.sec-head', sec).setAttribute('aria-expanded', open ? 'true' : 'false'); }
  function refresh(cl, s, initial) {
    var st = stats(cl, s);
    $('#doneN').textContent = st.done; $('#totalN').textContent = st.total; $('#pctN').textContent = st.pct + '%';
    $('#caption').textContent = st.done + ' / ' + st.total + ' items · ' + st.pct + '%';
    $('#barFill').style.width = st.pct + '%'; $('#bar').setAttribute('aria-valuenow', st.pct);
    $('#caption').textContent = st.done + ' / ' + st.total + ' items' + (has(cl, 'yesno') ? ' have ✓' : '') + ' · ' + st.pct + '%';
    $('#flags').textContent = st.flagged ? '⚠ ' + st.flagged + ' item' + (st.flagged > 1 ? 's' : '') + (has(cl, 'yesno') ? ' marked ✗ (don\'t have it)' : ' marked Low / Missing') : '';
    var wasReady = $('#ready').classList.contains('show');
    $('#ready').classList.toggle('show', st.done === st.total && st.total > 0);
    if (!initial && !wasReady && st.done === st.total) toast('⚡ ' + (cl.readyMessage || 'All done!'));
    cl.categories.forEach(function (c) {
      var sec = $('.section[data-cat="' + c.id + '"]', APP); if (!sec) return;
      var d = c.items.filter(function (it) { return s.checked[it.id]; }).length;
      $('.count', sec).textContent = has(cl, 'yesno') ? (d + '/' + c.items.length + ' ✓') : (d + ' / ' + c.items.length);
      $('.sec-bar i', sec).style.width = (c.items.length ? d * 100 / c.items.length : 0) + '%';
      sec.classList.toggle('complete', d === c.items.length);
    });
  }

  // ---------- summary ----------
  function summaryFields(cl) { return cl.summaryFields || [{ id: 'name', label: 'Name' }]; }
  function buildReport(cl, s) {
    var st = stats(cl, s), lines = [];
    lines.push('Hydro Heroes Restoration: ' + cl.title + (cl.subtitle && cl.id !== 'truck' ? ' (' + cl.subtitle + ')' : ''));
    summaryFields(cl).forEach(function (f) { lines.push(f.label + ': ' + (fieldVal(cl, s, f) || '(not entered)')); });
    lines.push((cl.submit ? 'Time: ' : 'Date: ') + fmtDate(Date.now()));
    if (cl.submitNotes && s.fields[cl.submitNotes.id]) lines.push(cl.submitNotes.label.replace(/ \(optional\)/, '') + ': ' + s.fields[cl.submitNotes.id]);
    lines.push((has(cl, 'yesno') ? 'Have it (✓): ' : 'Checked: ') + st.done + ' / ' + st.total + ' (' + st.pct + '%)');
    if (cl.manualLinks || cl.id === 'onboarding') lines.push(manReadSummary().line);
    var flagged = [], unchecked = [];
    if (has(cl, 'yesno')) {
      allItems(cl).forEach(function (x) { var it = x.item, f = { it: it, cat: x.cat, note: s.note[it.id] || '' };
        if (s.no[it.id]) flagged.push(f); else if (!s.checked[it.id]) unchecked.push(f); });
      var mn = function (f) { return f.it.qty ? ' (min ' + f.it.qty + ')' : ''; };
      lines.push(''); lines.push("DON'T HAVE IT ✗ (" + flagged.length + '):');
      if (flagged.length) flagged.forEach(function (f) { lines.push('- ✗ ' + itemLabel(cl.id, f.it.id, f.it.name) + mn(f) + (f.note ? ': ' + f.note : '')); }); else lines.push('- None');
      if (unchecked.length) { lines.push(''); lines.push('NOT ANSWERED (' + unchecked.length + '):'); unchecked.forEach(function (f) { lines.push('- ' + itemLabel(cl.id, f.it.id, f.it.name) + mn(f)); }); }
    } else if (has(cl, 'low')) {
      allItems(cl).forEach(function (x) { var it = x.item, f = { it: it, cat: x.cat };
        if (s.low[it.id]) flagged.push(f); else if (!s.checked[it.id]) unchecked.push(f); });
      // Checked = minimum met. No counts are typed; old saved qty values are ignored.
      var line = function (f) { return '- ' + itemLabel(cl.id, f.it.id, f.it.name) + (f.it.qty ? ' (min ' + f.it.qty + ')' : ''); };
      var lowLine = function (f) { return '- ' + itemLabel(cl.id, f.it.id, f.it.name) + ': LOW' + (f.it.qty ? ' (min ' + f.it.qty + ')' : ''); };
      lines.push(''); lines.push('LOW / MISSING (' + flagged.length + '):');
      if (flagged.length) flagged.forEach(function (f) { lines.push(lowLine(f)); }); else lines.push('- None');
      if (unchecked.length) { lines.push(''); lines.push('NOT CHECKED (' + unchecked.length + '):'); unchecked.forEach(function (f) { lines.push(line(f)); }); }
    } else {
      cl.categories.forEach(function (c) {
        var d = c.items.filter(function (it) { return s.checked[it.id]; });
        lines.push(''); lines.push(numText(cl.id, c.id).toUpperCase() + c.name.toUpperCase() + ' (' + d.length + ' / ' + c.items.length + ')');
        c.items.forEach(function (it) {
          var meta = itemMeta(cl, s, it.id);
          lines.push((s.checked[it.id] ? '[x] ' : '[ ] ') + itemLabel(cl.id, it.id, it.name) + (meta.length ? ' (' + meta.join(', ') + ')' : ''));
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
    prefill(cl, s);
    document.title = 'Summary · ' + cl.title;
    var h = '<a class="back" href="#/c/' + esc(cl.id) + '">‹ Back to checklist</a>';
    h += '<section class="hero"><h1>' + numSpan(cl.id, cl.id) + esc(cl.title) + ' summary</h1><p class="sub" id="when"></p><div class="form">';
    summaryFields(cl).forEach(function (f) { h += fieldHtml(cl, s, f); });
    h += '</div></section><div id="sumBody"></div>';
    h += '<div class="actions"><button class="btn bolt wide" id="shareBtn">📤 Share with the office</button><button class="btn wide" id="copyBtn">Copy text</button></div>';
    h += '<details class="sum-block"><summary><b>Message preview</b></summary><pre class="share" id="preview"></pre></details>';
    APP.innerHTML = h;
    function draw() {
      var r = buildReport(cl, s);
      $('#when').textContent = fmtDate(Date.now()) + ' · started ' + fmtDate(s.startedAt);
      var b = '<div class="sum-block"><div class="stat"><div><b>' + r.st.done + ' / ' + r.st.total + '</b><span>' + (has(cl, 'yesno') ? 'Have it ✓' : 'Checked') + '</span></div><div><b>' + r.st.pct + '%</b><span>Complete</span></div>' +
        (has(cl, 'yesno') ? '<div><b style="color:var(--bad)">' + r.flagged.length + '</b><span>Don\'t have ✗</span></div>' : has(cl, 'low') ? '<div><b style="color:var(--warn)">' + r.flagged.length + '</b><span>Low / Missing</span></div>' : '<div><b>' + (r.st.total - r.st.done) + '</b><span>Remaining</span></div>') + '</div></div>';
      if (has(cl, 'yesno')) {
        var lin = function (f) { return '<li>' + numSpan(cl.id, f.it.id) + '<b>' + esc(f.it.name) + '</b> <span style="color:var(--muted)">· ' + esc(f.cat.name) + '</span>' + (f.it.qty ? '<br><span style="font-size:13px;color:var(--muted)">Min ' + esc(f.it.qty) + '</span>' : '') + (f.note ? '<br><span class="sum-note">📝 ' + esc(f.note) + '</span>' : '') + '</li>'; };
        b += '<div class="sum-block"><h3 class="sum-no">✗ Don\'t have it</h3>' + (r.flagged.length ? '<ul>' + r.flagged.map(lin).join('') + '</ul>' : '<p class="none">Nothing marked ✗.</p>') + '</div>';
        if (r.unchecked.length) b += '<details class="sum-block"' + (r.unchecked.length <= 10 ? ' open' : '') + '><summary><b>Not answered yet (' + r.unchecked.length + ')</b></summary><ul>' + r.unchecked.map(lin).join('') + '</ul></details>';
      } else if (has(cl, 'low')) {
        var li = function (f) { return '<li><b>' + esc(f.it.name) + '</b> <span style="color:var(--muted)">· ' + esc(f.cat.name) + '</span>' + (f.it.qty ? '<br><span style="font-size:13px;color:var(--muted)">Min ' + esc(f.it.qty) + '</span>' : '') + '</li>'; };
        b += '<div class="sum-block"><h3>⚠ Low / Missing</h3>' + (r.flagged.length ? '<ul>' + r.flagged.map(li).join('') + '</ul>' : '<p class="none">Nothing flagged.</p>') + '</div>';
        if (r.unchecked.length) b += '<details class="sum-block"><summary><b>Not checked yet (' + r.unchecked.length + ')</b></summary><ul>' + r.unchecked.map(li).join('') + '</ul></details>';
      } else {
        cl.categories.forEach(function (c) {
          var d = c.items.filter(function (it) { return s.checked[it.id]; }).length;
          b += '<details class="sum-block"' + (d && d < c.items.length ? ' open' : '') + '><summary><b>' + numSpan(cl.id, c.id) + esc(c.name) + ' · ' + d + ' / ' + c.items.length + '</b></summary><ul class="sum-list">' +
            c.items.map(function (it) { var on = !!s.checked[it.id]; var meta = itemMeta(cl, s, it.id).join(' · ');
              return '<li class="' + (on ? 'ok' : 'todo') + '">' + (on ? '✅ ' : '⬜ ') + numSpan(cl.id, it.id) + esc(it.name) + (meta ? ' <span style="color:var(--muted);font-size:13px">(' + esc(meta) + ')</span>' : '') + '</li>'; }).join('') + '</ul></details>';
        });
      }
      $('#sumBody').innerHTML = b; $('#preview').textContent = r.text; return r;
    }
    draw();
    APP.oninput = function (e) { if (onField(cl, s, e.target)) draw(); };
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
    h += '<section class="hero"><h1>' + numSpan('handbook', 'handbook') + esc(hb.title) + '</h1><p class="sub">' + esc(hb.docTitle) + '</p><p class="hb-ver">Version: <b>' + esc(hb.version) + '</b> · ' + esc(hb.date) + '</p>' + ackStatusHtml(hb, 'top') + '</section>';
    h += '<div class="tools"><div class="search"><input id="hq" type="search" placeholder="Search the handbook…" autocomplete="off" aria-label="Search the handbook"><button id="hqx" aria-label="Clear search" hidden>×</button></div></div><p class="hb-count" id="hcount" hidden></p>';
    var q = QUICK.filter(function (x) { return ids[x.id]; });
    h += '<div id="hbTop"><h2>Most-asked topics</h2><div class="quick">' + q.map(function (x) { return '<a class="qcard" href="#/handbook/' + esc(x.id) + '"><span aria-hidden="true">' + x.icon + '</span>' + numSpan('handbook', x.id) + esc(x.label) + '</a>'; }).join('') + '</div>';
    h += '<h2>Table of contents</h2><nav class="toc">' + hb.chapters.map(function (ch) {
      return '<details class="toc-ch"><summary>' + numSpan('handbook', ch.id) + esc(ch.title) + ' <span>' + ch.sections.length + '</span></summary><ul>' + ch.sections.map(function (s) { return '<li><a href="#/handbook/' + esc(s.id) + '">' + numSpan('handbook', s.id) + esc(s.title) + '</a></li>'; }).join('') + '</ul></details>';
    }).join('') + '</nav></div>';
    hb.chapters.forEach(function (ch) {
      h += '<section class="hb-ch" id="' + esc(ch.id) + '"><h2 class="ch-title">' + numSpan('handbook', ch.id) + esc(ch.title) + '</h2>';
      if (ch.intro.length) h += '<div class="hb-intro">' + blocksHtml(ch.intro) + '</div>';
      ch.sections.forEach(function (s) {
        h += '<section class="section hb-sec' + (open[s.id] ? ' open' : '') + '" id="' + esc(s.id) + '" data-sec="' + esc(s.id) + '"><button class="sec-head" aria-expanded="' + (open[s.id] ? 'true' : 'false') + '"><span class="chev" aria-hidden="true">▶</span>' + numSpan('handbook', s.id) + '<span class="title">' + esc(s.title) + '</span></button><div class="items hb-body">' + blocksHtml(s.blocks) + '</div></section>';
      });
      h += '</section>';
    });
    h += '<section class="hb-ch hb-ack" id="acknowledgement"><h2 class="ch-title">Acknowledgement</h2><p class="ack-text">' + esc(ACK_TEXT) + '</p>' + ackStatusHtml(hb, 'end') + '</section>';
    h += '<p class="foot">' + esc(hb.source) + '<br>Questions about a policy? Ask your supervisor.<br><a href="#/handbook/signature">Office: signature viewer</a></p>';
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
    h += '<section class="hero"><h1>💧 ' + numSpan('guide', 'guide') + esc(g.title) + '</h1><p class="sub">' + esc(g.subtitle) + '</p><p class="hb-ver">' + esc(g.version) + '</p></section>' + disc;
    h += '<nav class="wg-nav" aria-label="Guide sections"><a href="#/guide/ask">' + numSpan('guide', 'ask') + '🔎 Ask</a><a href="#/guide/basics">' + numSpan('guide', 'basics') + '📖 Basics</a>' + g.categories.map(function (c) { return '<a class="' + c.color + '" href="#/guide/' + c.id + '">' + numSpan('guide', c.id) + esc(c.short) + '</a>'; }).join('') + '</nav>';
    // Ask a question
    h += '<section class="wg-ask" id="ask"><h2 class="wg-h">' + numSpan('guide', 'ask') + 'Ask a question</h2><div class="search"><input id="gq" type="search" placeholder="e.g. can I save Cat 2 pad?" autocomplete="off" aria-label="Ask a water damage question"><button id="gqx" aria-label="Clear" hidden>×</button></div>';
    h += '<p class="wg-hint" id="gcount">' + g.qa.length + ' field questions answered on this phone. Type a few words.</p><div id="gres"></div>';
    h += '<button class="btn wide wg-benson" id="askBenson">💬 Not finding it? Ask Benson</button></section>';
    // Basics
    h += '<section class="wg-group" id="basics"><h2 class="ch-title">' + numSpan('guide', 'basics') + 'Basics every tech should know</h2>';
    g.intro.forEach(function (b) { h += gSec(b.id, numSpan('guide', b.id) + '<span class="title">' + esc(b.title) + '</span>', gBlocks(b.blocks), '', open[b.id]); });
    h += '</section>';
    // Categories
    g.categories.forEach(function (c) {
      h += '<section class="wg-group wg-cat ' + c.color + '" id="' + c.id + '"><h2 class="ch-title">' + numSpan('guide', c.id) + esc(c.name) + '</h2>';
      h += '<div class="wg-over"><p>' + esc(c.summary) + '</p><ul>' + c.approach.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul></div>';
      h += '<p class="wg-sub">Materials · ' + c.materials.length + ' cards</p>';
      c.materials.forEach(function (m) {
        var id = c.id + '-' + m.id;
        var others = g.categories.filter(function (o) { return o.id !== c.id; }).map(function (o) { return '<a href="#/guide/' + o.id + '-' + m.id + '">' + esc(o.short) + '</a>'; }).join(' · ');
        var body = '<dl class="wg-dl"><dt>Restorable?</dt><dd>' + esc(m.restore) + '</dd><dt>Cleaning / antimicrobial</dt><dd>' + esc(m.clean) + '</dd><dt>Drying approach</dt><dd>' + esc(m.dry) + '</dd><dt>Key notes</dt><dd>' + esc(m.notes) + '</dd></dl>' + gRule(m.hh) + gFig(m.img) + '<p class="wg-other">Same material in ' + others + '</p>';
        h += gSec(id, numSpan('guide', id) + '<span class="title">' + esc(m.name) + '</span><span class="pill ' + m.tone + '">' + esc(m.verdict) + '</span>', body, 'wg-mat', open[id]);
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
  function gLinks(ids) { return '<div class="wg-links">' + ids.map(function (id) { return '<a href="#/guide/' + esc(id) + '">→ ' + numText('guide', id) + esc(G.labels[id] || id) + '</a>'; }).join('') + '</div>'; }
  function gFig(im) {
    if (!im) return '';
    var src = typeof im === 'string' ? im : (im.src || im.file || ''); if (!src) return '';
    var cap = (im && im.caption) || '';
    return '<figure class="wg-fig"><img src="' + esc(src) + '" alt="' + esc(cap || 'Diagram') + '" loading="lazy">' + (cap ? '<figcaption>' + esc(cap) + '</figcaption>' : '') + '</figure>';
  }
  function gQA(q) { return '<article class="wg-qa"><h3>' + numSpan('guide', q.id) + esc(q.q) + '</h3><p>' + esc(q.a) + '</p>' + gRule(q.hh) + gLinks(q.links) + '</article>'; }
  function gShowDefault() {
    var pop = ['q01', 'q05', 'q12', 'q13', 'q14', 'q10', 'q07', 'q23'];
    $('#gres').innerHTML = '<p class="wg-sub">Common questions</p><div class="wg-chips">' + G.data.qa.filter(function (q) { return pop.indexOf(q.id) >= 0; }).map(function (q) { return '<button class="chip" data-q="' + esc(q.q) + '">' + esc(q.q) + '</button>'; }).join('') + '</div>';
  }
  function gSearch(raw) {
    var q = raw.trim(); $('#gqx').hidden = !q;
    var cnt = $('#gcount');
    if (!q) { cnt.textContent = G.data.qa.length + ' field questions answered on this phone. Type a few words.'; gShowDefault(); return; }
    if (NUM.byNum[q] && AREA_TITLE_KEY[NUM.byNum[q].area] === 'guide') {
      var ge = NUM.byNum[q], gid = ge.id;
      if (gid.indexOf('q') === 0) {
        var qitem = G.data.qa.filter(function (x) { return x.id === gid; })[0];
        if (qitem) { cnt.textContent = 'Number ' + q; $('#gres').innerHTML = gQA(qitem); return; }
      } else {
        cnt.textContent = 'Number ' + q + ' — ' + ge.title;
        $('#gres').innerHTML = '<p class="wg-sub">Jump to ' + esc(q) + '</p>' + gLinks([gid]);
        return;
      }
    }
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
  window.addEventListener('online', flushQueue);
  KEEP.restoreSync(); // put a lost profile back before the first screen draws
  if (profileComplete(getProfile())) save('profilePosted', true);
  route();
  refreshProfileBtn();
  KEEP.restoreAsync(function (did) { if (did) { if (profileComplete(getProfile())) save('profilePosted', true); refreshProfileBtn(); if (view !== 'profile') route(); } });
  KEEP.persist(); // ask the phone not to clear this app's storage when space is low
  setTimeout(flushQueue, 1500); // retry anything saved while offline
  if ('serviceWorker' in navigator) window.addEventListener('load', function () {
    var hadController = !!navigator.serviceWorker.controller, reloading = false;
    function showSwBanner() {
      if (document.getElementById('swBanner')) return;
      var b = document.createElement('button');
      b.id = 'swBanner'; b.className = 'sw-banner'; b.textContent = 'Update available — tap to refresh';
      b.addEventListener('click', function () { location.reload(); });
      document.body.appendChild(b);
    }
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      if (reg.waiting && hadController) showSwBanner();
      reg.addEventListener('updatefound', function () {
        var sw = reg.installing; if (!sw) return;
        sw.addEventListener('statechange', function () { if (sw.state === 'installed' && navigator.serviceWorker.controller) showSwBanner(); });
      });
    }).catch(function (e) { console.warn('SW registration failed', e); });
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController || reloading || sessionStorage.getItem('hhc:swReloaded')) return;
      reloading = true; sessionStorage.setItem('hhc:swReloaded', '1'); location.reload();
    });
    navigator.serviceWorker.addEventListener('message', function (ev) {
      if (ev.data && ev.data.type === 'SW_UPDATED' && hadController) showSwBanner();
    });
  });
})();
