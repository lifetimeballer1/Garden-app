/* Garden AI — season archive + rotation memory (pure logic).
 *
 * One additive contract: enhancements.seasons = [snapshot, ...], where a
 * snapshot is a frozen record of a wrapped-up year:
 *
 *   { year, wrappedAt,
 *     beds: [{ bedId, bedName, crops: [{ name, variety, family, planted,
 *              firstHarvest, harvestTotal, harvestUnit, harvestTotals,
 *              verdict }] }],
 *     verdicts: { "<variety>": "great" | "ok" | "skip" } }
 *
 * Snapshots, not references: bed and crop names are copied at wrap-up so the
 * archive stays true even if beds or plants are later renamed or deleted.
 * Family is resolved at wrap-up via the seed kit (GV6.family) where the crop
 * matches a kit variety; unmatched (custom) crops store family "" — honest
 * unknown, never guessed — and never trigger a rotation warning.
 *
 * Pure and dependency-free so it can be unit-tested in Node. The kit is
 * passed in ({ flat, family }) rather than read from a global.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GardenSeasons = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERDICTS = ['great', 'ok', 'skip'];

  /* Plain words for the kit's family ids, for warning sentences. Unknown ids
   * fall back to the id itself rather than an invented label. */
  var FAMILY_LABELS = {
    nightshade: 'Nightshades',
    brassica: 'Brassicas',
    leafy: 'Greens & salads',
    root: 'Roots & alliums',
    legume: 'Peas, beans & okra',
    cucurbit: 'Squash, melons & cucumbers',
    grass: 'Corn',
    herb: 'Herbs',
    other: 'Other'
  };

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? '' : String(v).trim(); }
  function normName(v) { return str(v).toLowerCase().replace(/\s+/g, ' '); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }

  function familyLabel(family) {
    var f = str(family);
    return FAMILY_LABELS[f] || f;
  }

  function validVerdict(v) {
    var s = str(v).toLowerCase();
    return VERDICTS.indexOf(s) >= 0 ? s : '';
  }

  /* Normalize a verdicts map: keep the gardener's variety spelling as the
   * key, drop anything that is not great/ok/skip. */
  function normalizeVerdicts(input) {
    var out = {};
    if (!isObj(input)) return out;
    Object.keys(input).forEach(function (key) {
      var name = str(key), verdict = validVerdict(input[key]);
      if (name && verdict) out[name] = verdict;
    });
    return out;
  }

  function verdictInMap(verdicts, variety) {
    var wanted = normName(variety);
    if (!wanted || !isObj(verdicts)) return '';
    var keys = Object.keys(verdicts);
    for (var i = 0; i < keys.length; i++) {
      if (normName(keys[i]) === wanted) return validVerdict(verdicts[keys[i]]);
    }
    return '';
  }

  /* ---- family resolution -------------------------------------------------
   * A crop matches the kit by, in order: an explicit kit key (plotKey/key),
   * a plant id minted from a kit key (v6-<key>-<stamp>), an exact variety
   * name, or an exact common-crop name that belongs to exactly one family.
   * Anything else is a custom crop: family "" (unknown), never guessed from
   * a substring — "Grandma's mystery squash" is not a cucurbit until the
   * gardener says so. */
  function kitFlat(kit) {
    if (Array.isArray(kit)) return kit;
    return kit && Array.isArray(kit.flat) ? kit.flat : [];
  }
  function familyOfKey(kit, key) {
    if (!key) return '';
    if (kit && typeof kit.family === 'function') return str(kit.family(key));
    var flat = kitFlat(kit);
    for (var i = 0; i < flat.length; i++) {
      if (flat[i] && flat[i].k === key) return str(flat[i].fam);
    }
    return '';
  }
  function resolveFamily(crop, kit) {
    var flat = kitFlat(kit);
    if (!flat.length && !(kit && typeof kit.family === 'function')) return '';
    var c = isObj(crop) ? crop : { name: crop };
    var key = str(c.plotKey || c.key || c.k);
    if (key) {
      var byKey = familyOfKey(kit, key);
      if (byKey) return byKey;
    }
    var id = str(c.id);
    if (id.indexOf('v6-') === 0) {
      /* Longest kit key that prefixes the id wins, so keys containing
       * hyphens (tom-brandywine) are not cut short. */
      var best = '';
      flat.forEach(function (x) {
        if (x && x.k && id.indexOf('v6-' + x.k + '-') === 0 && x.k.length > best.length) best = x.k;
      });
      if (best) {
        var byId = familyOfKey(kit, best);
        if (byId) return byId;
      }
    }
    var name = normName(c.variety || c.name);
    if (!name) return '';
    var i, x;
    for (i = 0; i < flat.length; i++) {
      x = flat[i];
      if (x && normName(x.n) === name) return familyOfKey(kit, x.k);
    }
    var families = [];
    for (i = 0; i < flat.length; i++) {
      x = flat[i];
      if (x && normName(x.c) === name) {
        var fam = familyOfKey(kit, x.k);
        if (fam && families.indexOf(fam) < 0) families.push(fam);
      }
    }
    return families.length === 1 ? families[0] : '';
  }

  /* The kit variety a crop matches, for snapshot naming. Returns the flat
   * entry or null; used only to label, never to invent a family. */
  function matchVariety(crop, kit) {
    var flat = kitFlat(kit);
    var c = isObj(crop) ? crop : { name: crop };
    var key = str(c.plotKey || c.key || c.k);
    var i;
    if (key) {
      for (i = 0; i < flat.length; i++) if (flat[i] && flat[i].k === key) return flat[i];
    }
    var name = normName(c.variety || c.name);
    if (name) {
      for (i = 0; i < flat.length; i++) {
        if (flat[i] && normName(flat[i].n) === name) return flat[i];
      }
    }
    return null;
  }

  /* ---- dates ------------------------------------------------------------- */
  function dateStr(v) {
    var s = str(v);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
  }
  function recordDate(record) {
    var d = dateStr(record && record.date);
    if (d) return d;
    var ts = Number(record && record.ts);
    if (Number.isFinite(ts) && ts > 0) {
      var when = new Date(ts);
      if (!isNaN(when.getTime())) {
        return when.getFullYear() + '-' + String(when.getMonth() + 1).padStart(2, '0') +
          '-' + String(when.getDate()).padStart(2, '0');
      }
    }
    return '';
  }
  function yearOfDate(d) { return d ? Number(d.slice(0, 4)) : null; }

  /* Which season a wrap-up on this date archives: January wraps the year
   * just ended; every other month wraps the current year. */
  function wrapYearFor(date) {
    var d = date instanceof Date ? date : new Date(date == null ? Date.now() : date);
    if (isNaN(d.getTime())) d = new Date();
    return d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear();
  }

  /* ---- snapshot building ---------------------------------------------------
   * Inputs are the live stores (plants, soil beds, harvest log) plus the
   * gardener's verdicts. Output is a snapshot; inputs are never mutated and
   * plants are never deleted — archiving is a record, not a reset.
   *
   * - Planned plants (next season's plan) and plants dated after the wrap
   *   year are left out; everything else that grew counts.
   * - Harvest totals come from structured log entries in the wrap year.
   *   Different units are kept separate (harvestTotals); harvestTotal /
   *   harvestUnit are filled only when a single unit makes them honest.
   * - A "Whole garden" harvest is attributed to a bed only when that crop
   *   grew in exactly one bed; otherwise it stays under Whole garden.
   * - Crops known only from the harvest log (plant since deleted) still
   *   appear, so the record does not lose them. */
  function buildSnapshot(input) {
    var o = isObj(input) ? input : {};
    var year = Number(o.year) || wrapYearFor(o.now);
    var wrappedAt = dateStr(o.wrappedAt) || recordDate({ ts: o.now == null ? Date.now() : o.now });
    var verdicts = normalizeVerdicts(o.verdicts);
    var bedsIn = arr(o.beds).filter(isObj);
    var bedById = {}, bedByName = {};
    bedsIn.forEach(function (b) {
      if (b.id != null && b.id !== '') bedById[String(b.id)] = b;
      if (str(b.name)) bedByName[normName(b.name)] = b;
    });

    var bedMap = {}; /* key -> { bedId, bedName, crops: { normName -> crop } } */
    function bedEntry(bedId, bedName) {
      var key = bedId ? 'id:' + bedId : 'name:' + normName(bedName);
      if (!bedMap[key]) {
        bedMap[key] = { bedId: bedId || '', bedName: bedName || 'Whole garden', crops: {} };
      }
      return bedMap[key];
    }
    function cropEntry(bed, name, variety) {
      var key = normName(variety || name);
      if (!bed.crops[key]) {
        bed.crops[key] = {
          name: name || variety || 'Crop not named',
          variety: variety || name || '',
          family: '',
          planted: '',
          firstHarvest: '',
          harvestTotals: [],
          verdict: '',
          _totals: {}
        };
      }
      return bed.crops[key];
    }

    arr(o.plants).filter(isObj).forEach(function (p) {
      if (/^planned$/i.test(str(p.stage))) return;
      var planted = dateStr(p.plantedDate);
      if (planted && yearOfDate(planted) > year) return;
      var name = str(p.name);
      if (!name) return;
      var bed = null;
      if (p.plotBedId != null && p.plotBedId !== '') bed = bedById[String(p.plotBedId)] || null;
      if (!bed && str(p.plotBed)) bed = bedByName[normName(p.plotBed)] || null;
      var bedId = bed ? String(bed.id == null ? '' : bed.id) : str(p.plotBedId);
      var bedName = bed ? str(bed.name) : (str(p.plotBed) || 'Whole garden');
      var entry = bedEntry(bedId, bedName);
      var matched = matchVariety(p, o.kit);
      var variety = matched ? str(matched.n) : name;
      var crop = cropEntry(entry, name, variety);
      if (!crop.family) crop.family = resolveFamily(p, o.kit);
      if (planted && (!crop.planted || planted < crop.planted)) crop.planted = planted;
    });

    /* Where each crop grew, for whole-garden harvest attribution. */
    var cropBeds = {};
    Object.keys(bedMap).forEach(function (key) {
      Object.keys(bedMap[key].crops).forEach(function (cropKey) {
        (cropBeds[cropKey] = cropBeds[cropKey] || []).push(bedMap[key]);
      });
    });

    arr(o.harvest).filter(isObj).forEach(function (h) {
      var date = recordDate(h);
      if (!date || yearOfDate(date) !== year) return;
      var cropName = str(h.crop || h.a);
      if (!cropName) return;
      var bedName = str(h.bed) || 'Whole garden';
      var bed = null;
      if (normName(bedName) === 'whole garden') {
        var grown = cropBeds[normName(cropName)] || [];
        bed = grown.length === 1 ? grown[0] : bedEntry('', 'Whole garden');
      } else {
        var known = bedByName[normName(bedName)];
        bed = bedEntry(known ? String(known.id == null ? '' : known.id) : '', known ? str(known.name) : bedName);
      }
      var matched = matchVariety({ name: cropName }, o.kit);
      var crop = cropEntry(bed, cropName, matched ? str(matched.n) : cropName);
      if (!crop.family) crop.family = resolveFamily({ name: cropName }, o.kit);
      if (!crop.firstHarvest || date < crop.firstHarvest) crop.firstHarvest = date;
      var amount = Number(h.amount), unit = str(h.unit);
      if (Number.isFinite(amount) && amount > 0 && unit) {
        crop._totals[unit] = (crop._totals[unit] || 0) + amount;
      }
    });

    var beds = Object.keys(bedMap).map(function (key) {
      var bed = bedMap[key];
      var crops = Object.keys(bed.crops).map(function (cropKey) {
        var crop = bed.crops[cropKey];
        var units = Object.keys(crop._totals).sort();
        var totals = units.map(function (unit) {
          return { amount: Math.round(crop._totals[unit] * 1000) / 1000, unit: unit };
        });
        return {
          name: crop.name,
          variety: crop.variety,
          family: crop.family || '',
          planted: crop.planted || '',
          firstHarvest: crop.firstHarvest || '',
          harvestTotal: totals.length === 1 ? totals[0].amount : null,
          harvestUnit: totals.length === 1 ? totals[0].unit : '',
          harvestTotals: totals,
          verdict: verdictInMap(verdicts, crop.variety) || verdictInMap(verdicts, crop.name)
        };
      }).sort(function (a, b) { return a.variety.localeCompare(b.variety); });
      return { bedId: bed.bedId, bedName: bed.bedName, crops: crops };
    }).filter(function (bed) { return bed.crops.length; })
      .sort(function (a, b) {
        var aw = normName(a.bedName) === 'whole garden', bw = normName(b.bedName) === 'whole garden';
        if (aw !== bw) return aw ? 1 : -1;
        return a.bedName.localeCompare(b.bedName);
      });

    return { year: year, wrappedAt: wrappedAt, beds: beds, verdicts: verdicts };
  }

  /* ---- stored seasons ------------------------------------------------------ */
  function normalizeSeason(input) {
    if (!isObj(input)) return null;
    var year = Number(input.year);
    if (!Number.isInteger(year) || year < 1900 || year > 2200) return null;
    var beds = arr(input.beds).filter(isObj).map(function (bed) {
      return {
        bedId: bed.bedId == null ? '' : String(bed.bedId),
        bedName: str(bed.bedName) || 'Whole garden',
        crops: arr(bed.crops).filter(isObj).map(function (crop) {
          var totals = arr(crop.harvestTotals).filter(isObj).map(function (t) {
            return { amount: Number(t.amount), unit: str(t.unit) };
          }).filter(function (t) { return Number.isFinite(t.amount) && t.unit; });
          var total = crop.harvestTotal == null ? null : Number(crop.harvestTotal);
          return {
            name: str(crop.name) || str(crop.variety) || 'Crop not named',
            variety: str(crop.variety) || str(crop.name),
            family: str(crop.family),
            planted: dateStr(crop.planted),
            firstHarvest: dateStr(crop.firstHarvest),
            harvestTotal: Number.isFinite(total) ? total : null,
            harvestUnit: str(crop.harvestUnit),
            harvestTotals: totals,
            verdict: validVerdict(crop.verdict)
          };
        })
      };
    });
    return {
      year: year,
      wrappedAt: dateStr(input.wrappedAt),
      beds: beds,
      verdicts: normalizeVerdicts(input.verdicts)
    };
  }

  /* Clean a stored/imported seasons list. Absent or malformed input is an
   * empty archive, never an error — old backups simply have no seasons. */
  function normalizeSeasons(input) {
    var byYear = {};
    arr(input).forEach(function (season) {
      var clean = normalizeSeason(season);
      if (clean) byYear[clean.year] = clean;
    });
    return Object.keys(byYear).map(function (y) { return byYear[y]; })
      .sort(function (a, b) { return a.year - b.year; });
  }

  /* Add or replace one year's snapshot (re-wrapping a year updates it
   * instead of duplicating it). Input is not mutated. */
  function upsertSeason(seasons, snapshot) {
    var clean = normalizeSeason(snapshot);
    var list = normalizeSeasons(seasons).filter(function (s) {
      return !clean || s.year !== clean.year;
    });
    if (clean) list.push(clean);
    return list.sort(function (a, b) { return a.year - b.year; });
  }

  function seasonForYear(seasons, year) {
    var list = normalizeSeasons(seasons);
    for (var i = 0; i < list.length; i++) if (list[i].year === Number(year)) return list[i];
    return null;
  }

  /* The most recent archived season, optionally only those before a year
   * (planning 2027 looks back at 2026 and earlier, not at 2027 itself). */
  function latestSeason(seasons, beforeYear) {
    var list = normalizeSeasons(seasons).filter(function (s) {
      return beforeYear == null || s.year < Number(beforeYear);
    });
    return list.length ? list[list.length - 1] : null;
  }

  /* ---- rotation warning ------------------------------------------------------
   * Warn-only: if the chosen crop's family grew in that bed in the most
   * recent archived season, say so plainly. Unknown family ("") and beds
   * that cannot be matched never warn. */
  function bedMatches(archived, bedId, bedName) {
    if (bedId && archived.bedId) return String(archived.bedId) === String(bedId);
    if (bedName && archived.bedName) return normName(archived.bedName) === normName(bedName);
    return false;
  }

  function rotationWarning(seasons, query) {
    var q = isObj(query) ? query : {};
    var family = str(q.family);
    if (!family) return null;
    var season = latestSeason(seasons, q.year);
    if (!season) return null;
    for (var i = 0; i < season.beds.length; i++) {
      var bed = season.beds[i];
      if (!bedMatches(bed, q.bedId, q.bedName)) continue;
      var crops = bed.crops.filter(function (c) { return c.family === family; })
        .map(function (c) { return c.variety || c.name; });
      if (!crops.length) return null;
      return {
        family: family,
        familyLabel: familyLabel(family),
        bedId: bed.bedId,
        bedName: bed.bedName,
        year: season.year,
        crops: crops,
        message: familyLabel(family) + ' grew in ' + bed.bedName + ' in ' + season.year +
          ' — repeating the same family in the same bed invites disease. Another bed?'
      };
    }
    return null;
  }

  /* Every bed where a family grew in the most recent archived season, for
   * add-plant surfaces that have not chosen a bed yet. */
  function rotationBeds(seasons, family, year) {
    var fam = str(family);
    if (!fam) return [];
    var season = latestSeason(seasons, year);
    if (!season) return [];
    return season.beds.filter(function (bed) {
      return bed.crops.some(function (c) { return c.family === fam; });
    }).map(function (bed) {
      return { bedId: bed.bedId, bedName: bed.bedName, year: season.year, family: fam };
    });
  }

  /* ---- verdicts -------------------------------------------------------------- */
  /* The most recent verdict for a variety, from the verdicts map or the
   * per-crop record. Null when the gardener never judged it. */
  function verdictFor(seasons, variety) {
    var wanted = normName(variety);
    if (!wanted) return null;
    var list = normalizeSeasons(seasons);
    for (var i = list.length - 1; i >= 0; i--) {
      var season = list[i];
      var verdict = verdictInMap(season.verdicts, variety);
      if (!verdict) {
        for (var b = 0; b < season.beds.length && !verdict; b++) {
          for (var c = 0; c < season.beds[b].crops.length; c++) {
            var crop = season.beds[b].crops[c];
            if (normName(crop.variety) === wanted || normName(crop.name) === wanted) {
              verdict = validVerdict(crop.verdict);
              if (verdict) break;
            }
          }
        }
      }
      if (verdict) return { verdict: verdict, year: season.year, variety: str(variety) };
    }
    return null;
  }

  function verdictLabel(found) {
    if (!found || !validVerdict(found.verdict)) return '';
    if (found.verdict === 'great') return '★ great in ' + found.year;
    if (found.verdict === 'skip') return 'skipped after ' + found.year;
    return 'ok in ' + found.year;
  }

  /* ---- wrap-up prompt ----------------------------------------------------------
   * The dismissible Nov–Jan Today card: only when the feature is on, the
   * basics preset is not in use, the season is not archived yet, the card
   * was not dismissed for that season, and there is something to wrap up. */
  function shouldPrompt(input) {
    var o = isObj(input) ? input : {};
    if (o.featureOn === false) return false;
    if (o.preset === 'basics') return false;
    var now = o.now instanceof Date ? o.now : new Date(o.now == null ? Date.now() : o.now);
    if (isNaN(now.getTime())) return false;
    var month = now.getMonth() + 1;
    if (month !== 11 && month !== 12 && month !== 1) return false;
    var year = wrapYearFor(now);
    if (Number(o.dismissedYear) === year) return false;
    if (seasonForYear(o.seasons, year)) return false;
    var hasPlants = arr(o.plants).some(function (p) {
      return isObj(p) && str(p.name) && !/^planned$/i.test(str(p.stage));
    });
    var hasHarvest = arr(o.harvest).some(function (h) {
      return isObj(h) && yearOfDate(recordDate(h)) === year;
    });
    return hasPlants || hasHarvest;
  }

  return {
    verdicts: VERDICTS.slice(),
    familyLabel: familyLabel,
    validVerdict: validVerdict,
    normalizeVerdicts: normalizeVerdicts,
    resolveFamily: resolveFamily,
    matchVariety: matchVariety,
    wrapYearFor: wrapYearFor,
    buildSnapshot: buildSnapshot,
    normalizeSeason: normalizeSeason,
    normalizeSeasons: normalizeSeasons,
    upsertSeason: upsertSeason,
    seasonForYear: seasonForYear,
    latestSeason: latestSeason,
    rotationWarning: rotationWarning,
    rotationBeds: rotationBeds,
    verdictFor: verdictFor,
    verdictLabel: verdictLabel,
    shouldPrompt: shouldPrompt,
    _clone: clone
  };
});
