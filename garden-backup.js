// garden-backup.js
// Backup safety helpers: import preview counts, CSV export shaping, and
// when a gentle backup nudge is due. Pure and dependency-free.
// The backup format itself is unchanged (version 5 payload, three stores);
// settings.lastBackupAt / settings.backupNudgeDismissedAt are additive.
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GardenBackup = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  function arr(v) { return Array.isArray(v) ? v : []; }
  function obj(v) { return !!v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function count(v) { return arr(v).length; }

  // Counts per store for the import preview: what the file holds, in the
  // words a gardener would use. Missing sections count as null (the file
  // simply does not touch that store), never as zero.
  function summarize(payload) {
    var p = obj(payload);
    var garden = p.garden && typeof p.garden === 'object' ? p.garden : null;
    var enh = p.enhancements && typeof p.enhancements === 'object' ? p.enhancements
      : (p.toolkit && typeof p.toolkit === 'object' ? p.toolkit : null);
    var soil = p.soil && typeof p.soil === 'object' ? p.soil : null;
    return {
      exported: typeof p.exported === 'string' ? p.exported : null,
      garden: garden ? {
        plants: count(garden.plants),
        journal: count(garden.journal),
        rain: count(garden.rain),
        watering: count(garden.water),
        soilChecks: count(garden.soilChecks)
      } : null,
      enhancements: enh ? {
        harvest: count(enh.harvest),
        pests: count(enh.pests),
        seeds: count(enh.seeds),
        fertilizer: count(enh.fertilizer),
        amendments: count(enh.amendments),
        photos: count(enh.photos),
        seasons: count(enh.seasons)
      } : null,
      soil: soil ? {
        beds: count(soil.beds),
        tests: count(soil.tests),
        inputs: count(soil.inputs),
        compost: count(soil.compost),
        manure: count(soil.manure)
      } : null
    };
  }

  function totalRecords(summary) {
    var total = 0;
    ['garden', 'enhancements', 'soil'].forEach(function (k) {
      var section = summary && summary[k];
      if (!section) return;
      Object.keys(section).forEach(function (f) { total += section[f] || 0; });
    });
    return total;
  }

  // RFC 4180-ish escaping, plus a leading apostrophe guard so a note that
  // starts with = or + cannot become a spreadsheet formula. Spreadsheets
  // trim leading spaces/tabs before deciding a cell is a formula, so
  // " =2+2" and "\t@SUM(A1)" need the guard too; a plain number like
  // -2.5 or +3 is data, not a formula, and stays numeric.
  function csvCell(v) {
    var s = v == null ? '' : String(v);
    var trimmed = s.replace(/^[ \t\r\n]+/, '');
    if (/^[=+\-@|%]/.test(trimmed) && !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(trimmed)) {
      s = "'" + s;
    }
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csv(rows) {
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }

  function harvestCsv(records) {
    var rows = [['date', 'crop', 'bed', 'amount', 'unit', 'notes']];
    arr(records).slice().sort(function (a, b) {
      return String(a && a.date || '').localeCompare(String(b && b.date || ''));
    }).forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      rows.push([
        r.date || '',
        r.crop || r.a || '',
        r.bed || '',
        r.amount == null ? '' : r.amount,
        r.unit || '',
        r.notes || r.c || ''
      ]);
    });
    return csv(rows);
  }

  function journalCsv(records) {
    var rows = [['date', 'title', 'note']];
    arr(records).slice().sort(function (a, b) {
      return (Number(a && a.ts) || 0) - (Number(b && b.ts) || 0);
    }).forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      var d = Number(r.ts);
      rows.push([
        isFinite(d) && d > 0 ? new Date(d).toISOString().slice(0, 10) : (r.date || ''),
        r.title || '',
        r.text || r.note || ''
      ]);
    });
    return csv(rows);
  }

  var DAY = 86400000;
  function ageDays(ts, now) {
    var t = Number(ts);
    if (!isFinite(t) || t <= 0) return null;
    return Math.max(0, Math.floor(((now == null ? Date.now() : now) - t) / DAY));
  }

  // Gentle, seasonal: nudge only when there is something to lose, the last
  // backup is missing or over 90 days old, and the gardener has not
  // dismissed it in the last 30 days.
  function shouldNudge(opts) {
    var o = opts || {};
    if (!o.recordCount) return false;
    var dismissed = ageDays(o.dismissedAt, o.now);
    if (dismissed !== null && dismissed < 30) return false;
    var age = ageDays(o.lastBackupAt, o.now);
    return age === null || age > 90;
  }

  return {
    summarize: summarize,
    totalRecords: totalRecords,
    csvCell: csvCell,
    harvestCsv: harvestCsv,
    journalCsv: journalCsv,
    ageDays: ageDays,
    shouldNudge: shouldNudge
  };
});
