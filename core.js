/* Arbeitszeit – Rechenlogik und Excel-Export (ohne DOM, läuft im Browser und in Node) */
(function (root) {
  'use strict';
  const MIN = 60000;
  const CODES = ['U', 'F', 'Ü', 'FZ', 'FT'];
  const CODE_NAMES = { U: 'Urlaub', F: 'Flexzeit', 'Ü': 'Mehrstunden', FZ: 'Fehlzeit', FT: 'Feiertag' };
  const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const dayStartMs = s => parseYmd(s).getTime();
  const nextMidnight = ms => { const d = new Date(ms); d.setHours(24, 0, 0, 0); return d.getTime(); };
  const weekdayIdx = s => (parseYmd(s).getDay() + 6) % 7; // 0 = Montag
  const daysInMonth = (y, m) => new Date(y, m, 0).getDate(); // m: 1..12
  // Excel-ROUND rundet halbe Werte von null weg
  const roundX = (x, d) => { const f = 10 ** d; return Math.sign(x) * Math.round(Math.abs(x) * f + 1e-9) / f; };
  const fmtHM = min => { const s = min < 0 ? '−' : ''; min = Math.abs(Math.round(min)); return s + Math.floor(min / 60) + ':' + pad(min % 60); };
  const fmtH = h => (h < 0 ? '−' : '+') + Math.abs(h).toFixed(2).replace('.', ',') + ' h';

  // ---------- Feiertage (Liste wie im Blatt „Feiertage“ der Vorlage) ----------
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4,
      f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
      i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  }
  const hCache = {};
  function holidays(y) {
    if (hCache[y]) return hCache[y];
    const e = easter(y), add = n => { const x = new Date(e); x.setDate(x.getDate() + n); return x; };
    const list = [[new Date(y, 0, 1), 'Neujahr'], [add(-2), 'Karfreitag'], [add(1), 'Ostermontag'],
      [new Date(y, 4, 1), 'Tag der Arbeit'], [add(39), 'Christi Himmelfahrt'], [add(50), 'Pfingstmontag'],
      [new Date(y, 9, 3), 'Tag der Deutschen Einheit'], [new Date(y, 9, 31), 'Reformationstag'],
      [new Date(y, 11, 24), 'Heiligabend'], [new Date(y, 11, 25), '1. Weihnachtstag'],
      [new Date(y, 11, 26), '2. Weihnachtstag'], [new Date(y, 11, 31), 'Silvester']]
      .map(([d, name]) => ({ date: ymd(d), name, day: d.getDate(), month: d.getMonth() + 1 }));
    hCache[y] = { list, map: Object.fromEntries(list.map(x => [x.date, x.name])) };
    return hCache[y];
  }
  const holidayName = s => holidays(+s.slice(0, 4)).map[s] || '';
  const sollOf = (s, settings) => +(settings.soll[weekdayIdx(s)] || 0);
  const isWorkday = (s, settings) => sollOf(s, settings) > 0 && !holidayName(s);

  // ---------- Blöcke, Anwesenheiten, Pausen ----------
  // Block: {s: ms, e: ms, c: Tätigkeits-ID oder '', n: true = beginnt neue Anwesenheit}
  // Ein Block über Mitternacht wird auf die Tage verteilt.
  function splitBlock(b) {
    const parts = []; let s = b.s, first = true;
    while (s < b.e) {
      const cut = Math.min(b.e, nextMidnight(s));
      parts.push({ date: ymd(new Date(s)), block: { s, e: cut, c: b.c || '', n: first ? !!b.n : true } });
      s = cut; first = false;
    }
    return parts;
  }

  function sessionsOf(day) {
    const bl = (day.blocks || []).filter(b => b.e > b.s).slice().sort((a, b) => a.s - b.s);
    const out = [];
    bl.forEach((b, i) => {
      if (i === 0 || b.n || !out.length) out.push({ start: b.s, end: b.e, worked: 0, blocks: [] });
      const cur = out[out.length - 1];
      cur.blocks.push(b); cur.end = Math.max(cur.end, b.e); cur.worked += b.e - b.s;
    });
    return out;
  }

  // Uhrzeit als Minuten seit Mitternacht des Tages (lokale Uhr, 1440 = 24:00)
  function clockMin(ms, date) {
    if (ms >= nextMidnight(dayStartMs(date))) return 1440;
    const d = new Date(ms);
    return Math.round(d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60 + d.getMilliseconds() / 60000);
  }

  // Höchstens 3 Anwesenheiten passen in die Tabelle: ab der dritten wird zusammengefasst.
  function slotsOf(day) {
    let ses = sessionsOf(day), merged = false;
    if (ses.length > 3) {
      const rest = ses.slice(2);
      ses = ses.slice(0, 2).concat([{ start: rest[0].start, end: rest[rest.length - 1].end, worked: rest.reduce((a, x) => a + x.worked, 0) }]);
      merged = true;
    }
    const slots = ses.map(x => {
      const von = clockMin(x.start, day.date), bis = Math.max(von, clockMin(x.end, day.date));
      const net = Math.round(x.worked / MIN), span = bis - von, pause = Math.max(0, span - net);
      return { von, bis, pause, net: span - pause };
    }).filter(x => x.net > 0 || x.bis > x.von); // versehentliches Start/Stopp (unter 1 min) nicht als Anwesenheit werten
    return { slots, merged };
  }

  function catTotals(day) {
    const t = {};
    (day.blocks || []).forEach(b => { if (b.e > b.s) t[b.c || ''] = (t[b.c || ''] || 0) + (b.e - b.s); });
    return t;
  }

  function analyzeDay(day, settings) {
    const date = day.date, soll = sollOf(date, settings), holiday = holidayName(date), code = day.code || '';
    const { slots, merged } = slotsOf(day);
    const netMin = slots.reduce((a, x) => a + x.net, 0);
    const ses = sessionsOf(day);
    const gapMin = ses.length ? Math.max(0, Math.round((ses[ses.length - 1].end - ses[0].start) / MIN) - netMin) : 0;
    const counted = slots.length > 0 && !code; // Logik der Tabelle: Q nur bei Zeiten und leerer Auswahl
    const saldo = counted ? netMin / 60 - soll : 0;
    const warn = [];
    if (code && slots.length) warn.push('Wegen „' + code + '“ ignoriert die Tabelle die Zeiten dieses Tages.');
    if (holiday && counted && soll > 0) warn.push('Feiertag: Die Tabelle zieht hier trotzdem die Sollzeit ab.');
    if (merged) warn.push('Mehr als 3 Anwesenheiten: ab der 3. zusammengefasst (Lücken als Pause).');
    if (netMin > 600) warn.push('Mehr als 10 h Arbeitszeit (ArbZG-Grenze).');
    if (netMin > 540 && gapMin < 45) warn.push('Über 9 h, aber weniger als 45 min Pause.');
    else if (netMin > 360 && gapMin < 30) warn.push('Über 6 h, aber weniger als 30 min Pause.');
    return { date, wd: weekdayIdx(date), soll, holiday, code, note: day.note || '', slots, merged, netMin, gapMin, counted, saldo, cats: catTotals(day), warn };
  }

  function monthSummary(days, y, m, settings) {
    const n = daysInMonth(y, m), rows = [];
    let net = 0, saldo = 0, urlaub = 0, feiertage = 0, codes = {}; const cats = {};
    for (let d = 1; d <= n; d++) {
      const date = y + '-' + pad(m) + '-' + pad(d);
      const a = analyzeDay(days[date] || { date, blocks: [] }, settings);
      rows.push(a);
      if (a.counted) net += a.netMin;
      saldo += a.saldo;
      if (a.code === 'U') urlaub++;
      if (a.code) codes[a.code] = (codes[a.code] || 0) + 1;
      if (a.holiday || a.code === 'FT') feiertage++;
      for (const k in a.cats) cats[k] = (cats[k] || 0) + a.cats[k];
    }
    return { y, m, rows, net, saldo, urlaub, feiertage, codes, cats };
  }

  // Kumulierter Saldo wie in der Tabelle: jeder Monatssaldo wird auf 0,1 h gerundet aufsummiert
  function yearSaldo(days, y, uptoM, settings) {
    let s = 0;
    for (let m = 1; m <= uptoM; m++) s += roundX(monthSummary(days, y, m, settings).saldo, 1);
    return roundX(s, 1);
  }
  function vacationUsed(days, y) {
    return Object.values(days).filter(d => d.date && d.date.startsWith(y + '-') && d.code === 'U').length;
  }

  function catText(a, settings) {
    const names = Object.fromEntries((settings.cats || []).map(c => [c.id, c.name]));
    return Object.entries(a.cats).filter(([k, v]) => k && names[k] && v >= 30000)
      .map(([k, v]) => names[k] + ' ' + fmtHM(v / MIN)).join('; ');
  }
  function remarkOf(a, settings) {
    const extra = a.code && a.netMin ? 'zusätzlich erfasst ' + fmtHM(a.netMin) : '';
    return [a.note, extra, catText(a, settings)].filter(Boolean).join(' · ');
  }

  // ---------- Excel: Werte direkt in die XML der Vorlage schreiben ----------
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colNum = c => c.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
  function cellXml(ref, style, val) {
    const s = style ? ' s="' + style + '"' : '';
    if (val === null || val === undefined || val === '') return '<c r="' + ref + '"' + s + '/>';
    if (typeof val === 'number') return '<c r="' + ref + '"' + s + '><v>' + val + '</v></c>';
    return '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + esc(val) + '</t></is></c>';
  }
  function setCell(xml, ref, val) {
    const re = new RegExp('<c r="' + ref + '"(?=[\\s/>])([^>]*?)(?:/>|>[\\s\\S]*?</c>)');
    const m = xml.match(re);
    if (m) {
      const st = (m[1].match(/\ss="(\d+)"/) || [])[1];
      return xml.replace(re, () => cellXml(ref, st, val));
    }
    if (val === null || val === undefined || val === '') return xml;
    const row = ref.match(/\d+/)[0], col = colNum(ref.match(/[A-Z]+/)[0]);
    const rre = new RegExp('(<row r="' + row + '"[^>]*?)(/>|>([\\s\\S]*?)</row>)');
    const rm = xml.match(rre);
    if (!rm) throw new Error('Zeile ' + row + ' fehlt in der Vorlage');
    const inner = rm[3] || '';
    const cells = inner.match(/<c r="[A-Z]+\d+"[\s\S]*?(?:\/>|<\/c>)/g) || [];
    let pos = cells.findIndex(c => colNum(c.match(/r="([A-Z]+)/)[1]) > col);
    const nc = cellXml(ref, null, val);
    const newInner = pos < 0 ? inner + nc : inner.replace(cells[pos], nc + cells[pos]);
    return xml.replace(rre, () => rm[1] + '>' + newInner + '</row>');
  }
  const numOrStr = v => (v !== '' && v !== null && v !== undefined && /^\d+$/.test(String(v).trim())) ? +v : (v || '');

  // Blätter über ihren Namen finden (Lead, Januar … Dezember, Feiertage), nicht über die Dateinummer
  async function sheetPaths(zip) {
    const wb = await zip.file('xl/workbook.xml').async('string');
    const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    const target = {};
    (rels.match(/<Relationship\b[^>]*>/g) || []).forEach(r => {
      const id = (r.match(/\bId="([^"]+)"/) || [])[1], t = (r.match(/\bTarget="([^"]+)"/) || [])[1];
      if (id && t) target[id] = t.replace(/^\/?xl\//, '').replace(/^\//, '');
    });
    const out = {};
    (wb.match(/<sheet\b[^>]*>/g) || []).forEach(sh => {
      const name = (sh.match(/\bname="([^"]+)"/) || [])[1], id = (sh.match(/\br:id="([^"]+)"/) || [])[1];
      if (name && target[id]) out[name.replace(/&amp;/g, '&')] = 'xl/' + target[id];
    });
    return out;
  }
  async function checkTemplate(JSZip, bytes) {
    let zip; try { zip = await JSZip.loadAsync(bytes); } catch (e) { return 'Das ist keine gültige Excel-Datei (.xlsx).'; }
    if (!zip.file('xl/workbook.xml')) return 'Das ist keine gültige Excel-Datei (.xlsx).';
    const p = await sheetPaths(zip), need = ['Lead', 'Feiertage'].concat(MONTHS);
    const miss = need.filter(n => !p[n] || !zip.file(p[n]));
    return miss.length ? 'In der Datei fehlen Blätter: ' + miss.join(', ') + '. Bitte die Arbeitszeit-Vorlage wählen.' : '';
  }

  async function buildXlsx(JSZip, templateBytes, days, settings, year) {
    const zip = await JSZip.loadAsync(templateBytes);
    const names = await sheetPaths(zip);
    const order = ['Lead'].concat(MONTHS, ['Feiertage']); // Index 1 = Lead, 2..13 = Monate, 14 = Feiertage
    const path = i => { const p = names[order[i - 1]]; if (!p) throw new Error('Blatt „' + order[i - 1] + '“ fehlt in der Vorlage'); return p; };
    const get = async i => zip.file(path(i)).async('string');
    // Lead
    let x = await get(1);
    x = setCell(x, 'B3', settings.name || '');
    x = setCell(x, 'G3', numOrStr(settings.persNr));
    x = setCell(x, 'K3', numOrStr(settings.kst));
    x = setCell(x, 'D5', +year);
    for (let i = 0; i < 7; i++) x = setCell(x, 'D' + (7 + i), +(settings.soll[i] || 0));
    x = setCell(x, 'H7', +(settings.urlaub || 0));
    x = setCell(x, 'H9', +(settings.uebertrag || 0));
    zip.file(path(1), x);
    // Monate (Blatt 2 = Januar … 13 = Dezember; Tag d steht in Zeile 6 + d)
    const T = min => min / 1440;
    for (let m = 1; m <= 12; m++) {
      x = await get(m + 1);
      x = setCell(x, 'Q3', numOrStr(settings.kst));
      for (let d = 1; d <= daysInMonth(year, m); d++) {
        const date = year + '-' + pad(m) + '-' + pad(d), r = 6 + d;
        const a = analyzeDay(days[date] || { date, blocks: [] }, settings);
        // Bei Kürzel keine Zeiten schreiben: die Tabelle ignoriert sie dann und rechnet sonst ""-0 = #WERT!
        const s = a.code ? [] : a.slots, cols = [['D', 'E', 'F'], ['G', 'H', 'I'], ['J', 'K', 'L']];
        x = setCell(x, 'C' + r, a.code || null);
        cols.forEach(([v, b, p], i) => {
          x = setCell(x, v + r, s[i] ? T(s[i].von) : null);
          x = setCell(x, b + r, s[i] ? T(s[i].bis) : null);
          x = setCell(x, p + r, s[i] ? T(s[i].pause) : null);
        });
        x = setCell(x, 'M' + r, remarkOf(a, settings) || null);
      }
      zip.file(path(m + 1), x);
    }
    // Feiertage für das gewählte Jahr (bewegliche Feiertage stimmen in der Vorlage nur für 2027)
    x = await get(14);
    holidays(year).list.forEach((h, i) => { x = setCell(x, 'A' + (2 + i), h.day); x = setCell(x, 'B' + (2 + i), h.month); });
    zip.file(path(14), x);
    // Excel soll beim Öffnen alles neu berechnen
    let wb = await zip.file('xl/workbook.xml').async('string');
    wb = wb.replace(/<calcPr([^>]*?)\/>/, (all, attrs) => '<calcPr' + attrs.replace(/\sfullCalcOnLoad="[^"]*"/, '') + ' fullCalcOnLoad="1"/>');
    zip.file('xl/workbook.xml', wb);
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // CSV mit Tätigkeiten pro Tag (Semikolon, Dezimalkomma – passt zu deutschem Excel)
  function catCsv(days, y, m, settings) {
    const sum = monthSummary(days, y, m, settings);
    const cats = (settings.cats || []);
    const h = ms => (ms / 3600000).toFixed(2).replace('.', ',');
    const q = s => '"' + String(s).replace(/"/g, '""') + '"';
    const head = ['Datum', 'Tag', 'Kürzel', 'Netto (h)', 'Saldo (h)'].concat(cats.map(c => c.name), ['Ohne Tätigkeit', 'Bemerkung']);
    const lines = [head.map(q).join(';')];
    const tot = {};
    sum.rows.forEach(a => {
      const any = a.slots.length || a.code || a.note;
      if (!any) return;
      lines.push([a.date, WD[a.wd], a.code, h(a.netMin * MIN), a.saldo.toFixed(2).replace('.', ',')]
        .concat(cats.map(c => h(a.cats[c.id] || 0)), [h(a.cats[''] || 0), a.note]).map(q).join(';'));
    });
    lines.push(['Summe', '', '', h(sum.net * MIN), sum.saldo.toFixed(2).replace('.', ',')]
      .concat(cats.map(c => h(sum.cats[c.id] || 0)), [h(sum.cats[''] || 0), '']).map(q).join(';'));
    return '\ufeff' + lines.join('\r\n') + '\r\n';
  }

  // Abwesenheit über einen Zeitraum: nur Arbeitstage (Soll > 0, kein Feiertag) bekommen das Kürzel
  function rangeDates(from, to, settings, onlyWorkdays) {
    const out = []; let d = parseYmd(from); const end = parseYmd(to);
    while (d <= end) { const s = ymd(d); if (!onlyWorkdays || isWorkday(s, settings)) out.push(s); d.setDate(d.getDate() + 1); }
    return out;
  }

  const api = { CODES, CODE_NAMES, MONTHS, WD, pad, ymd, parseYmd, dayStartMs, nextMidnight, weekdayIdx, daysInMonth, roundX, fmtHM, fmtH,
    easter, holidays, holidayName, sollOf, isWorkday, splitBlock, sessionsOf, slotsOf, analyzeDay, monthSummary, yearSaldo, vacationUsed,
    remarkOf, setCell, sheetPaths, checkTemplate, buildXlsx, catCsv, rangeDates };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AZ = api;
})(typeof self !== 'undefined' ? self : this);
