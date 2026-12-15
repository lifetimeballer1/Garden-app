// garden-calendar.js
// Calendar (.ics) + print season-plan shaping, and seed-inventory linkage:
// does the gardener already own seeds for a variety they are planning?
// Pure and dependency-free. Export-only: no storage keys are read or
// written here, and no record format changes. Dates the app only estimates
// (frost, target harvest, planned sowing) are labelled as estimates in
// every string this module produces.
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GardenCalendar = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? '' : String(v); }

  /* ---------- dates ---------- */
  // Strict YYYY-MM-DD with a real calendar day (2026-02-30 is not a date).
  function isValidISODate(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(v));
    if (!m) return false;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
    var t = new Date(Date.UTC(y, mo - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
  }
  function addDaysISO(iso, n) {
    if (!isValidISODate(iso)) return null;
    var p = iso.split('-').map(Number);
    var t = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
    return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0') +
      '-' + String(t.getUTCDate()).padStart(2, '0');
  }
  function todayISO(now) {
    var d = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
      '-' + String(d.getDate()).padStart(2, '0');
  }
  // Next occurrence of an MM-DD frost date on or after todayISOValue.
  function nextMD(md, today) {
    var m = /^(\d{2})-(\d{2})$/.exec(str(md));
    if (!m || !isValidISODate(today)) return null;
    var y = Number(today.slice(0, 4));
    var candidate = y + '-' + m[1] + '-' + m[2];
    if (!isValidISODate(candidate)) return null;
    return candidate >= today ? candidate : (y + 1) + '-' + m[1] + '-' + m[2];
  }

  /* ---------- RFC 5545 text ---------- */
  // TEXT escaping (RFC 5545 §3.3.11): backslash first, then ; , and newlines.
  function escapeText(v) {
    return str(v).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,')
      .replace(/\r\n|\r|\n/g, '\\n');
  }
  function utf8Len(cp) { return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4; }
  // Fold a content line to at most 75 octets per physical line (§3.1),
  // continuation lines start with one space. Never splits a character.
  function foldLine(line) {
    var out = [], cur = '', bytes = 0, limit = 75;
    var chars = Array.from(str(line));
    for (var i = 0; i < chars.length; i++) {
      var b = utf8Len(chars[i].codePointAt(0));
      if (bytes + b > limit) {
        out.push(cur);
        cur = ' ' + chars[i];
        bytes = 1 + b;
        limit = 75;
      } else {
        cur += chars[i];
        bytes += b;
      }
    }
    out.push(cur);
    return out.join('\r\n');
  }
  function stampUTC(now) {
    var d = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
    if (isNaN(d.getTime())) d = new Date();
    function p(n) { return String(n).padStart(2, '0'); }
    return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + 'T' +
      p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + 'Z';
  }
  function uidPart(v) {
    var s = str(v).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s || 'crop';
  }

  /* ---------- events from the garden plan ---------- */
  // plants: host plant records ({id,name,stage,plotBed,plantedDate,harvestDate}).
  // opts: { today: 'YYYY-MM-DD', frost: {last:'MM-DD', first:'MM-DD',
  //         lastIsOverride, firstIsOverride} }
  // Returns { events, undated } — undated counts crops left out because
  // neither date is recorded; the caller says so instead of guessing.
  function plantsToEvents(plants, opts) {
    var o = opts || {};
    var today = isValidISODate(o.today) ? o.today : todayISO(o.now);
    var events = [], undated = 0;
    arr(plants).forEach(function (p) {
      if (!p || typeof p !== 'object' || !str(p.name).trim()) return;
      var name = str(p.name).trim();
      var planned = /^planned$/i.test(str(p.stage).trim());
      var bed = str(p.plotBed).trim();
      var where = bed ? ' in ' + bed : '';
      var dated = false;
      if (isValidISODate(p.plantedDate)) {
        dated = true;
        var upcoming = planned || p.plantedDate >= today;
        events.push({
          uid: 'garden-ai-' + uidPart(p.id || name) + '-sow-' + p.plantedDate + '@garden-ai.local',
          date: p.plantedDate,
          summary: (upcoming ? 'Sow / plant ' : 'Sown / planted: ') + name + where,
          description: upcoming
            ? 'Planned sowing/planting date from your garden plan (estimate). ' +
              'Weather and soil decide the real day; edit the date on the crop in Garden AI.'
            : 'Recorded sowing/planting date from your garden plan.'
        });
      }
      if (isValidISODate(p.harvestDate)) {
        dated = true;
        events.push({
          uid: 'garden-ai-' + uidPart(p.id || name) + '-harvest-' + p.harvestDate + '@garden-ai.local',
          date: p.harvestDate,
          summary: 'Harvest window opens (estimate): ' + name + where,
          description: 'Target first harvest from your garden plan (estimate). ' +
            'Days-to-maturity ranges move with weather, so check the crop itself, ' +
            'not just the calendar.'
        });
      }
      if (!dated) undated++;
    });
    var frost = o.frost || {};
    [['last', 'Last spring frost', frost.lastIsOverride],
     ['first', 'First fall frost', frost.firstIsOverride]].forEach(function (f) {
      var date = nextMD(frost[f[0]], today);
      if (!date) return;
      events.push({
        uid: 'garden-ai-frost-' + f[0] + '-' + date + '@garden-ai.local',
        date: date,
        summary: f[1] + (f[2] ? ' (your date)' : ' (estimate)'),
        description: f[2]
          ? 'The frost date you set for your garden in Garden AI. Your yard still decides.'
          : 'Zone-estimate frost date from Garden AI (estimate). ' +
            'Set your own frost dates in More > Settings if your yard differs.'
      });
    });
    events.sort(function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1
        : a.summary < b.summary ? -1 : a.summary > b.summary ? 1 : 0;
    });
    return { events: events, undated: undated };
  }

  // All-day VEVENTs: DTSTART;VALUE=DATE with DTEND the following day
  // (RFC 5545 non-inclusive end), so every calendar shows one day.
  function buildIcs(events, opts) {
    var o = opts || {};
    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Garden AI//Season Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:' + escapeText(o.calName || 'Garden AI season plan')
    ];
    var stamp = stampUTC(o.now);
    arr(events).forEach(function (e) {
      if (!e || !isValidISODate(e.date) || !str(e.summary).trim()) return;
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + (str(e.uid).replace(/[\r\n]+/g, ' ').trim() ||
        'garden-ai-' + uidPart(e.summary) + '-' + e.date + '@garden-ai.local'));
      lines.push('DTSTAMP:' + stamp);
      lines.push('DTSTART;VALUE=DATE:' + e.date.replace(/-/g, ''));
      lines.push('DTEND;VALUE=DATE:' + addDaysISO(e.date, 1).replace(/-/g, ''));
      lines.push('SUMMARY:' + escapeText(e.summary));
      if (str(e.description).trim()) lines.push('DESCRIPTION:' + escapeText(e.description));
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(foldLine).join('\r\n') + '\r\n';
  }

  /* ---------- print season plan rows ---------- */
  // One row per crop, soonest date first; undated crops last, shown as
  // not recorded rather than dropped.
  function seasonPlanRows(plants) {
    return arr(plants).filter(function (p) {
      return p && typeof p === 'object' && str(p.name).trim();
    }).map(function (p) {
      return {
        name: str(p.name).trim(),
        stage: str(p.stage).trim() || 'Not set',
        bed: str(p.plotBed).trim(),
        sowDate: isValidISODate(p.plantedDate) ? p.plantedDate : '',
        harvestDate: isValidISODate(p.harvestDate) ? p.harvestDate : ''
      };
    }).sort(function (a, b) {
      var ka = a.sowDate || a.harvestDate || '9999-12-31';
      var kb = b.sowDate || b.harvestDate || '9999-12-31';
      return ka < kb ? -1 : ka > kb ? 1 : a.name.localeCompare(b.name);
    });
  }

  /* ---------- seed-inventory linkage ---------- */
  function normalizeName(v) {
    return str(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function containsWords(haystack, needle) {
    return (' ' + haystack + ' ').indexOf(' ' + needle + ' ') >= 0;
  }
  // A quantity the gardener wrote as none/out. Free text otherwise stays
  // exactly as recorded; we never parse "1 packet" into a seed count.
  function qtyIsOut(qty) {
    var q = normalizeName(qty);
    return q === '0' || q === 'none' || q === 'out' || q === 'empty' ||
      q === 'used up' || q === 'gone' || /^0 (seeds|seed|packets|packet|left)$/.test(q);
  }
  function seedAgeYears(year, nowYear) {
    var y = Number(str(year).trim());
    if (!Number.isInteger(y) || y < 1950 || y > nowYear + 1) return null;
    return Math.max(0, nowYear - y);
  }
  function matchLabel(m) {
    var bits = [];
    if (str(m.qty).trim()) bits.push(str(m.qty).trim());
    if (m.ageYears !== null && m.ageYears !== undefined) {
      bits.push(m.ageYears === 0 ? 'this year\'s seed (' + m.year + ')'
        : m.ageYears + (m.ageYears === 1 ? ' year' : ' years') + ' old (' + m.year + ')');
    } else if (str(m.year).trim()) {
      bits.push('packet year ' + str(m.year).trim());
    }
    return bits.join(' · ');
  }

  // Status of seeds for one variety name against the inventory records
  // ({name, qty, year, notes}). Honest states:
  //   owned         a matching record with seed left (qty as recorded)
  //   out           a matching record the gardener marked none/out
  //   none-recorded inventory exists, but nothing matches this variety
  //   unknown       no inventory recorded at all (missing/empty), so we
  //                 cannot say whether seeds are owned — never "none"
  function seedStatusFor(name, seeds, opts) {
    var o = opts || {};
    var nowYear = Number.isInteger(o.nowYear) ? o.nowYear : new Date().getFullYear();
    var target = normalizeName(name);
    if (!Array.isArray(seeds) || !seeds.length || !target) {
      return {
        status: 'unknown', matches: [],
        label: 'Seed inventory not recorded — unknown whether you have ' +
          str(name).trim() + ' seeds. Record packets under More > Seeds.'
      };
    }
    var records = seeds.filter(function (s) {
      return s && typeof s === 'object' && normalizeName(s.name);
    });
    if (!records.length) {
      return {
        status: 'unknown', matches: [],
        label: 'Seed inventory not recorded — unknown whether you have ' +
          str(name).trim() + ' seeds. Record packets under More > Seeds.'
      };
    }
    var exact = records.filter(function (s) { return normalizeName(s.name) === target; });
    var pool = exact.length ? exact : records.filter(function (s) {
      var n = normalizeName(s.name);
      return n.length >= 3 && (containsWords(target, n) || containsWords(n, target));
    });
    if (!pool.length) {
      return {
        status: 'none-recorded', matches: [],
        label: 'No ' + str(name).trim() + ' seeds in your inventory (' +
          records.length + (records.length === 1 ? ' variety' : ' varieties') +
          ' recorded) — you may need to order or swap.'
      };
    }
    var matches = pool.map(function (s) {
      return {
        name: str(s.name).trim(), qty: str(s.qty).trim(), year: str(s.year).trim(),
        notes: str(s.notes).trim(), ageYears: seedAgeYears(s.year, nowYear),
        out: qtyIsOut(s.qty)
      };
    });
    var have = matches.filter(function (m) { return !m.out; });
    if (!have.length) {
      return {
        status: 'out', matches: matches,
        label: 'Your inventory records ' + matches[0].name + ' as out — time to reorder.'
      };
    }
    return {
      status: 'owned', matches: matches,
      label: 'You have seeds: ' + have.map(function (m) {
        var detail = matchLabel(m);
        return m.name + (detail ? ' (' + detail + ')' : '');
      }).join('; ') + '.'
    };
  }

  return {
    isValidISODate: isValidISODate,
    addDaysISO: addDaysISO,
    todayISO: todayISO,
    nextMD: nextMD,
    escapeText: escapeText,
    foldLine: foldLine,
    stampUTC: stampUTC,
    plantsToEvents: plantsToEvents,
    buildIcs: buildIcs,
    seasonPlanRows: seasonPlanRows,
    normalizeName: normalizeName,
    qtyIsOut: qtyIsOut,
    seedAgeYears: seedAgeYears,
    seedStatusFor: seedStatusFor
  };
});
