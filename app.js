/* Arbeitszeit – Bedienung. Alle Daten bleiben im Browser dieses Geräts (localStorage). */
{
const AZ = self.AZ;
const $ = id => document.getElementById(id);
const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const pad = AZ.pad;
const PAL = ['#2f6db3', '#d0461b', '#1f8a5b', '#7b4cc2', '#b8860b', '#0e7c8c', '#c23b7a', '#5b6b2f'];
const DEF = { name: '', persNr: '', kst: '', soll: [7.74, 7.74, 7.74, 7.74, 7.74, 0, 0], urlaub: 30, uebertrag: 0, cats: [{ id: 'gremien', name: 'Gremienarbeit' }] };
const KEY = 'arbeitszeit-v1', TPL_KEY = 'arbeitszeit-vorlage-v1', META_KEY = 'arbeitszeit-meta-v1';

const S = { settings: clone(DEF), days: {}, state: { status: 'idle', cat: '' } };
let meta = { lastBackup: 0, tplName: '', tplDate: 0 };
let storageOk = true;
const nowD = new Date();
const ui = { tab: 'heute', y: nowD.getFullYear(), m: nowD.getMonth() + 1, vy: nowD.getFullYear(), draft: null, abs: { code: 'U', from: '', to: '' } };

// ---------- Hilfen ----------
const todayStr = () => AZ.ymd(new Date());
const catColor = id => { if (!id) return 'var(--ink)'; const i = S.settings.cats.findIndex(c => c.id === id); return PAL[(i < 0 ? 7 : i) % PAL.length]; };
const catName = id => { if (!id) return 'Allgemein'; const c = S.settings.cats.find(c => c.id === id); return c ? c.name : 'Gelöschte Tätigkeit'; };
const hm = ms => { const d = new Date(ms); return d.getHours() + ':' + pad(d.getMinutes()); };
const fmtHMS = ms => { ms = Math.max(0, ms); const s = Math.floor(ms / 1000); return Math.floor(s / 3600) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); };
const fmtMs = ms => AZ.fmtHM(ms / 60000);
const fmtSaldo = h => { const m = Math.round(h * 60); return (m < 0 ? '−' : '+') + AZ.fmtHM(Math.abs(m)); };
const dateDe = (s, opt) => AZ.parseYmd(s).toLocaleDateString('de-DE', opt || { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const toLocalInput = ms => { const d = new Date(ms); return AZ.ymd(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const fromLocalInput = v => { const [a, b] = v.split('T'); const d = AZ.parseYmd(a); const [h, m] = b.split(':').map(Number); d.setHours(h, m, 0, 0); return d.getTime(); };
const emptyDay = date => ({ date, blocks: [], code: '', note: '' });
const dayOf = date => S.days[date] || emptyDay(date);
const hasData = () => Object.keys(S.days).length > 0;
function setMsg(id, text, bad) { const el = $(id); el.textContent = text || ''; el.style.color = bad ? 'var(--neg)' : ''; }
const daysAgo = ms => Math.floor((Date.now() - ms) / 86400000);

// ---------- Speichern (nur auf diesem Gerät) ----------
function load() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (o) { S.settings = { ...clone(DEF), ...o.settings }; S.days = o.days || {}; S.state = o.state || { status: 'idle', cat: '' }; }
    meta = { ...meta, ...JSON.parse(localStorage.getItem(META_KEY) || '{}') };
  } catch (e) { storageOk = false; }
}
let persistAsked = false;
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ v: 1, settings: S.settings, days: S.days, state: S.state }));
    storageOk = true;
  } catch (e) { storageOk = false; }
  if (!persistAsked && navigator.storage && navigator.storage.persist) { persistAsked = true; navigator.storage.persist().catch(() => {}); }
}
function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) {} }
const putState = save, putSettings = save;
function putDay(date) {
  const d = S.days[date];
  if (!d || (!d.blocks.length && !d.code && !d.note)) delete S.days[date];
  save();
}
// Zweiter Tab oder Fenster: Änderungen übernehmen
addEventListener('storage', e => { if (e.key === KEY || e.key === META_KEY) { load(); render(); } });

// ---------- Stempeln ----------
function lastBlockEnd() { let m = 0; for (const k in S.days) for (const b of S.days[k].blocks) if (b.e > m) m = b.e; return m; }
function closeBlock(st, end) {
  if (!st.since || end - st.since < 1000) return;
  AZ.splitBlock({ s: st.since, e: end, c: st.cat || '', n: !!st.newSes }).forEach(p => {
    const d = clone(dayOf(p.date)); d.blocks.push(p.block); d.blocks.sort((a, b) => a.s - b.s);
    S.days[p.date] = d;
  });
}
function act(kind, arg) {
  load(); // falls ein anderes Fenster inzwischen etwas gespeichert hat
  const st = S.state, t = Date.now(), cat = st.cat || '';
  if (kind === 'start') S.state = { status: 'running', since: t, cat, newSes: true };
  else if (kind === 'pause' && st.status === 'running') { closeBlock(st, t); S.state = { status: 'paused', since: t, cat }; }
  else if (kind === 'resume' && st.status === 'paused') S.state = { status: 'running', since: t, cat, newSes: false };
  else if (kind === 'stop') { if (st.status === 'running') closeBlock(st, arg || t); S.state = { status: 'idle', cat }; }
  else if (kind === 'cat') {
    if (arg === cat) return;
    if (st.status === 'running') { closeBlock(st, t); S.state = { status: 'running', since: t, cat: arg, newSes: false }; }
    else S.state = { ...st, cat: arg };
  } else return;
  save(); render();
}

