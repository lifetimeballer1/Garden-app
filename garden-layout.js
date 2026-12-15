/* Garden AI — auto-layout generator engine.
 *
 * The headline flow: the grower enters the seeds they have (packs, several
 * varieties of one crop) plus their garden size, taps Generate, and gets a
 * spaced, companion/antagonist-aware layout they can then customise. This
 * module is the pure engine behind that flow — no DOM, no storage, no writes.
 * The generator screen is a separate slice; it calls generate() (or
 * generateFromKit() in the browser) and renders placements / leftOut.
 *
 * It builds ON the existing planner rather than duplicating it:
 *  - Coordinates match garden-plot.js exactly: 12-inch cells, a slot is the
 *    one-inch point y*12+x inside the cell, centres at cell*12+slot+0.5, so a
 *    placement converts straight into a normal plant record
 *    (plotBedId/plotBed/plotCell/plotSlot/plotKey/plotSpacing).
 *  - The hard rules are garden-plot.js pairIssue's: centres at least the
 *    wider in-row spacing apart, and keep-apart (antagonist) pairs at least
 *    36 inches apart. A generated layout therefore shows no spacing or
 *    neighbour conflicts in the existing bed view. Interplanting is
 *    gap-filling inside those rules (a fast small crop beside a slow large
 *    one, harvested before the large crop needs the room), never a spacing
 *    violation dressed up as cleverness.
 *  - Variety data comes from the caller: in the browser that is the seed kit
 *    (GV6.flat + GV6.comp + GV6.rowOf); in tests it is injected. Spacing is
 *    the kit's `sp` (in-row) and ROWW between-row figure.
 *
 * What garden-plot.js arrangePlan could not do, and this adds: a testable
 * pure API, several beds (or one whole-garden size) allocated together,
 * seed-inventory quantities (plants wanted, seeds/packets on hand, caps),
 * suggested counts when only packs are known, and an honest left-out list —
 * every plant that did not fit is reported with a reason, never crammed in.
 *
 * Honest numbers: a variety with no spacing data is left out as unknown,
 * never assigned a guessed spacing. Missing companion data is labelled
 * unknown; the plant is still placed on spacing alone. A packet count with
 * no seeds-per-packet figure cannot become a plant count, so the count is
 * labelled suggested and quantityUnknown. Companion lists are the kit's
 * traditional pairings used as planning hints (see garden-seedkit.js for
 * what has actually been tested); spacing, light and rotation are the
 * reliable part.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GardenLayout = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CELL = 12;              /* one plot cell, inches (garden-plot.js) */
  var KEEP_APART_IN = 36;     /* antagonist distance (garden-plot.js pairIssue) */
  var MAX_PLACEMENTS = 4000;  /* safety bound; reported if it ever bites */

  /* Crop kinds. The kit's variety keys carry a kind prefix (tom-, pep-, …);
   * free-text names and companion labels ("Cabbage family", "Beans") are
   * normalised through the same hints garden-plot.js cropKind uses, plus
   * labels for crops the kit does not grow (fennel, potato, …) so a custom
   * entry still matches an avoid list. */
  var KEY_KINDS = {
    tom: 'tomato', pep: 'pepper', egg: 'eggplant', broc: 'brassica',
    caul: 'brassica', cab: 'brassica', kale: 'brassica', bokchoy: 'bokchoy',
    let: 'lettuce', spi: 'spinach', aru: 'arugula', chard: 'chard',
    cel: 'celery', car: 'carrot', bee: 'beet', tur: 'turnip', rad: 'radish',
    oni: 'onion', pea: 'pea', bean: 'bean', okr: 'okra', zuc: 'squash',
    cuc: 'cucumber', wat: 'melon', mel: 'melon', squ: 'wintersquash',
    pum: 'wintersquash', cor: 'corn', bas: 'basil', ore: 'oregano',
    thy: 'thyme', cil: 'cilantro'
  };
  var KIND_HINTS = [
    ['brussels', 'brassica'], ['cauliflower', 'brassica'], ['broccoli', 'brassica'],
    ['collard', 'brassica'], ['cabbage', 'brassica'], ['kohlrabi', 'brassica'],
    ['kale', 'brassica'], ['bok choy', 'bokchoy'], ['pak choi', 'bokchoy'],
    ['watermelon', 'melon'], ['pumpkin', 'wintersquash'], ['zucchini', 'squash'],
    ['butternut', 'wintersquash'], ['cucumber', 'cucumber'], ['eggplant', 'eggplant'],
    ['pepper', 'pepper'], ['tomato', 'tomato'], ['lettuce', 'lettuce'],
    ['spinach', 'spinach'], ['arugula', 'arugula'], ['chard', 'chard'],
    ['carrot', 'carrot'], ['radish', 'radish'], ['beet', 'beet'],
    ['turnip', 'turnip'], ['onion', 'onion'], ['leek', 'onion'],
    ['celery', 'celery'], ['okra', 'okra'], ['squash', 'squash'],
    ['melon', 'melon'], ['corn', 'corn'], ['basil', 'basil'],
    ['oregano', 'oregano'], ['thyme', 'thyme'], ['cilantro', 'cilantro'],
    ['pea', 'pea'], ['bean', 'bean'],
    ['fennel', 'fennel'], ['potato', 'potato'], ['marigold', 'marigold'],
    ['nasturtium', 'nasturtium'], ['strawberry', 'strawberry'],
    ['garlic', 'garlic'], ['sage', 'sage'], ['dill', 'dill'],
    ['parsley', 'parsley'], ['chives', 'chives'], ['parsnip', 'parsnip']
  ];
  /* Mature height by kind, inches — mirrors garden-plot.js KIND_HEIGHTS
   * (private there), used only to put tall crops toward the north edge. */
  var KIND_HEIGHTS = {
    tomato: 72, pepper: 30, eggplant: 36, brassica: 24, bokchoy: 12,
    lettuce: 8, spinach: 8, arugula: 6, chard: 14, celery: 20, carrot: 8,
    beet: 10, turnip: 10, radish: 6, onion: 18, pea: 60, bean: 72,
    okra: 60, squash: 18, cucumber: 72, melon: 12, wintersquash: 18,
    corn: 96, basil: 18, oregano: 20, thyme: 12, cilantro: 14
  };
  var BORDER_KINDS = ['squash', 'cucumber', 'melon', 'wintersquash'];

  function arr(v) { return Array.isArray(v) ? v : []; }
  function obj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function text(v) { return v == null ? '' : String(v).trim(); }
  function num(v) { var n = Number(v); return Number.isFinite(n) ? n : null; }
  function posNum(v) { var n = num(v); return n != null && n > 0 ? n : null; }
  function normName(v) {
    return text(v).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  /* Kind for a variety/entry/label, '' when nothing recognises it. An
   * explicit kind wins; then the key prefix; then the longest name hint. */
  function kindOf(v) {
    if (!v) return '';
    if (text(v.kind)) return text(v.kind).toLowerCase();
    var k = text(v.k || v.key);
    if (k) {
      var prefix = k.split('-')[0];
      if (KEY_KINDS[prefix]) return KEY_KINDS[prefix];
    }
    var name = text(v.c || v.crop || v.n || v.name).toLowerCase(), best = '', kind = '';
    KIND_HINTS.forEach(function (hint) {
      if (name.indexOf(hint[0]) >= 0 && hint[0].length > best.length) {
        best = hint[0]; kind = hint[1];
      }
    });
    return kind;
  }
  function labelKind(label) { return kindOf({ name: label }); }
  function kindSet(labels) {
    var out = {};
    arr(labels).forEach(function (label) {
      var kind = labelKind(label);
      if (kind) out[kind] = true;
    });
    return out;
  }

  /* Suggested plant count when the grower only knows they have a pack —
   * the same defaults the want-list uses when a variety is added
   * (garden-plot.js gv7AddWant). Always labelled suggested, never a claim
   * about how many seeds are in the pack. */
  function suggestedCount(sp) {
    return sp >= 24 ? 4 : sp >= 12 ? 6 : 12;
  }

  /* ---------- input normalisation ---------- */

  /* Beds accept the soil store's shape ({id,name,l,w} in feet, north edge)
   * and explicit widthFt/lengthFt/widthIn/lengthIn. A single `garden`
   * size becomes one bed. Candidate centres stay inside the bed's whole
   * 12-inch cells (the grid garden-plot.js draws), so no placement can
   * land in a cell the bed view does not have. */
  function normaliseBeds(input, problems) {
    var raw = arr(input.beds);
    if (!raw.length && obj(input.garden)) {
      raw = [Object.assign({ id: 'garden', name: 'Garden' }, input.garden)];
    }
    var beds = [];
    raw.forEach(function (b, i) {
      if (!obj(b)) { problems.push('Bed ' + (i + 1) + ' was not a bed record and was skipped.'); return; }
      var widthIn = posNum(b.widthIn) || (posNum(b.widthFt) || posNum(b.w)) * 12 || null;
      var lengthIn = posNum(b.lengthIn) || (posNum(b.lengthFt) || posNum(b.l)) * 12 || null;
      var name = text(b.name) || 'Bed ' + (i + 1);
      if (!widthIn || !lengthIn) {
        problems.push(name + ' has no usable size and was skipped — enter its length and width.');
        return;
      }
      var cols = Math.max(1, Math.round(widthIn / CELL));
      var rows = Math.max(1, Math.round(lengthIn / CELL));
      beds.push({
        id: text(b.id) || 'bed-' + (i + 1),
        name: name,
        widthIn: widthIn, lengthIn: lengthIn,
        cols: cols, rows: rows,
        /* Usable centre range: whole cells, never past the real edge. */
        maxX: Math.min(cols * CELL, widthIn),
        maxY: Math.min(rows * CELL, lengthIn),
        north: ['top', 'bottom', 'left', 'right'].indexOf(b.north) >= 0 ? b.north : 'top',
        previousFamilies: arr(b.previousFamilies).map(function (f) {
          return text(f).toLowerCase();
        }).filter(Boolean),
        existingRaw: arr(b.existing),
        placed: [], areaUsed: 0, grid: {}, points: {},
        kindCounts: {}, goodCounts: {}, avoidCounts: {}
      });
    });
    return beds;
  }

  /* Resolve one seed entry against the catalog. Exact key, then exact
   * variety name, then a crop name that matches exactly one variety. A crop
   * name matching several varieties is ambiguous — spacing differs between
   * them, so the engine refuses to pick one silently. */
  function resolveVariety(entry, catalog) {
    var inline = obj(entry.variety) ? entry.variety : null;
    var key = text(entry.k || entry.key || (inline && inline.k));
    if (key) {
      var byKey = catalog.filter(function (v) { return v && v.k === key; })[0];
      if (byKey) return { variety: byKey };
      if (inline) return { variety: inline };
      return { variety: null, unknownKey: key };
    }
    if (inline) return { variety: inline };
    var name = normName(entry.name || entry.n);
    if (!name) return { variety: null };
    var byName = catalog.filter(function (v) {
      return v && normName(v.n) === name;
    })[0];
    if (byName) return { variety: byName };
    var byCrop = catalog.filter(function (v) {
      return v && normName(v.c) === name;
    });
    if (byCrop.length === 1) return { variety: byCrop[0] };
    if (byCrop.length > 1) return { variety: null, ambiguous: byCrop };
    return { variety: null };
  }

  /* Quantity reading. Explicit plant counts: plants/want/count, or a bare
   * numeric qty. On-hand caps: have/available/seeds, or packets ×
   * seedsPerPacket when both are known. A free-text qty from the seed
   * inventory ("2 packets", "50 seeds", "3 plants") is parsed for what it
   * actually says; anything else stays unknown. */
  function readQuantity(entry) {
    var want = null, have = null, packets = null;
    ['plants', 'want', 'count'].forEach(function (field) {
      if (want == null && entry[field] != null) want = num(entry[field]);
    });
    ['have', 'available', 'seeds'].forEach(function (field) {
      if (have == null && entry[field] != null) have = num(entry[field]);
    });
    if (entry.packets != null) packets = num(entry.packets);
    if (entry.qty != null) {
      if (typeof entry.qty === 'number') { if (want == null) want = entry.qty; }
      else {
        var m = /(\d+(?:\.\d+)?)\s*(packets?|packs?|seeds?|plants?)?/i.exec(text(entry.qty));
        if (m) {
          var n = Number(m[1]), unit = (m[2] || '').toLowerCase();
          if (/packet|pack/.test(unit)) { if (packets == null) packets = n; }
          else if (/seed/.test(unit)) { if (have == null) have = n; }
          else if (want == null) want = n;
        }
      }
    }
    var perPacket = posNum(entry.seedsPerPacket);
    if (have == null && packets != null && perPacket) have = packets * perPacket;
    return {
      want: want == null ? null : Math.max(0, Math.floor(want)),
      have: have == null ? null : Math.max(0, Math.floor(have)),
      packets: packets == null ? null : Math.max(0, Math.floor(packets)),
      seedsPerPacket: perPacket
    };
  }

  function dtmRange(v, entry) {
    var d = (entry && entry.dtm) || (v && v.dtm);
    if (Array.isArray(d)) {
      var lo = num(d[0]), hi = num(d[1]);
      if (lo != null && hi != null) return [Math.min(lo, hi), Math.max(lo, hi)];
      if (lo != null) return [lo, lo];
      if (hi != null) return [hi, hi];
      return null;
    }
    var n = num(d);
    return n == null ? null : [n, n];
  }

  /* One normalised request per distinct variety. Duplicate entries for the
   * same variety (two packs bought separately) merge: wants, packets and
   * on-hand seeds add up. Different varieties of one crop stay distinct. */
  function normaliseSeeds(input, catalog, problems) {
    var requests = [], byIdentity = {};
    arr(input.seeds).forEach(function (entry, i) {
      if (!obj(entry)) { problems.push('Seed entry ' + (i + 1) + ' was not a record and was skipped.'); return; }
      var resolved = resolveVariety(entry, catalog);
      var v = resolved.variety;
      var name = text(entry.name || entry.n) || (v && text(v.n)) ||
        (resolved.unknownKey ? resolved.unknownKey : 'Seed ' + (i + 1));
      var identity = v && v.k ? 'k:' + v.k : 'n:' + normName(name);
      var q = readQuantity(entry);
      var existing = byIdentity[identity];
      if (existing) {
        existing.merged++;
        if (q.want != null) existing.want = (existing.want || 0) + q.want;
        if (q.have != null) existing.have = (existing.have || 0) + q.have;
        if (q.packets != null) existing.packets = (existing.packets || 0) + q.packets;
        return;
      }
      var comp = null;
      if (Array.isArray(entry.good) || Array.isArray(entry.avoid)) {
        comp = { good: arr(entry.good), avoid: arr(entry.avoid) };
      } else if (v && typeof input.compFor === 'function') {
        comp = input.compFor(v) || null;
      } else if (v && obj(v.comp)) {
        comp = v.comp;
      }
      var rowIn = posNum(entry.rowIn) || posNum(entry.row) ||
        (v && typeof input.rowFor === 'function' ? posNum(input.rowFor(v)) : null) ||
        (v ? posNum(v.rowIn) || posNum(v.row) : null);
      var req = {
        order: requests.length,
        entry: entry,
        variety: v,
        ambiguous: resolved.ambiguous || null,
        unknownKey: resolved.unknownKey || null,
        k: (v && v.k) || text(entry.k || entry.key) || null,
        name: (v && text(v.n)) || name,
        emoji: text(entry.emoji) || (v && text(v.e)) || '🌱',
        crop: text(entry.crop || entry.c) || (v && text(v.c)) || '',
        kind: kindOf(entry) || kindOf(v || {}),
        family: (text(entry.family) || (v && text(v.fam)) || '').toLowerCase(),
        /* Spacing: the entry may carry its own (custom variety); otherwise
         * the catalog variety's. Neither means unknown — never guessed. */
        sp: posNum(entry.sp) || posNum(entry.spacingIn) || (v ? posNum(v.sp) : null),
        rowIn: rowIn,
        comp: comp,
        goodKinds: comp ? kindSet(comp.good) : {},
        avoidKinds: comp ? kindSet(comp.avoid) : {},
        dtm: dtmRange(v, entry),
        heightIn: posNum(entry.heightIn) || (v && posNum(v.heightIn)) || null,
        want: q.want, have: q.have, packets: q.packets,
        seedsPerPacket: q.seedsPerPacket,
        bedId: text(entry.bedId) || null,
        merged: 0,
        placed: 0, target: 0, suggested: false, quantityUnknown: false,
        cappedBySeed: 0, lastBlock: null
      };
      if (!req.heightIn) req.heightIn = KIND_HEIGHTS[req.kind] || 18;
      byIdentity[identity] = req;
      requests.push(req);
    });
    return requests;
  }

  /* ---------- placement ---------- */

  /* Candidate centres for one variety in one bed: the variety's own slot
   * grid inside each 12-inch cell (as garden-plot.js gridSlots), plus the
   * mirrored points, so a large crop can also use the far side of a cell.
   * Every point is a legal plot slot. */
  function candidatePoints(bed, req) {
    var colsPerCell = Math.max(1, Math.floor(CELL / req.sp));
    var rowGap = req.rowIn || req.sp;
    var rowsPerCell = Math.max(1, Math.floor(CELL / rowGap));
    var xs = {}, ys = {};
    var cx, ry;
    for (cx = 0; cx < colsPerCell; cx++) {
      var sx = Math.round((cx * CELL) / colsPerCell);
      xs[sx] = true; xs[CELL - 1 - sx] = true;
    }
    for (ry = 0; ry < rowsPerCell; ry++) {
      var sy = Math.round((ry * CELL) / rowsPerCell);
      ys[sy] = true; ys[CELL - 1 - sy] = true;
    }
    var xList = Object.keys(xs).map(Number).sort(function (a, b) { return a - b; });
    var yList = Object.keys(ys).map(Number).sort(function (a, b) { return a - b; });
    var points = [];
    for (var r = 0; r < bed.rows; r++) {
      for (var c = 0; c < bed.cols; c++) {
        yList.forEach(function (sy2) {
          xList.forEach(function (sx2) {
            var x = c * CELL + sx2 + 0.5, y = r * CELL + sy2 + 0.5;
            if (x < bed.maxX && y < bed.maxY) {
              points.push({ x: x, y: y, cell: [c, r], slot: sy2 * CELL + sx2 });
            }
          });
        });
      }
    }
    /* Very large beds: thin deterministically so a whole-field layout
     * stays responsive; points remain legal plot slots. */
    if (points.length > 20000) {
      var step = Math.ceil(points.length / 20000), thinned = [];
      for (var i = 0; i < points.length; i += step) thinned.push(points[i]);
      return thinned;
    }
    return points;
  }

  /* Spatial hash per bed (36-inch buckets) so neighbour checks stay cheap
   * on a whole-garden layout. */
  function gridKey(x, y) {
    return Math.floor(x / KEEP_APART_IN) + ',' + Math.floor(y / KEEP_APART_IN);
  }
  function gridAdd(bed, plant) {
    var key = gridKey(plant.x, plant.y);
    (bed.grid[key] = bed.grid[key] || []).push(plant);
    bed.placed.push(plant);
    bed.points[plant.x + ',' + plant.y] = true;
    bed.areaUsed += plant.sp * plant.sp;
    if (plant.kind) bed.kindCounts[plant.kind] = (bed.kindCounts[plant.kind] || 0) + 1;
    Object.keys(plant.goodKinds || {}).forEach(function (kind) {
      bed.goodCounts[kind] = (bed.goodCounts[kind] || 0) + 1;
    });
    Object.keys(plant.avoidKinds || {}).forEach(function (kind) {
      bed.avoidCounts[kind] = (bed.avoidCounts[kind] || 0) + 1;
    });
  }
  function neighbours(bed, x, y, radius) {
    var out = [], span = Math.ceil(radius / KEEP_APART_IN);
    var bx = Math.floor(x / KEEP_APART_IN), by = Math.floor(y / KEEP_APART_IN);
    for (var i = bx - span; i <= bx + span; i++) {
      for (var j = by - span; j <= by + span; j++) {
        var bucket = bed.grid[i + ',' + j];
        if (bucket) out.push.apply(out, bucket);
      }
    }
    return out;
  }

  function northFrac(bed, x, y) {
    if (bed.north === 'bottom') return y / bed.maxY;
    if (bed.north === 'left') return 1 - x / bed.maxX;
    if (bed.north === 'right') return x / bed.maxX;
    return 1 - y / bed.maxY;
  }

  function isFast(req) {
    return req.dtm && req.dtm[1] <= 60 && req.sp <= 8;
  }
  function isSlow(plant) {
    return plant.dtm && plant.dtm[0] >= 60 && plant.sp >= 18;
  }

  /* Score one candidate, or return null when a hard rule rejects it.
   * Hard: spacing, antagonist distance, occupied point. Soft: companions
   * near, antagonists in another bed, same variety grouped, diversity,
   * tall-to-north, creeping crops to the border, interplant gap-filling,
   * rotation away from last season's family, and spreading across beds. */
  function scoreCandidate(bed, req, pt, options) {
    if (bed.points[pt.x + ',' + pt.y]) return null;
    var near = neighbours(bed, pt.x, pt.y, KEEP_APART_IN);
    var i, other, dx, dy, dist;
    for (i = 0; i < near.length; i++) {
      other = near[i];
      dx = pt.x - other.x; dy = pt.y - other.y;
      dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < Math.max(req.sp, other.sp) - 1e-9) return { blocked: 'spacing' };
      if (dist < options.keepApartIn &&
          (req.avoidKinds[other.kind] || (other.avoidKinds && other.avoidKinds[req.kind]))) {
        return { blocked: 'keep-apart' };
      }
    }
    var score = 0, companions = [], interplantWith = null;
    var goodNear = 0, sameVariety = 0;
    var kindsNear = {};
    near.forEach(function (plant) {
      var ddx = pt.x - plant.x, ddy = pt.y - plant.y;
      var d = Math.sqrt(ddx * ddx + ddy * ddy);
      /* Companions count as together just outside mature spacing, so a
       * basil 30-42" from a tomato (its spacing floor) still clusters. */
      if ((req.goodKinds[plant.kind] ||
          (plant.goodKinds && plant.goodKinds[req.kind])) &&
          d <= Math.max(req.sp, plant.sp) + 12) {
        goodNear++;
        if (companions.indexOf(plant.name) < 0) companions.push(plant.name);
      }
      if (plant.req === req && d <= Math.max(req.sp * 1.5, 18)) sameVariety++;
      if (d <= 24 && plant.kind && plant.kind !== req.kind) kindsNear[plant.kind] = true;
      if (options.interplant && isFast(req) && isSlow(plant) &&
          d <= plant.sp + 6 && !interplantWith) interplantWith = plant;
    });
    /* Bed-wide companion/antagonist presence from maintained counts, so
     * scoring never rescans every plant in the bed per candidate. */
    var goodTotal = bed.goodCounts[req.kind] || 0;
    Object.keys(req.goodKinds).forEach(function (kind) {
      goodTotal += bed.kindCounts[kind] || 0;
    });
    var antagonistInBed = bed.avoidCounts[req.kind] || 0;
    Object.keys(req.avoidKinds).forEach(function (kind) {
      antagonistInBed += bed.kindCounts[kind] || 0;
    });
    var goodInBed = Math.max(0, goodTotal - goodNear);
    score += Math.min(90, goodNear * 30);
    score += Math.min(10, goodInBed * 5);
    score -= Math.min(100, antagonistInBed * 50);
    score += Math.min(18, sameVariety * 6);
    score += Math.min(16, Object.keys(kindsNear).length * 8);
    if (interplantWith) score += 25;
    var nf = northFrac(bed, pt.x, pt.y);
    if (req.heightIn >= 36) score += 12 * nf * Math.min(1.5, req.heightIn / 72);
    else if (req.heightIn <= 12) score += 4 * (1 - nf);
    if (BORDER_KINDS.indexOf(req.kind) >= 0 &&
        (pt.x < CELL || pt.y < CELL || pt.x > bed.maxX - CELL || pt.y > bed.maxY - CELL)) {
      score += 5;
    }
    if (req.family && bed.previousFamilies.indexOf(req.family) >= 0) score -= 60;
    /* Spread across beds instead of cramming the first one. */
    score -= 15 * Math.min(1, bed.areaUsed / (bed.maxX * bed.maxY));
    return { score: score, companions: companions, interplantWith: interplantWith };
  }

  function placeOne(beds, req, options, candidatesByBed) {
    var best = null, tally = { candidates: 0, spacing: 0, keepApart: 0 };
    beds.forEach(function (bed, bedIndex) {
      if (req.bedId && bed.id !== req.bedId) return;
      candidatesByBed[bedIndex].forEach(function (pt) {
        tally.candidates++;
        var scored = scoreCandidate(bed, req, pt, options);
        if (!scored) { tally.spacing++; return; }
        if (scored.blocked === 'spacing') { tally.spacing++; return; }
        if (scored.blocked === 'keep-apart') { tally.keepApart++; return; }
        /* Deterministic: strictly better score wins; ties keep the first
         * point scanned (bed order, then row-major). */
        if (!best || scored.score > best.scored.score) {
          best = { bed: bed, pt: pt, scored: scored };
        }
      });
    });
    if (!best) { req.lastBlock = tally; return null; }
    var plant = {
      req: req, k: req.k, name: req.name, emoji: req.emoji, kind: req.kind,
      family: req.family, sp: req.sp, dtm: req.dtm,
      goodKinds: req.goodKinds, avoidKinds: req.avoidKinds,
      bedId: best.bed.id, bedName: best.bed.name,
      x: best.pt.x, y: best.pt.y, cell: best.pt.cell, slot: best.pt.slot,
      companions: best.scored.companions,
      interplantWith: best.scored.interplantWith ? best.scored.interplantWith.name : null
    };
    gridAdd(best.bed, plant);
    req.placed++;
    return plant;
  }

  /* Plants already in a bed (existing records in plot shape, or plain
   * {x,y,sp}) block space and keep-apart exactly like new placements. */
  function seedExisting(beds, catalog, input) {
    beds.forEach(function (bed) {
      bed.existingRaw.forEach(function (p) {
        if (!obj(p)) return;
        var resolved = resolveVariety(p, catalog);
        var v = resolved.variety;
        var x = num(p.x), y = num(p.y);
        if ((x == null || y == null) && Array.isArray(p.plotCell)) {
          var slot = Math.abs(Math.floor(num(p.plotSlot) || 0)) % (CELL * CELL);
          x = p.plotCell[0] * CELL + (slot % CELL) + 0.5;
          y = p.plotCell[1] * CELL + Math.floor(slot / CELL) + 0.5;
        }
        if (x == null || y == null) return;
        var comp = null;
        if (v && typeof input.compFor === 'function') comp = input.compFor(v) || null;
        else if (v && obj(v.comp)) comp = v.comp;
        gridAdd(bed, {
          req: null, existing: true,
          k: (v && v.k) || text(p.plotKey || p.k) || null,
          name: text(p.name) || (v && text(v.n)) || 'Existing plant',
          emoji: text(p.emoji) || (v && text(v.e)) || '🌱',
          kind: kindOf(p) || kindOf(v || {}),
          family: (text(p.family) || (v && text(v.fam)) || '').toLowerCase(),
          sp: posNum(p.sp) || posNum(p.plotSpacing) || (v && posNum(v.sp)) || CELL,
          dtm: dtmRange(v, p),
          goodKinds: comp ? kindSet(comp.good) : {},
          avoidKinds: comp ? kindSet(comp.avoid) : {},
          bedId: bed.id, bedName: bed.name, x: x, y: y,
          cell: [Math.floor(x / CELL), Math.floor(y / CELL)],
          slot: (Math.floor(y) % CELL) * CELL + (Math.floor(x) % CELL),
          companions: [], interplantWith: null
        });
      });
    });
  }

  /* ---------- generate ---------- */

  function generate(input) {
    input = obj(input) ? input : {};
    var options = {
      interplant: !obj(input.options) || input.options.interplant !== false,
      fill: obj(input.options) && input.options.fill === true,
      keepApartIn: (obj(input.options) && posNum(input.options.keepApartIn)) || KEEP_APART_IN
    };
    var catalog = arr(input.catalog);
    var problems = [], warnings = [], notes = [];
    var beds = normaliseBeds(input, problems);
    var requests = normaliseSeeds(input, catalog, problems);
    seedExisting(beds, catalog, input);

    var leftOut = [];
    function leaveOut(req, count, reason, detail) {
      if (count <= 0) return;
      leftOut.push({
        k: req.k, name: req.name, count: count, reason: reason, detail: detail
      });
    }

    if (!beds.length) {
      requests.forEach(function (req) {
        leaveOut(req, Math.max(1, req.want || 0), 'no-garden',
          'No garden size or bed was given, so nothing could be laid out.');
      });
    }

    /* Targets: explicit want, else suggested; capped by seeds on hand. */
    var placeable = [], sized = [];
    requests.forEach(function (req) {
      if (req.merged) {
        notes.push(req.name + ': ' + plural(req.merged + 1, 'seed entry', 'seed entries') +
          ' merged into one variety.');
      }
      if (req.ambiguous) {
        leaveOut(req, Math.max(1, req.want || 0), 'ambiguous-variety',
          '"' + req.name + '" matches ' + req.ambiguous.length + ' varieties (' +
          req.ambiguous.map(function (v) { return v.n; }).join(', ') +
          ') with different spacing. Pick the variety on the packet so the layout uses its real spacing.');
        return;
      }
      if (!req.sp) {
        leaveOut(req, Math.max(1, req.want || 0), 'unknown-spacing',
          'Spacing for ' + req.name + ' is unknown' +
          (req.unknownKey ? ' (no variety "' + req.unknownKey + '" in the catalog)' : '') +
          ', so it was left out rather than guessed. Add its in-row spacing from the packet to include it.');
        return;
      }
      if (req.want != null && req.want <= 0) {
        leaveOut(req, 1, 'no-quantity',
          req.name + ' was entered with a quantity of zero, so none were planted.');
        return;
      }
      if (req.want == null) {
        req.suggested = true;
        req.target = suggestedCount(req.sp);
      } else {
        req.target = req.want;
      }
      if (req.packets != null && req.have == null) req.quantityUnknown = true;
      sized.push(req);
    });

    /* Suggested counts share the garden: a 40-variety pack in four beds
     * cannot give every variety its full default count, and largest-first
     * planting would let the big crops saturate the beds and starve the
     * rest. Scale suggested counts by footprint (in-row × mean of in-row
     * and between-row width — suggested counts are ours to choose, so
     * choose counts that mostly fit rather than inflating then reporting
     * left-outs; explicit wants are never scaled)
     * against the area left after explicit wants, keeping at least one
     * plant per variety so diversity survives; whatever still does not
     * fit is reported in leftOut, never crammed. */
    if (beds.length) {
      var usable = beds.reduce(function (sum, bed) {
        return sum + bed.maxX * bed.maxY - bed.areaUsed;
      }, 0);
      var footprint = function (req) {
        return req.sp * ((req.rowIn || req.sp) + req.sp) / 2;
      };
      var explicitArea = 0, suggestedArea = 0;
      sized.forEach(function (req) {
        if (req.suggested) suggestedArea += footprint(req) * req.target;
        else explicitArea += footprint(req) * req.target;
      });
      var room = Math.max(0, usable - explicitArea);
      if (suggestedArea > room && suggestedArea > 0) {
        var scale = room / suggestedArea;
        sized.forEach(function (req) {
          if (req.suggested) {
            req.target = Math.max(1, Math.round(req.target * scale));
          }
        });
        notes.push('Suggested counts were scaled to share ' +
          Math.round(usable / 144) + ' sq ft between ' + sized.length +
          ' varieties, so each variety starts smaller than a full pack planting. ' +
          'Raise a count to give a favourite more room; the left-out list shows what still did not fit.');
      }
    }

    sized.forEach(function (req) {
      if (req.have != null && req.target > req.have) {
        req.cappedBySeed = req.target - req.have;
        req.target = req.have;
        leaveOut(req, req.cappedBySeed, 'not-enough-seed',
          'Only ' + plural(req.have, 'seed', 'seeds') + ' of ' + req.name +
          ' recorded on hand, so ' + plural(req.cappedBySeed, 'plant', 'plants') +
          ' could not be planned. Record more seed or lower the count.');
      }
      if (req.quantityUnknown) {
        warnings.push(req.name + ': ' + plural(req.packets, 'packet', 'packets') +
          ' recorded, but seeds per packet is unknown, so the plant count is ' +
          (req.suggested ? 'a suggestion' : 'what you asked for') +
          ', not a count of your seeds. Check the packet before sowing.');
      }
      if (!req.comp) {
        warnings.push(req.name + ': neighbour (companion/antagonist) data is unknown, ' +
          'so it was placed on spacing alone.');
      }
      if (beds.length) {
        var fitsSomeBed = beds.some(function (bed) {
          return (!req.bedId || bed.id === req.bedId) &&
            (req.sp <= bed.maxX || req.sp <= bed.maxY);
        });
        if (!fitsSomeBed) {
          var biggest = beds.slice().sort(function (a, b) {
            return b.maxX * b.maxY - a.maxX * a.maxY;
          })[0];
          leaveOut(req, req.target, 'too-big-for-bed',
            req.name + ' needs ' + req.sp + '″ of room across; the biggest bed given is ' +
            Math.round(biggest.maxX) + '″ × ' + Math.round(biggest.maxY) +
            '″. It was left out rather than crammed in.');
          req.target = 0;
          return;
        }
      }
      placeable.push(req);
    });

    /* Largest spacing first, then tallest, then entry order — the existing
     * planner's order, so big crops claim room before small ones fill gaps. */
    var ordered = placeable.slice().sort(function (a, b) {
      if (b.sp !== a.sp) return b.sp - a.sp;
      if (b.heightIn !== a.heightIn) return b.heightIn - a.heightIn;
      return a.order - b.order;
    });
    var candidates = {};
    ordered.forEach(function (req) {
      candidates[req.order] = beds.map(function (bed) {
        return candidatePoints(bed, req);
      });
    });

    var placements = [];
    var capped = false;
    /* Round-robin fairness: every variety gets one plant (largest first
     * within the round) before any variety gets its second, so a big
     * count of one crop cannot starve the rest of the pack. A variety
     * that cannot fit in a round will not fit later either — space only
     * fills — so it drops out of later rounds. */
    var maxTarget = ordered.reduce(function (m, req) {
      return Math.max(m, req.target);
    }, 0);
    var exhausted = {};
    for (var round = 0; round < maxTarget && !capped; round++) {
      ordered.forEach(function (req) {
        if (capped || exhausted[req.order] || round >= req.target) return;
        if (placements.length >= MAX_PLACEMENTS) { capped = true; return; }
        var plant = placeOne(beds, req, options, candidates[req.order]);
        if (!plant) { exhausted[req.order] = true; return; }
        placements.push(plant);
      });
    }

    /* Fill mode: keep adding one plant per variety per round (largest
     * first) until nothing else fits or a seed cap is reached. Extras are
     * labelled suggested so the grower can thin the plan back. */
    var extras = {};
    if (options.fill && beds.length) {
      var progressed = true, fillExhausted = {};
      while (progressed && placements.length < MAX_PLACEMENTS) {
        progressed = false;
        ordered.forEach(function (req) {
          if (placements.length >= MAX_PLACEMENTS || fillExhausted[req.order]) return;
          if (req.have != null && req.placed >= req.have) return;
          var plant = placeOne(beds, req, options, candidates[req.order]);
          if (!plant) fillExhausted[req.order] = true;
          if (plant) {
            plant.extra = true;
            extras[req.order] = (extras[req.order] || 0) + 1;
            placements.push(plant);
            progressed = true;
          }
        });
      }
    }
    if (capped) {
      warnings.push('Layout stopped at the engine safety bound of ' +
        MAX_PLACEMENTS + ' plants.');
    }

    /* Honest left-outs for everything that did not fit. */
    ordered.forEach(function (req) {
      var missing = req.target - Math.min(req.placed, req.target);
      if (missing <= 0) return;
      var block = req.lastBlock || { candidates: 0, spacing: 0, keepApart: 0 };
      var detail;
      if (!block.candidates) {
        detail = 'No planting points were available for ' + req.name + ' in the beds given.';
      } else if (block.keepApart > 0 && block.spacing === 0) {
        detail = 'Every remaining spot for ' + req.name + ' was within ' +
          options.keepApartIn + '″ of a keep-apart neighbour, so ' +
          plural(missing, 'plant', 'plants') + ' stayed out. A separate bed would fit them.';
      } else {
        detail = 'At ' + req.sp + '″ spacing, ' + req.placed + ' of ' +
          req.target + ' ' + req.name + ' fit' +
          (block.keepApart ? ' (some spots were also blocked by keep-apart neighbours)' : '') +
          '. The rest were left out rather than crammed in — more bed space or fewer plants would fit them.';
      }
      leaveOut(req, missing, 'no-room', detail);
    });

    /* Companion / interplant notes from the finished layout. */
    var interplants = placements.filter(function (p) { return p.interplantWith; });
    if (interplants.length) {
      var pairs = {};
      interplants.forEach(function (p) { pairs[p.name + ' beside ' + p.interplantWith] = true; });
      notes.push('Interplanted fast crops in the gaps beside slow, large ones (' +
        Object.keys(pairs).join('; ') +
        '). They finish first — harvest them before the large crop needs the room.');
    }
    var companionPairs = {};
    placements.forEach(function (p) {
      p.companions.forEach(function (name) {
        var pair = [p.name, name].sort().join(' + ');
        companionPairs[pair] = true;
      });
    });
    if (Object.keys(companionPairs).length) {
      notes.push('Good neighbours placed together: ' +
        Object.keys(companionPairs).sort().join('; ') + '.');
    }
    requests.forEach(function (req) {
      if (req.family && req.placed > 0) {
        var repeated = beds.filter(function (bed) {
          return bed.previousFamilies.indexOf(req.family) >= 0 &&
            bed.placed.some(function (p) { return p.req === req; });
        });
        if (repeated.length) {
          warnings.push(req.name + ' (' + req.family + ' family) landed in ' +
            repeated.map(function (b) { return b.name; }).join(', ') +
            ', which grew that family last season. Rotation would prefer another bed if one frees up.');
        }
      }
    });

    beds.forEach(function (bed) {
      var fresh = bed.placed.filter(function (p) { return !p.existing; }).length;
      if (beds.length > 1 && !fresh && placements.length) {
        notes.push(bed.name + ' is empty in this plan — room to expand, succession-sow, or spread varieties out by hand.');
      }
    });

    var summaries = requests.map(function (req) {
      return {
        k: req.k, name: req.name, emoji: req.emoji, crop: req.crop,
        kind: req.kind || null, family: req.family || null,
        spacingIn: req.sp, rowIn: req.rowIn,
        companionData: req.comp ? 'known' : 'unknown',
        wanted: req.want, packets: req.packets, have: req.have,
        target: req.target, placed: req.placed,
        extra: extras[req.order] || 0,
        suggested: req.suggested, quantityUnknown: req.quantityUnknown,
        leftOut: leftOut.filter(function (l) {
          return l.name === req.name && l.k === req.k;
        }).reduce(function (sum, l) { return sum + l.count; }, 0)
      };
    });

    return {
      placements: placements.map(function (p) {
        return {
          k: p.k, name: p.name, emoji: p.emoji, kind: p.kind || null,
          family: p.family || null,
          bedId: p.bedId, bedName: p.bedName,
          x: p.x, y: p.y,
          cell: p.cell.slice(), slot: p.slot,
          plotCell: p.cell.slice(), plotSlot: p.slot, plotKey: p.k,
          plotSpacing: p.sp, spacingIn: p.sp,
          companions: p.companions.slice(),
          interplanted: !!p.interplantWith,
          interplantWith: p.interplantWith,
          extra: !!p.extra
        };
      }),
      leftOut: leftOut,
      summaries: summaries,
      beds: beds.map(function (bed) {
        return {
          id: bed.id, name: bed.name,
          widthIn: bed.widthIn, lengthIn: bed.lengthIn,
          cols: bed.cols, rows: bed.rows, north: bed.north,
          placed: bed.placed.filter(function (p) { return !p.existing; }).length,
          existing: bed.placed.filter(function (p) { return p.existing; }).length
        };
      }),
      totals: {
        requested: summaries.reduce(function (s, r) { return s + r.target; }, 0),
        placed: placements.length,
        leftOut: leftOut.reduce(function (s, l) { return s + l.count; }, 0),
        varieties: requests.length,
        beds: beds.length
      },
      notes: notes,
      warnings: warnings,
      problems: problems,
      assumptions: [
        'Plants are spaced at mature in-row spacing (centres at least the wider spacing apart); keep-apart pairs stay at least ' + options.keepApartIn + '″ apart.',
        'Tall crops are biased to the north edge of each bed; the layout cannot see shade, slope or fences.',
        'Companion pairings are traditional planning hints, not guarantees; spacing, light and rotation are the reliable part.',
        'Counts marked suggested are a starting plan, not a count of seeds in a packet.'
      ]
    };
  }

  /* Browser convenience: build the catalog from the seed kit when it is
   * loaded. Pure callers inject catalog/compFor/rowFor themselves. */
  function generateFromKit(input) {
    input = obj(input) ? Object.assign({}, input) : {};
    var kit = typeof window !== 'undefined' ? window.GV6 : null;
    if (kit && !input.catalog) {
      input.catalog = kit.flat;
      if (!input.compFor) input.compFor = kit.comp;
      if (!input.rowFor) input.rowFor = kit.rowOf;
    }
    return generate(input);
  }

  return {
    generate: generate,
    generateFromKit: generateFromKit,
    kindOf: kindOf,
    suggestedCount: suggestedCount,
    KEEP_APART_IN: KEEP_APART_IN,
    CELL: CELL,
    version: 1
  };
});