// ---------- Heute ----------
function todayData() {
  const date = todayStr(), d = dayOf(date), st = S.state, t = Date.now(), dayStart = AZ.dayStartMs(date);
  let net = 0; const cats = {};
  d.blocks.forEach(b => { net += b.e - b.s; cats[b.c || ''] = (cats[b.c || ''] || 0) + (b.e - b.s); });
  if (st.status === 'running' && st.since) { const live = t - Math.max(st.since, dayStart); if (live > 0) { net += live; cats[st.cat || ''] = (cats[st.cat || ''] || 0) + live; } }
  return { date, d, net, cats, t, dayStart };
}
function bar(k, v, max) {
  return '<div class="bar"><span>' + E(catName(k)) + '</span><span class="t"><span style="width:' + (v / max * 100).toFixed(1) + '%;background:' + catColor(k) + '"></span></span><b class="num">' + fmtMs(v) + '</b></div>';
}
function renderClock() {
  const T = todayData(), st = S.state;
  $('big').textContent = fmtHMS(T.net);
  let s;
  if (st.status === 'running') s = '<span class="dot on"></span><b>Läuft</b> seit ' + hm(st.since) + ' · ' + E(catName(st.cat)) + ' ' + fmtHMS(T.t - st.since);
  else if (st.status === 'paused') s = '<span class="dot pause"></span><b>Pause</b> seit ' + hm(st.since) + ' · ' + fmtHMS(T.t - st.since);
  else s = '<span class="dot"></span>Nicht gestartet';
  $('status').innerHTML = s;
  const blocks = T.d.blocks.map(b => ({ s: b.s, e: b.e, c: b.c }));
  if (st.status === 'running' && st.since) blocks.push({ s: Math.max(st.since, T.dayStart), e: T.t, c: st.cat });
  const h = x => (x - T.dayStart) / 3600000;
  let a = 7, z = 19;
  blocks.forEach(b => { a = Math.min(a, Math.floor(h(b.s))); z = Math.max(z, Math.ceil(h(b.e))); });
  z = Math.max(z, Math.min(24, Math.ceil(h(T.t))));
  const pct = x => ((h(x) - a) / (z - a) * 100).toFixed(2) + '%';
  $('tl').innerHTML = blocks.map(b => '<span style="left:' + pct(b.s) + ';width:calc(' + pct(b.e) + ' - ' + pct(b.s) + ');background:' + catColor(b.c) + '"></span>').join('') +
    (h(T.t) >= a && h(T.t) <= z ? '<span class="now" style="left:' + pct(T.t) + '"></span>' : '');
  const ticks = [], step = (z - a) > 12 ? 4 : 2; for (let i = a; i <= z; i += step) ticks.push(i + ':00');
  $('tlx').innerHTML = ticks.map(x => '<span>' + x + '</span>').join('');
  const soll = AZ.sollOf(T.date, S.settings) * 3600000;
  const firstS = blocks.length ? Math.min(...blocks.map(b => b.s)) : 0, lastE = blocks.length ? Math.max(...blocks.map(b => b.e)) : 0;
  const pause = blocks.length ? Math.max(0, (lastE - firstS) - T.net) : 0, rest = soll - T.net;
  const ms = AZ.monthSummary(S.days, new Date().getFullYear(), new Date().getMonth() + 1, S.settings);
  const before = ms.rows.filter(r => r.date < T.date).reduce((x, r) => x + r.saldo, 0);
  $('figs').innerHTML =
    '<div><small>Pause</small><b>' + fmtMs(pause) + '</b></div>' +
    '<div><small>' + (rest > 0 ? 'Bis Soll' : 'Über Soll') + '</small><b>' + fmtMs(Math.abs(rest)) + '</b></div>' +
    '<div><small>Saldo bis gestern</small><b class="' + (before < 0 ? 'neg' : '') + '">' + fmtSaldo(before) + '</b></div>';
  const ent = Object.entries(T.cats).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]);
  const max = Math.max(1, ...ent.map(e => e[1]));
  $('todayBars').innerHTML = ent.length ? ent.map(([k, v]) => bar(k, v, max)).join('') : '<div class="empty">Noch keine Zeit erfasst.</div>';
}
function renderHeute() {
  const st = S.state;
  $('ctl').innerHTML = st.status === 'running' ? '<button class="go" data-a="pause">Pause</button><button class="stop" data-a="stop">Stopp</button>'
    : st.status === 'paused' ? '<button class="go" data-a="resume">Weiter</button><button class="stop" data-a="stop">Stopp</button>'
    : '<button class="go" data-a="start">Start</button>';
  $('fixStartBtn').hidden = st.status !== 'running';
  const cats = [{ id: '', name: 'Allgemein' }].concat(S.settings.cats.filter(x => !x.hidden));
  $('chips').innerHTML = cats.map(x => '<button class="chip" data-cat="' + E(x.id) + '" aria-pressed="' + ((st.cat || '') === x.id) + '"><i style="background:' + catColor(x.id) + '"></i>' + E(x.name) + '</button>').join('') +
    '<button class="chip add" id="addCat">+ Tätigkeit</button>';
  renderClock();
}

// ---------- Hinweise oben ----------
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
function renderBanners() {
  const out = [], st = S.state;
  if (!storageOk) out.push('<div class="banner warn">Dieser Browser lässt das Speichern nicht zu (z. B. im privaten Modus). Erfasste Zeiten gehen beim Schließen verloren.</div>');
  if (isIOS && !standalone) out.push('<div class="banner">Tipp: Über Teilen → „Zum Home-Bildschirm“ wird daraus eine App. Öffne sie dann immer über das Symbol – Safari und das Symbol speichern getrennt.</div>');
  if (hasData() && (!meta.lastBackup || daysAgo(meta.lastBackup) >= 14))
    out.push('<div class="banner">' + (meta.lastBackup ? 'Letzte Sicherung vor ' + daysAgo(meta.lastBackup) + ' Tagen.' : 'Noch keine Sicherung erstellt.') + ' Deine Daten liegen nur auf diesem Gerät.<div class="row"><button class="btn ghost" id="backupBtn3">Jetzt sichern</button></div></div>');
  if (st.status === 'running' && Date.now() - st.since > 10 * 3600000)
    out.push('<div class="banner warn">Läuft seit ' + E(dateDe(AZ.ymd(new Date(st.since)), { weekday: 'short', day: 'numeric', month: 'numeric' })) + ', ' + hm(st.since) + ' – vergessen zu stoppen?<div class="row"><input type="datetime-local" id="lateStop" class="in" style="max-width:240px" value="' + toLocalInput(Math.min(Date.now(), st.since + 8 * 3600000)) + '"><button class="btn" id="lateStopOk">Zu dieser Zeit stoppen</button></div></div>');
  $('banners').innerHTML = out.join('');
  $('sync').textContent = storageOk ? 'Auf diesem Gerät' : 'Nicht gespeichert';
  $('sync').classList.toggle('err', !storageOk);
}

// ---------- Monat ----------
function renderMonat() {
  const y = ui.y, m = ui.m, sum = AZ.monthSummary(S.days, y, m, S.settings);
  $('mTitle').textContent = AZ.MONTHS[m - 1] + ' ' + y;
  const cum = AZ.yearSaldo(S.days, y, m, S.settings);
  const used = AZ.vacationUsed(S.days, y), total = (+S.settings.urlaub || 0) + (+S.settings.uebertrag || 0);
  $('kpi').innerHTML =
    '<div><small>Ist-Zeit</small><b>' + AZ.fmtHM(sum.net) + '</b></div>' +
    '<div><small>Saldo Monat</small><b class="' + (sum.saldo < 0 ? 'neg' : '') + '">' + fmtSaldo(sum.saldo) + '</b></div>' +
    '<div><small>Saldo Jahr bis ' + AZ.MONTHS[m - 1] + '</small><b class="' + (cum < 0 ? 'neg' : '') + '">' + (cum < 0 ? '−' : '+') + Math.abs(cum).toFixed(1).replace('.', ',') + ' h</b></div>' +
    '<div><small>Urlaub im Monat / Rest ' + y + '</small><b>' + sum.urlaub + ' / ' + String(total - used).replace('.', ',') + '</b></div>';
  const ent = Object.entries(sum.cats).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...ent.map(e => e[1]));
  $('monthBars').innerHTML = ent.length ? ent.map(([k, v]) => bar(k, v, max)).join('') : '<div class="empty">In diesem Monat noch nichts erfasst.</div>';
  const td = todayStr();
  $('days').innerHTML = sum.rows.map(a => {
    const off = a.soll === 0 || a.holiday;
    let what = '';
    if (a.code) what += '<span class="badge' + (a.code === 'U' ? ' u' : '') + '">' + E(a.code) + '</span>' + E(AZ.CODE_NAMES[a.code]);
    if (a.slots.length) what += (what ? ' · ' : '') + a.slots.map(s => AZ.fmtHM(s.von) + '–' + AZ.fmtHM(s.bis)).join(', ');
    if (a.holiday) what = E(a.holiday) + (what ? ' · ' + what : '');
    if (!what && a.note) what = E(a.note);
    const net = a.slots.length ? AZ.fmtHM(a.netMin) : '';
    const sal = a.counted ? '<span class="' + (a.saldo < 0 ? 'neg' : '') + '">' + fmtSaldo(a.saldo) + '</span>' : '';
    return '<button class="day' + (off ? ' off' : '') + (a.date === td ? ' today' : '') + '" data-day="' + a.date + '"><span class="d">' + AZ.WD[a.wd] + ' ' + (+a.date.slice(8)) + '.</span><span class="w">' + (what || '&nbsp;') + (a.warn.length ? '<span class="flag" title="' + E(a.warn.join(' ')) + '">!</span>' : '') + '</span><span class="r num">' + net + '</span><span class="r num">' + sal + '</span></button>';
  }).join('');
  $('xlsxBtn').textContent = 'Excel-Tabelle ' + y;
  $('csvBtn').textContent = 'Tätigkeiten ' + AZ.MONTHS[m - 1] + ' (CSV)';
  renderTplInfo();
}
function renderTplInfo() {
  const t = meta.tplName ? 'Vorlage: ' + meta.tplName + ' (gewählt am ' + new Date(meta.tplDate).toLocaleDateString('de-DE') + ')' : 'Noch keine Excel-Vorlage gewählt – tippe auf „Vorlage wählen“ und nimm deine Arbeitszeit-Tabelle aus der Dateien-App.';
  document.querySelectorAll('.tplInfo').forEach(el => { el.textContent = t; });
}

// ---------- Tag bearbeiten ----------
const hmIn = ms => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const inMin = v => { if (!v) return NaN; const [h, m] = v.split(':').map(Number); return h * 60 + m; };
function openDay(date) {
  const d = dayOf(date);
  ui.draft = { date, code: d.code || '', note: d.note || '', dirty: false,
    rows: d.blocks.slice().sort((a, b) => a.s - b.s).map((b, i) => ({ von: hmIn(b.s), bis: b.e >= AZ.nextMidnight(AZ.dayStartMs(date)) ? '00:00' : hmIn(b.e), c: b.c || '', n: i === 0 || !!b.n })) };
  showSheet();
}
function draftBlocks(dr) {
  const base = AZ.parseYmd(dr.date), out = [], errs = [];
  dr.rows.forEach((r, i) => {
    const a = inMin(r.von); let b = inMin(r.bis);
    if (isNaN(a) || isNaN(b)) { errs.push('Block ' + (i + 1) + ': Uhrzeit fehlt.'); return; }
    if (b === 0 && a > 0) b = 1440;
    if (b <= a) { errs.push('Block ' + (i + 1) + ': Ende liegt vor dem Beginn.'); return; }
    const s = new Date(base); s.setHours(0, a, 0, 0);
    let e; if (b === 1440) e = AZ.nextMidnight(base.getTime()); else { const x = new Date(base); x.setHours(0, b, 0, 0); e = x.getTime(); }
    out.push({ s: s.getTime(), e, c: r.c || '', n: !!r.n });
  });
  out.sort((x, y) => x.s - y.s);
  for (let i = 1; i < out.length; i++) if (out[i].s < out[i - 1].e) errs.push('Zwei Blöcke überschneiden sich (' + hm(out[i].s) + ').');
  if (out[0]) out[0].n = true;
  return { blocks: out, errs };
}
function showSheet() {
  const dr = ui.draft; if (!dr) { $('sheet').hidden = true; return; }
  $('sheet').hidden = false;
  const hol = AZ.holidayName(dr.date);
  $('edTitle').textContent = dateDe(dr.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('edSub').textContent = [hol, 'Soll ' + AZ.fmtHM(AZ.sollOf(dr.date, S.settings) * 60)].filter(Boolean).join(' · ');
  $('edCode').innerHTML = '<option value="">– kein Kürzel –</option>' + AZ.CODES.map(c => '<option value="' + c + '"' + (dr.code === c ? ' selected' : '') + '>' + c + ' – ' + AZ.CODE_NAMES[c] + '</option>').join('');
  $('edNote').value = dr.note;
  const opts = sel => [{ id: '', name: 'Allgemein' }].concat(S.settings.cats.filter(c => !c.hidden || c.id === sel)).map(c => '<option value="' + E(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + E(c.name) + '</option>').join('');
  $('edBlocks').innerHTML = dr.rows.map((r, i) =>
    '<div class="blk" data-i="' + i + '"><input type="time" class="in" data-f="von" value="' + r.von + '" aria-label="Beginn"><input type="time" class="in" data-f="bis" value="' + r.bis + '" aria-label="Ende"><select class="in" data-f="c" aria-label="Tätigkeit">' + opts(r.c) + '</select><button class="x" data-del="' + i + '" aria-label="Block entfernen">×</button></div>' +
    (i > 0 ? '<label class="cont"><input type="checkbox" data-i="' + i + '" data-f="cont"' + (r.n ? '' : ' checked') + '> gehört zur vorigen Anwesenheit (Lücke zählt als Pause)</label>' : '')).join('') || '<div class="empty">Keine Zeitblöcke.</div>';
  const st = S.state;
  if (st.status === 'running' && st.since && AZ.ymd(new Date(st.since)) === dr.date) $('edBlocks').insertAdjacentHTML('beforeend', '<div class="empty">Laufender Block seit ' + hm(st.since) + ' wird beim Pausieren oder Stoppen gespeichert.</div>');
  renderPreview(); setMsg('edMsg', '');
}
function renderPreview() {
  const dr = ui.draft, { blocks, errs } = draftBlocks(dr);
  const a = AZ.analyzeDay({ date: dr.date, blocks: dr.dirty ? blocks : dayOf(dr.date).blocks, code: dr.code, note: dr.note }, S.settings);
  const lines = a.slots.map((s, i) => (i + 1) + '. Anwesenheit ' + AZ.fmtHM(s.von) + '–' + AZ.fmtHM(s.bis) + ' · Pause ' + AZ.fmtHM(s.pause));
  $('edPrev').innerHTML = '<b>So landet der Tag in der Tabelle</b><br>' + (a.code && !lines.length ? E(a.code + ' – ' + AZ.CODE_NAMES[a.code]) : (lines.map(E).join('<br>') || 'Keine Zeiten')) +
    (a.slots.length ? '<br>Netto ' + AZ.fmtHM(a.netMin) + (a.counted ? ' · Saldo ' + fmtSaldo(a.saldo) : '') : '') +
    errs.concat(a.warn).map(w => '<div class="w">' + E(w) + '</div>').join('');
}
function saveDraft() {
  const dr = ui.draft, { blocks, errs } = draftBlocks(dr);
  if (dr.dirty && errs.length) { setMsg('edMsg', errs[0], true); return; }
  load();
  const d = clone(dayOf(dr.date));
  if (dr.dirty) d.blocks = blocks;
  d.code = dr.code; d.note = dr.note.trim();
  S.days[dr.date] = d; putDay(dr.date);
  ui.draft = null; showSheet(); render();
}

// ---------- Urlaub / Abwesenheit ----------
function absRanges(y) {
  const coded = Object.values(S.days).filter(d => d.code && d.date.startsWith(y + '-')).sort((a, b) => a.date < b.date ? -1 : 1);
  const out = [];
  coded.forEach(d => {
    const last = out[out.length - 1];
    if (last && last.code === d.code) {
      const nx = AZ.parseYmd(last.to); let s;
      do { nx.setDate(nx.getDate() + 1); s = AZ.ymd(nx); } while (!AZ.isWorkday(s, S.settings) && s < d.date);
      if (s === d.date) { last.to = d.date; last.dates.push(d.date); return; }
    }
    out.push({ code: d.code, from: d.date, to: d.date, dates: [d.date] });
  });
  return out;
}
function renderUrlaub() {
  const y = ui.vy; $('vYear').textContent = y;
  const used = AZ.vacationUsed(S.days, y), total = (+S.settings.urlaub || 0) + (+S.settings.uebertrag || 0);
  const past = Object.values(S.days).filter(d => d.code === 'U' && d.date.startsWith(y + '-') && d.date <= todayStr()).length;
  $('vac').innerHTML = '<div><small>Anspruch + Übertrag</small><b>' + String(total).replace('.', ',') + '</b></div><div><small>Genommen / geplant</small><b>' + past + ' / ' + (used - past) + '</b></div><div><small>Rest</small><b>' + String(total - used).replace('.', ',') + '</b></div>';
  if (!$('absCode').options.length) $('absCode').innerHTML = AZ.CODES.map(c => '<option value="' + c + '">' + c + ' – ' + AZ.CODE_NAMES[c] + '</option>').join('');
  $('absCode').value = ui.abs.code; $('absFrom').value = ui.abs.from; $('absTo').value = ui.abs.to;
  const r = absRanges(y);
  $('absList').innerHTML = r.length ? r.map((x, i) => '<div><span><span class="badge' + (x.code === 'U' ? ' u' : '') + '">' + E(x.code) + '</span>' + E(dateDe(x.from, { day: '2-digit', month: '2-digit' })) + (x.to !== x.from ? '–' + E(dateDe(x.to, { day: '2-digit', month: '2-digit', year: 'numeric' })) : '.' + y) + '<br><small>' + E(AZ.CODE_NAMES[x.code]) + ' · ' + x.dates.length + (x.dates.length === 1 ? ' Arbeitstag' : ' Arbeitstage') + '</small></span><button class="btn ghost" data-rm="' + i + '">Entfernen</button></div>').join('') : '<div class="empty">Für ' + y + ' ist noch nichts eingetragen.</div>';
}
function addAbsence(e) {
  e.preventDefault();
  const { code, from, to } = ui.abs;
  if (!from || !to) return setMsg('absMsg', 'Bitte Von und Bis angeben.', true);
  if (to < from) return setMsg('absMsg', '„Bis“ liegt vor „Von“.', true);
  const dates = AZ.rangeDates(from, to, S.settings, true);
  if (!dates.length) return setMsg('absMsg', 'Im Zeitraum liegt kein Arbeitstag (Wochenenden und Feiertage werden übersprungen).', true);
  load();
  let withTimes = 0;
  dates.forEach(d => { const x = clone(dayOf(d)); if (x.blocks.length) withTimes++; x.code = code; S.days[d] = x; });
  save();
  ui.abs.from = ''; ui.abs.to = '';
  setMsg('absMsg', dates.length + (dates.length === 1 ? ' Arbeitstag' : ' Arbeitstage') + ' als ' + AZ.CODE_NAMES[code] + ' eingetragen.' + (withTimes ? ' An ' + withTimes + ' davon sind Zeiten erfasst – die Tabelle ignoriert sie bei einem Kürzel.' : ''));
  render();
}

// ---------- Einstellungen ----------
function renderEinst() {
  const s = S.settings, act = document.activeElement;
  const setv = (id, v) => { if ($(id) !== act) $(id).value = v ?? ''; };
  setv('sName', s.name); setv('sPers', s.persNr); setv('sKst', s.kst); setv('sUrl', s.urlaub); setv('sUeb', s.uebertrag);
  if (!$('soll').children.length) $('soll').innerHTML = AZ.WD.map((w, i) => '<label for="sSoll' + i + '">' + w + '<input id="sSoll' + i + '" class="in num" inputmode="decimal" autocomplete="off"></label>').join('');
  s.soll.forEach((v, i) => setv('sSoll' + i, String(v).replace('.', ',')));
  if (!$('catList').contains(act)) $('catList').innerHTML = s.cats.filter(c => !c.hidden).map(c => '<div><i style="background:' + catColor(c.id) + '"></i><input class="in" data-cid="' + E(c.id) + '" value="' + E(c.name) + '" maxlength="40" aria-label="Name der Tätigkeit"><button class="btn ghost" data-hide="' + E(c.id) + '">Entfernen</button></div>').join('') +
    '<div><input class="in" id="catNew" placeholder="Neue Tätigkeit" maxlength="40"><button class="btn" id="catNewOk">Hinzufügen</button></div>';
  $('lastBackup').textContent = meta.lastBackup ? 'Letzte Sicherung: ' + new Date(meta.lastBackup).toLocaleDateString('de-DE') + '.' : 'Noch keine Sicherung erstellt.';
  renderTplInfo();
}
function addCat(name) {
  name = (name || '').trim(); if (!name) return;
  load();
  let c = S.settings.cats.find(c => c.name.toLowerCase() === name.toLowerCase());
  if (c) c.hidden = false; else { c = { id: 'c' + Date.now().toString(36), name }; S.settings.cats.push(c); }
  save(); render(); return c.id;
}
let setTimer = null;
function settingsChanged() {
  const s = S.settings;
  s.name = $('sName').value.trim(); s.persNr = $('sPers').value.trim(); s.kst = $('sKst').value.trim();
  s.urlaub = +$('sUrl').value || 0; s.uebertrag = +String($('sUeb').value).replace(',', '.') || 0;
  s.soll = AZ.WD.map((w, i) => { const v = parseFloat(String($('sSoll' + i).value).replace(',', '.')); return isNaN(v) ? 0 : v; });
  clearTimeout(setTimer); setTimer = setTimeout(() => { const keep = clone(S.settings); load(); S.settings = keep; save(); render(); }, 400);
}

// ---------- Dateien: Vorlage, Export, Sicherung ----------
function toB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function fromB64(b) { const bin = atob(b), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
async function chooseTemplate(file) {
  const u = new Uint8Array(await file.arrayBuffer());
  const err = await AZ.checkTemplate(self.JSZip, u);
  if (err) { setMsg('expMsg', err, true); setMsg('setMsg', err, true); return; }
  try { localStorage.setItem(TPL_KEY, toB64(u)); }
  catch (e) { setMsg('expMsg', 'Die Vorlage konnte nicht gespeichert werden (Speicher voll?).', true); return; }
  meta.tplName = file.name; meta.tplDate = Date.now(); saveMeta();
  setMsg('expMsg', 'Vorlage übernommen.'); setMsg('setMsg', 'Vorlage übernommen.'); render();
}
let fileBlob = null, fileName = '', fileKind = '', fileUrl = '';
function offerFile(name, data, type, kind) {
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileBlob = new Blob([data], { type }); fileName = name; fileKind = kind;
  fileUrl = URL.createObjectURL(fileBlob);
  $('fsName').textContent = name;
  $('fsDl').href = fileUrl; $('fsDl').download = name;
  let canShare = false;
  try { canShare = !!(navigator.canShare && navigator.canShare({ files: [new File([fileBlob], name, { type })] })); } catch (e) {}
  $('fsShare').hidden = !canShare; $('fsHint').hidden = !canShare;
  setMsg('fsMsg', '');
  $('fileSheet').hidden = false;
}
function fileDelivered() { if (fileKind === 'backup') { meta.lastBackup = Date.now(); saveMeta(); render(); } }
async function shareFile() {
  try { await navigator.share({ files: [new File([fileBlob], fileName, { type: fileBlob.type })], title: fileName }); fileDelivered(); setMsg('fsMsg', 'Erledigt.'); }
  catch (e) { if (e && e.name !== 'AbortError') setMsg('fsMsg', 'Teilen nicht möglich – nimm „Herunterladen“.', true); }
}
async function exportXlsx() {
  const b = localStorage.getItem(TPL_KEY);
  if (!b) { setMsg('expMsg', 'Bitte zuerst die Excel-Vorlage wählen (einmalig).', true); return; }
  setMsg('expMsg', 'Erzeuge Excel-Datei …');
  try {
    const bytes = await AZ.buildXlsx(self.JSZip, fromB64(b), S.days, S.settings, ui.y);
    setMsg('expMsg', '');
    offerFile('Arbeitszeit_' + ui.y + '_bis_' + AZ.MONTHS[ui.m - 1] + '.xlsx', bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx');
  } catch (e) { setMsg('expMsg', 'Export fehlgeschlagen: ' + e.message, true); }
}
function exportCsv() { offerFile('Taetigkeiten_' + ui.y + '-' + pad(ui.m) + '.csv', AZ.catCsv(S.days, ui.y, ui.m, S.settings), 'text/csv', 'csv'); }
function backup() {
  offerFile('Arbeitszeit_Sicherung_' + todayStr() + '.json', JSON.stringify({ app: 'arbeitszeit', v: 1, exported: new Date().toISOString(), settings: S.settings, days: S.days }, null, 1), 'application/json', 'backup');
}
let restoreData = null;
async function restoreFile(f) {
  try {
    const o = JSON.parse(await f.text());
    if (o.app !== 'arbeitszeit' || !o.days) throw new Error('keine Sicherung dieser App');
    restoreData = o;
    $('setMsg').innerHTML = 'Sicherung mit ' + Object.keys(o.days).length + ' Tagen gefunden. Tage mit gleichem Datum werden überschrieben. <button class="btn danger" id="restoreOk">Einspielen</button>';
    $('setMsg').style.color = '';
  } catch (e) { setMsg('setMsg', 'Datei nicht lesbar: ' + e.message, true); }
}
function doRestore() {
  const o = restoreData; if (!o) return;
  load();
  S.settings = { ...clone(DEF), ...o.settings };
  Object.values(o.days).forEach(d => { if (d && d.date) S.days[d.date] = { date: d.date, blocks: d.blocks || [], code: d.code || '', note: d.note || '' }; });
  save(); restoreData = null; setMsg('setMsg', 'Sicherung eingespielt.'); render();
}

// ---------- Rahmen ----------
function render() {
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== 'v-' + ui.tab);
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.v === ui.tab ? 'page' : 'false'));
  $('today').textContent = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  renderBanners();
  if (ui.tab === 'heute') renderHeute();
  if (ui.tab === 'monat') renderMonat();
  if (ui.tab === 'urlaub') renderUrlaub();
  if (ui.tab === 'einst') renderEinst();
}
function alertRow(t) { let el = $('fixRow').querySelector('.msg'); if (!el) { el = document.createElement('div'); el.className = 'msg'; $('fixRow').appendChild(el); } el.textContent = t; el.style.color = 'var(--neg)'; }
function closeFile() { $('fileSheet').hidden = true; }

document.addEventListener('click', e => {
  const t = e.target.closest('button, [data-day]'); if (!t) return;
  if (t.dataset.v) { ui.tab = t.dataset.v; render(); scrollTo(0, 0); return; }
  if (t.dataset.a) return act(t.dataset.a);
  if (t.dataset.cat !== undefined) return act('cat', t.dataset.cat);
  if (t.dataset.day) return openDay(t.dataset.day);
  if (t.dataset.del !== undefined) { ui.draft.rows.splice(+t.dataset.del, 1); ui.draft.dirty = true; return showSheet(); }
  if (t.dataset.rm !== undefined) { const r = absRanges(ui.vy)[+t.dataset.rm]; if (r) { load(); r.dates.forEach(d => { const x = clone(dayOf(d)); x.code = ''; S.days[d] = x; putDay(d); }); setMsg('absMsg', 'Entfernt.'); render(); } return; }
  if (t.dataset.hide) { load(); const c = S.settings.cats.find(c => c.id === t.dataset.hide); if (c) { c.hidden = true; if (S.state.cat === c.id && S.state.status !== 'running') S.state.cat = ''; save(); render(); } return; }
  switch (t.id) {
    case 'addCat': $('addCatRow').hidden = !$('addCatRow').hidden; if (!$('addCatRow').hidden) $('newCat').focus(); break;
    case 'newCatOk': { const id = addCat($('newCat').value); $('newCat').value = ''; $('addCatRow').hidden = true; if (id) act('cat', id); break; }
    case 'catNewOk': addCat($('catNew').value); break;
    case 'editToday': openDay(todayStr()); break;
    case 'fixStartBtn': $('fixRow').hidden = false; $('fixStart').value = toLocalInput(S.state.since); break;
    case 'fixStartNo': $('fixRow').hidden = true; break;
    case 'fixStartOk': {
      const v = $('fixStart').value; if (!v) break; const ms = fromLocalInput(v);
      if (ms > Date.now()) { alertRow('Der Beginn kann nicht in der Zukunft liegen.'); break; }
      if (ms < lastBlockEnd()) { alertRow('Der Beginn überschneidet sich mit einem gespeicherten Block (bis ' + hm(lastBlockEnd()) + ').'); break; }
      S.state.since = ms; save(); $('fixRow').hidden = true; render(); break;
    }
    case 'lateStopOk': { const v = $('lateStop').value; if (!v) break; const ms = fromLocalInput(v); if (ms <= S.state.since || ms > Date.now()) break; act('stop', ms); break; }
    case 'mPrev': ui.m--; if (ui.m < 1) { ui.m = 12; ui.y--; } setMsg('expMsg', ''); render(); break;
    case 'mNext': ui.m++; if (ui.m > 12) { ui.m = 1; ui.y++; } setMsg('expMsg', ''); render(); break;
    case 'yPrev': ui.vy--; render(); break;
    case 'yNext': ui.vy++; render(); break;
    case 'xlsxBtn': exportXlsx(); break;
    case 'csvBtn': exportCsv(); break;
    case 'backupBtn': case 'backupBtn2': case 'backupBtn3': backup(); break;
    case 'restoreOk': doRestore(); break;
    case 'fsShare': shareFile(); break;
    case 'fsClose': closeFile(); break;
    case 'edAdd': {
      const dr = ui.draft, last = dr.rows[dr.rows.length - 1];
      const von = last ? last.bis : '08:00', [h, m] = von.split(':').map(Number);
      dr.rows.push({ von, bis: pad(Math.min(23, h + 1)) + ':' + pad(m), c: '', n: !last });
      dr.dirty = true; showSheet(); break;
    }
    case 'edSave': saveDraft(); break;
    case 'edCancel': ui.draft = null; showSheet(); break;
    case 'edClear': ui.draft.rows = []; ui.draft.code = ''; ui.draft.note = ''; ui.draft.dirty = true; showSheet(); break;
  }
});
$('fsDl').addEventListener('click', () => setTimeout(fileDelivered, 0));
document.addEventListener('input', e => {
  const t = e.target;
  if (t.closest('#edBlocks')) {
    const i = +(t.closest('[data-i]') || t).dataset.i, f = t.dataset.f, r = ui.draft.rows[i];
    if (f === 'cont') r.n = !t.checked; else r[f] = t.value;
    ui.draft.dirty = true; renderPreview(); return;
  }
  if (t.id === 'edNote') { ui.draft.note = t.value; return; }
  if (t.id === 'absFrom') { ui.abs.from = t.value; if (!ui.abs.to || ui.abs.to < t.value) { ui.abs.to = t.value; $('absTo').value = t.value; } return; }
  if (t.id === 'absTo') { ui.abs.to = t.value; return; }
  if (t.closest('.set') || t.closest('#soll')) return settingsChanged();
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'edCode') { ui.draft.code = t.value; renderPreview(); }
  if (t.id === 'absCode') ui.abs.code = t.value;
  if (t.dataset.cid) { load(); const c = S.settings.cats.find(c => c.id === t.dataset.cid); const v = t.value.trim(); if (c && v) { c.name = v; save(); render(); } }
  if (t.id === 'tplFile' && t.files[0]) { chooseTemplate(t.files[0]); t.value = ''; }
  if (t.id === 'restoreFile' && t.files[0]) { restoreFile(t.files[0]); t.value = ''; }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'newCat') { const id = addCat(e.target.value); e.target.value = ''; $('addCatRow').hidden = true; if (id) act('cat', id); }
  if (e.key === 'Enter' && e.target.id === 'catNew') addCat(e.target.value);
  if (e.key === 'Escape') { if (ui.draft) { ui.draft = null; showSheet(); } closeFile(); }
});
$('absForm').addEventListener('submit', addAbsence);
$('sheet').addEventListener('click', e => { if (e.target.id === 'sheet') { ui.draft = null; showSheet(); } });
$('fileSheet').addEventListener('click', e => { if (e.target.id === 'fileSheet') closeFile(); });

let lastDay = todayStr();
setInterval(() => {
  if (todayStr() !== lastDay) { lastDay = todayStr(); render(); return; }
  if (ui.tab === 'heute') renderClock();
}, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { load(); render(); } });

// Offline-Betrieb: Dateien zwischenspeichern (nur über https oder localhost)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});

load(); render();
}
