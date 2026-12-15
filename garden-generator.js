/* Garden AI — generator screen (auto-layout UX).
 *
 * The headline flow on top of the pure engine in garden-layout.js:
 *   seeds you have (seed inventory, seed-kit packs, or typed in by hand)
 *   + your garden/bed size  ->  Generate  ->  preview (spacing and
 *   companion notes, plus everything left out and why, in plain words)
 *   ->  accept/apply to your beds  ->  customise afterwards with the
 *   existing bed editor (tap/move/remove in the visual garden).
 *
 * This reconciles with, and does not duplicate, the existing planner:
 * garden-plot.js "Plant what I want" fills rows/columns of ONE bed from
 * kit varieties; this screen plans the WHOLE garden (several beds, or one
 * garden size) from the seeds you actually have, including inventory
 * quantities and custom varieties, and reports what did not fit.
 * PR #19's planner (overview/timeline/indoor-start) is a different job.
 *
 * Honesty rules, enforced here as well as in the engine:
 *  - An unknown variety is never guessed: it is left out with the reason,
 *    and the grower can type the packet spacing to include it.
 *  - What does not fit is listed with a plain reason, never crammed in.
 *  - Applying never deletes existing records by default. Replacing
 *    planned/all plants in the chosen beds is an explicit choice, and
 *    applying it asks a second, specific confirmation naming the count.
 *  - A generated layout is a starting point: applied plants are normal
 *    Planned records, editable like any other, and the apply can be
 *    undone in the same session.
 *
 * Storage: the draft and preview live in memory only. Applying writes
 * normal plant records (same shape garden-plot.js recordFor writes) and,
 * for a typed-in garden size, one new bed through the soil module's own
 * hook so its cached state and compost stores stay consistent. No new
 * storage keys, no backup-format change.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GardenGenerator = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SOIL_KEY = 'garden-ai-soil-v1';
  var ENH_KEY = 'garden-ai-enhancements-v1';
  var SIZE_BED_ID = 'generator-garden';

  function arr(v) { return Array.isArray(v) ? v : []; }
  function obj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function text(v) { return v == null ? '' : String(v).trim(); }
  function posNum(v) {
    if (v === '' || v == null) return null;
    var n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>\"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  /* ---------- pure core (unit-tested) ---------- */

  /* Seed-inventory records ({name, qty, year, notes} in the enhancements
   * store) as draft rows. The free-text qty is carried through untouched:
   * the engine reads "2 packets" / "50 seeds" for what they actually say
   * and treats anything else as unknown. */
  function inventoryRows(store) {
    return arr(obj(store) ? store.seeds : null)
      .filter(function (s) { return obj(s) && text(s.name); })
      .map(function (s) {
        return {
          source: 'inventory', name: text(s.name).slice(0, 200),
          qtyText: text(s.qty).slice(0, 100), want: '', spacing: ''
        };
      });
  }

  function kitRow(variety) {
    return {
      source: 'kit', k: variety.k, name: variety.n, emoji: variety.e,
      qtyText: '', want: '', spacing: ''
    };
  }

  /* One draft row -> one engine seed entry. Blank plants-wanted stays
   * blank (engine suggests a count and labels it suggested); a typed
   * spacing is the grower's packet figure and is passed as-is. */
  function seedEntry(row) {
    var entry = { name: text(row.name) };
    if (row.k) entry.k = row.k;
    if (text(row.qtyText)) entry.qty = text(row.qtyText);
    var want = posNum(row.want);
    if (want != null) entry.want = Math.floor(want);
    var sp = posNum(row.spacing);
    if (sp != null) entry.sp = sp;
    return entry;
  }

  function bedPlants(plants, bed) {
    return arr(plants).filter(function (p) {
      if (!p || !Array.isArray(p.plotCell)) return false;
      if (bed.id && p.plotBedId === bed.id) return true;
      return !p.plotBedId && p.plotBed === bed.name;
    });
  }
  function isPlanned(p) {
    return /^planned$/i.test(text(p && p.stage));
  }

  /* Plants an apply would remove, for the explicit replace modes. Keep
   * mode (the default) removes nothing, ever. */
  function removalsFor(draft, beds, plants) {
    if (!draft || draft.existingMode === 'keep' || draft.mode === 'size') return [];
    var out = [];
    arr(beds).forEach(function (bed) {
      bedPlants(plants, bed).forEach(function (p) {
        if (draft.existingMode === 'replaceAll' || isPlanned(p)) out.push(p);
      });
    });
    return out;
  }

  function chosenBeds(draft, beds) {
    return arr(beds).filter(function (b) {
      return b && text(b.name) && posNum(b.l) && posNum(b.w) &&
        (!draft.bedIds || draft.bedIds[b.id || b.name]);
    });
  }

  /* Draft -> engine input. Existing plants the grower is keeping are
   * passed as obstacles so the preview plans around them; plants a
   * replace mode would remove are excluded, so the preview is exactly
   * what applying would produce. */
  function buildInput(draft, beds, plants) {
    var seeds = arr(draft.seeds).map(seedEntry);
    if (draft.mode === 'size') {
      return {
        beds: [{
          id: SIZE_BED_ID, name: text(draft.sizeName) || 'Garden',
          l: posNum(draft.sizeL), w: posNum(draft.sizeW), north: 'top',
          existing: []
        }],
        seeds: seeds
      };
    }
    var removing = {};
    removalsFor(draft, chosenBeds(draft, beds), plants).forEach(function (p) {
      removing[p.id] = true;
    });
    return {
      beds: chosenBeds(draft, beds).map(function (bed) {
        return {
          id: bed.id || bed.name, name: bed.name, l: +bed.l, w: +bed.w,
          north: bed.north || 'top',
          existing: bedPlants(plants, bed).filter(function (p) {
            return !removing[p.id];
          })
        };
      }),
      seeds: seeds
    };
  }

  /* Plain-words validation before Generate. Returns error strings; an
   * empty list means the engine can run. Unknown varieties are NOT an
   * error here — the engine leaves them out with a reason. */
  function validateDraft(draft, beds) {
    var errors = [];
    if (!arr(draft.seeds).length) {
      errors.push('Add at least one seed — from your seed inventory, the seed kit, or typed in by hand.');
    }
    arr(draft.seeds).forEach(function (row) {
      if (!text(row.name)) errors.push('One seed row has no variety name.');
      if (text(row.want) && posNum(row.want) == null) {
        errors.push('"' + text(row.name) + '": plants wanted must be a number above zero, or left blank for a suggested count.');
      }
      if (text(row.spacing) && posNum(row.spacing) == null) {
        errors.push('"' + text(row.name) + '": spacing must be a number of inches above zero, or left blank.');
      }
    });
    if (draft.mode === 'size') {
      if (!posNum(draft.sizeW) || !posNum(draft.sizeL)) {
        errors.push('Enter your garden width and length in feet, both above zero.');
      }
      var name = text(draft.sizeName) || 'Garden';
      var clash = arr(beds).some(function (b) {
        return text(b.name).toLowerCase() === name.toLowerCase();
      });
      if (clash) {
        errors.push('You already have a bed called "' + name + '". Pick "My beds" to plan into it, or give the new garden a different name.');
      }
    } else if (!chosenBeds(draft, beds).length) {
      errors.push('Choose at least one bed with a length and width, or switch to "One garden size".');
    }
    return errors;
  }

  function iso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
      '-' + String(d.getDate()).padStart(2, '0');
  }

  /* One placement -> a normal plant record, the same shape the bed
   * editor writes (garden-plot.js recordFor), so Garden/Water/Soil and
   * the bed editor all treat it as an ordinary Planned plant. Kit
   * varieties get their kit dates/depth/sun; a custom variety gets only
   * what is actually known — no invented dates. */
  function placementRecord(placement, variety, plan, idSuffix) {
    var cell = placement.plotCell || placement.cell;
    var rec = {
      id: 'gen-' + idSuffix,
      name: placement.name,
      emoji: placement.emoji || (variety && variety.e) || '🌱',
      depth: variety && +variety.d > 0 ? +variety.d : 12,
      interval: variety && +variety.w >= 1.5 ? 3 : 2,
      sun: variety && variety.sun ? variety.sun : 'Full sun',
      stage: 'Planned',
      moisture: 55,
      plantedDate: plan && plan.out ? iso(plan.out) : '',
      harvestDate: plan && plan.h0 ? iso(plan.h0) : '',
      plotBedId: placement.bedId,
      plotBed: placement.bedName,
      plotCell: [cell[0], cell[1]],
      plotSlot: placement.plotSlot != null ? placement.plotSlot : placement.slot,
      plotSlotV: 2,
      plotSpacing: placement.plotSpacing || placement.spacingIn,
      notes: 'Placed by the garden generator in ' + placement.bedName +
        ' at ' + (placement.plotSpacing || placement.spacingIn) +
        '" in-row spacing. A starting point — move or remove it in the bed editor any time.' +
        (variety && Array.isArray(variety.dtm)
          ? ' Germination ~' + variety.g + ' days, harvest ~' +
            variety.dtm[0] + '–' + variety.dtm[1] + ' days. ' + (variety.harv || '')
          : '')
    };
    if (placement.plotKey || placement.k) rec.plotKey = placement.plotKey || placement.k;
    return rec;
  }

  /* Pure apply: returns a NEW plants array. Only the explicitly
   * confirmed removal ids are dropped; everything else is preserved. */
  function applyToPlants(plants, records, removalIds) {
    var drop = {};
    arr(removalIds).forEach(function (id) { drop[id] = true; });
    var kept = arr(plants).filter(function (p) { return !drop[p.id]; });
    return kept.concat(arr(records));
  }

  var api = {
    inventoryRows: inventoryRows,
    kitRow: kitRow,
    seedEntry: seedEntry,
    bedPlants: bedPlants,
    removalsFor: removalsFor,
    chosenBeds: chosenBeds,
    buildInput: buildInput,
    validateDraft: validateDraft,
    placementRecord: placementRecord,
    applyToPlants: applyToPlants,
    SIZE_BED_ID: SIZE_BED_ID
  };

  /* ---------- browser UI ---------- */
  if (typeof window === 'undefined' || typeof document === 'undefined') return api;

  var draft = null, result = null, resultExisting = [], confirmApply = false;
  var lastApply = null, errors = [];

  function S() { return (window.S && typeof window.S === 'object') ? window.S : null; }
  function toast(x) { try { if (typeof window.toast === 'function') window.toast(x); } catch (e) {} }
  function saveH() { try { if (typeof window.save === 'function') window.save(); } catch (e) {} }
  function rer() { try { if (typeof window.render === 'function') window.render(); } catch (e) {} }
  function modal(h) {
    if (typeof window.openSheet === 'function') window.openSheet(h);
    else if (typeof window.gardenModalOpen === 'function') window.gardenModalOpen(h);
  }
  function readStore(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
  }
  function beds() {
    var x = readStore(SOIL_KEY);
    return arr(obj(x) ? x.beds : null).filter(function (b) {
      return b && text(b.name) && +b.l > 0 && +b.w > 0;
    });
  }
  function kit() { return window.GV6 || null; }
  function kitOn() {
    var s = S();
    return !window.GardenFeatures ||
      window.GardenFeatures.isOn(s && s.settings, 'seedKit');
  }
  function varietyByKey(k) {
    var g = kit();
    return g ? arr(g.flat).filter(function (v) { return v.k === k; })[0] || null : null;
  }

  function freshDraft() {
    var bs = beds(), bedIds = {};
    bs.forEach(function (b) { bedIds[b.id || b.name] = true; });
    return {
      mode: bs.length ? 'beds' : 'size',
      bedIds: bedIds,
      sizeName: 'Garden', sizeW: '', sizeL: '',
      existingMode: 'keep',
      seeds: []
    };
  }

  function css() {
    if (document.getElementById('ggen-css')) return;
    var s = document.createElement('style');
    s.id = 'ggen-css';
    s.textContent =
      '.ggen-row{display:flex;align-items:flex-start;gap:10px;padding:10px 0;border-top:1px solid var(--line)}' +
      '.ggen-row:first-child{border-top:0}' +
      '.ggen-row input[type=checkbox],.ggen-row input[type=radio]{width:20px;height:20px;margin:2px 0 0;flex:0 0 auto;accent-color:var(--green2)}' +
      '.ggen-row>span{min-width:0;flex:1}' +
      '.ggen-nums{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}' +
      '.ggen-nums label{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--text-soft)}' +
      '.ggen-nums input{width:64px;min-height:44px;padding:8px;border-radius:10px;border:1px solid var(--line2);background:var(--panel-sunk);color:inherit;font-size:15px}' +
      '.ggen-bed{margin:12px 0}' +
      '.ggen-canvas{border:1px solid var(--line2);border-radius:14px;overflow:hidden;background:var(--panel-sunk)}' +
      '.ggen-canvas svg{display:block;width:100%;height:auto}' +
      '.ggen-err{border-left:3px solid var(--red-soft);padding:8px 12px;margin:10px 0;font-size:13px;line-height:1.5}' +
      '.ggen-note{border-left:3px solid var(--gold);padding:8px 12px;margin:10px 0;font-size:13px;line-height:1.55}' +
      '.ggen-leftout li,.ggen-notes li{margin:5px 0;font-size:13px;line-height:1.55}' +
      '.ggen-grid{display:grid;grid-template-columns:1fr 1fr;gap:9px}' +
      '.ggen-grid .field{margin:0}';
    document.head.appendChild(s);
  }

  /* ----- step 1: seeds + size ----- */

  function seedRowHtml(row, i) {
    var source = row.source === 'inventory' ? 'Seed inventory' +
        (row.qtyText ? ' · ' + esc(row.qtyText) : ' · quantity not recorded') :
      row.source === 'kit' ? 'Seed kit' : 'Typed in';
    var v = row.k ? varietyByKey(row.k) : null;
    var known = v ? ' · ' + v.sp + '" in-row spacing' : '';
    return '<div class="ggen-row"><span><b>' + esc(row.emoji || '🌱') + ' ' +
      esc(row.name) + '</b><br><small>' + source + known + '</small>' +
      '<span class="ggen-nums">' +
      '<label>Plants <input type="number" inputmode="numeric" min="1" max="999" ' +
      'placeholder="suggested" aria-label="Plants wanted of ' + esc(row.name) +
      ' (blank for a suggested count)" value="' + esc(row.want) +
      '" onchange="gvGenSeedNum(' + i + ',\'want\',this.value)"></label>' +
      (v ? '' : '<label>Spacing (in) <input type="number" inputmode="decimal" min="1" max="120" ' +
        'placeholder="packet" aria-label="In-row spacing in inches for ' + esc(row.name) +
        ' from the packet" value="' + esc(row.spacing) +
        '" onchange="gvGenSeedNum(' + i + ',\'spacing\',this.value)"></label>') +
      '</span></span>' +
      '<button class="gxbtn danger" onclick="gvGenSeedDrop(' + i +
      ')" aria-label="Remove ' + esc(row.name) + '">✕</button></div>';
  }

  function step1Html() {
    var bs = beds(), inv = inventoryRows(readStore(ENH_KEY));
    var h = '<h3>Generate my garden</h3>' +
      '<p class="small">Enter the seeds you have and your garden size, and get a ' +
      'spaced layout with good neighbours together and keep-apart crops separated. ' +
      'It is a starting point: you preview it first, nothing is planted until you ' +
      'accept it, and afterwards every plant can be moved or removed in the bed editor.</p>';

    if (errors.length) {
      h += '<div class="ggen-err" role="alert">' +
        errors.map(function (e) { return '<div>' + esc(e) + '</div>'; }).join('') + '</div>';
    }

    h += '<div class="section">1 · Your seeds</div>';
    if (draft.seeds.length) {
      h += '<div class="card">' + draft.seeds.map(seedRowHtml).join('') + '</div>';
    } else {
      h += '<p class="small">No seeds added yet. Add them from your seed inventory, ' +
        'the seed kit, or type a variety in by hand.</p>';
    }

    if (inv.length) {
      var inDraft = {};
      draft.seeds.forEach(function (r) {
        if (r.source === 'inventory') inDraft[r.name.toLowerCase()] = true;
      });
      var fresh = inv.filter(function (r) { return !inDraft[r.name.toLowerCase()]; });
      h += '<div class="actions">' +
        (fresh.length
          ? '<button class="gxbtn" onclick="gvGenAddInventory()">Add all ' +
            plural(fresh.length, 'seed', 'seeds') + ' from my inventory</button>'
          : '<span class="small">All inventory seeds are in the list above.</span>') +
        '</div>';
    } else {
      h += '<p class="small">Your seed inventory is empty, so there is nothing to ' +
        'import from it. The kit and manual entry below still work.</p>';
    }

    if (kitOn() && kit()) {
      var options = kit().flat.map(function (v, i) {
        return '<option value="' + i + '">' + esc(v.e + ' ' + v.n) +
          ' (' + esc(v.c) + ', ' + v.sp + '")</option>';
      }).join('');
      h += '<div class="field"><label for="ggen-kit">Add a seed-kit variety</label>' +
        '<select id="ggen-kit">' + options + '</select></div>' +
        '<div class="actions"><button class="gxbtn" onclick="gvGenAddKit()">Add variety</button>' +
        '<button class="gxbtn" onclick="gvGenAddWholeKit()">Add the whole 40-variety kit</button></div>';
    }

    h += '<div class="field"><label for="ggen-manual-name">Or type a variety you have</label>' +
      '<input id="ggen-manual-name" type="text" maxlength="200" ' +
      'placeholder="e.g. Cherokee Purple Tomato"></div>' +
      '<div class="ggen-grid">' +
      '<div class="field"><label for="ggen-manual-want">Plants wanted (optional)</label>' +
      '<input id="ggen-manual-want" type="number" inputmode="numeric" min="1" max="999"></div>' +
      '<div class="field"><label for="ggen-manual-spacing">Packet spacing, inches (optional)</label>' +
      '<input id="ggen-manual-spacing" type="number" inputmode="decimal" min="1" max="120"></div></div>' +
      '<p class="small">A variety the app does not know is never guessed at: without ' +
      'packet spacing it will be left out of the layout, with the reason shown.</p>' +
      '<div class="actions"><button class="gxbtn" onclick="gvGenAddManual()">Add typed variety</button></div>';

    h += '<div class="section">2 · Garden size</div>' +
      '<div class="card">' +
      '<label class="ggen-row"><input type="radio" name="ggen-mode" value="beds"' +
      (draft.mode === 'beds' ? ' checked' : '') + (bs.length ? '' : ' disabled') +
      ' onchange="gvGenMode(\'beds\')"><span><b>My beds</b><br><small>' +
      (bs.length ? 'Plan across the beds you tick.' :
        'No bed has a length and width yet — use one garden size below.') +
      '</small></span></label>';
    if (draft.mode === 'beds') {
      h += bs.map(function (b) {
        var id = b.id || b.name;
        var planted = bedPlants(S() ? S().plants : [], b).length;
        return '<label class="ggen-row"><input type="checkbox"' +
          (draft.bedIds[id] ? ' checked' : '') +
          ' onchange="gvGenBed(this)" data-bed="' + esc(id) + '">' +
          '<span><b>' + esc(b.name) + '</b><br><small>' + (+b.w) + ' × ' + (+b.l) +
          ' ft' + (planted ? ' · ' + plural(planted, 'plant', 'plants') + ' already plotted' : '') +
          '</small></span></label>';
      }).join('');
      h += '<div class="section">Plants already in these beds</div>' +
        [['keep', 'Keep them — plan around what is planted'],
         ['replacePlanned', 'Replace only the planned (not yet growing) plants'],
         ['replaceAll', 'Replace everything plotted in these beds']]
        .map(function (o) {
          return '<label class="ggen-row"><input type="radio" name="ggen-existing" value="' +
            o[0] + '"' + (draft.existingMode === o[0] ? ' checked' : '') +
            ' onchange="gvGenExisting(\'' + o[0] + '\')"><span>' + o[1] +
            (o[0] === 'keep' ? '<br><small>Nothing is deleted. This is the default.</small>' :
              '<br><small>You will be asked to confirm the exact count before anything is removed.</small>') +
            '</span></label>';
        }).join('');
    }
    h += '<label class="ggen-row"><input type="radio" name="ggen-mode" value="size"' +
      (draft.mode === 'size' ? ' checked' : '') +
      ' onchange="gvGenMode(\'size\')"><span><b>One garden size</b><br><small>' +
      'One plot, width × length in feet. Accepting the layout saves it as a new bed.</small></span></label>';
    if (draft.mode === 'size') {
      h += '<div class="field"><label for="ggen-size-name">Garden name</label>' +
        '<input id="ggen-size-name" type="text" maxlength="80" value="' +
        esc(draft.sizeName) + '" onchange="gvGenSize(\'sizeName\',this.value)"></div>' +
        '<div class="ggen-grid">' +
        '<div class="field"><label for="ggen-size-w">Width (feet)</label>' +
        '<input id="ggen-size-w" type="number" inputmode="decimal" min="1" max="200" value="' +
        esc(draft.sizeW) + '" onchange="gvGenSize(\'sizeW\',this.value)"></div>' +
        '<div class="field"><label for="ggen-size-l">Length (feet)</label>' +
        '<input id="ggen-size-l" type="number" inputmode="decimal" min="1" max="200" value="' +
        esc(draft.sizeL) + '" onchange="gvGenSize(\'sizeL\',this.value)"></div></div>';
    }
    h += '</div>';

    h += '<div class="actions">' +
      '<button class="gxbtn primary" onclick="gvGenGenerate()">Generate layout</button>' +
      '<button class="gxbtn" onclick="gardenModalClose()">Cancel</button></div>';
    return h;
  }

  /* ----- step 2: preview ----- */

  function bedSvg(bed, placements, existing) {
    var W = bed.cols * 12, H = bed.rows * 12, out = '';
    out += '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Preview of ' +
      esc(bed.name) + ': ' + plural(placements.length, 'plant', 'plants') + ' placed">';
    out += '<rect x="0" y="0" width="' + W + '" height="' + H +
      '" style="fill:var(--panel-sunk)"/>';
    var d = '';
    for (var c = 1; c < bed.cols; c++) d += 'M' + (c * 12) + ' 0V' + H;
    for (var r = 1; r < bed.rows; r++) d += 'M0 ' + (r * 12) + 'H' + W;
    out += '<path d="' + d + '" style="stroke:var(--line)" stroke-width="0.25" fill="none"/>';
    arr(existing).forEach(function (p) {
      var slot = Math.abs(Math.floor(+p.plotSlot) || 0) % 144;
      var x = p.plotCell[0] * 12 + (slot % 12) + 0.5;
      var y = p.plotCell[1] * 12 + Math.floor(slot / 12) + 0.5;
      out += '<circle cx="' + x + '" cy="' + y + '" r="2.4" fill="none" ' +
        'style="stroke:var(--muted)" stroke-width="0.4"><title>Already planted: ' +
        esc(p.name) + '</title></circle>';
    });
    placements.forEach(function (p) {
      var color = window.GV7 && window.GV7.cropColor
        ? window.GV7.cropColor({ k: p.k, n: p.name }) : '#8fae7a';
      var rad = Math.max(2.2, Math.min(5.6, p.spacingIn / 2));
      var fs = Math.max(3.6, Math.min(8, p.spacingIn * 0.62));
      out += '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + rad + '" fill="' +
        color + '" fill-opacity="0.4" stroke="' + color + '" stroke-width="0.4"/>' +
        '<text x="' + p.x + '" y="' + p.y + '" font-size="' + fs +
        '" text-anchor="middle" dominant-baseline="central">' + esc(p.emoji) +
        '<title>' + esc(p.name) + ' · ' + p.spacingIn + '" spacing</title></text>';
    });
    return out + '</svg>';
  }

  function previewHtml() {
    var s = S(), plants = s ? s.plants : [];
    var removals = removalsFor(draft, chosenBeds(draft, beds()), plants);
    var h = '<h3>Your generated layout</h3>' +
      '<p class="small">' + plural(result.totals.placed, 'plant', 'plants') + ' placed across ' +
      plural(result.totals.beds, 'bed', 'beds') + ' from ' +
      plural(result.totals.varieties, 'variety', 'varieties') + '. ' +
      'This is a starting point — after accepting, tap any plant in the bed editor ' +
      'to move or remove it. Nothing has been saved yet.</p>';

    result.beds.forEach(function (bed) {
      var placed = result.placements.filter(function (p) { return p.bedId === bed.id; });
      var existing = resultExisting.filter(function (p) {
        return (p.plotBedId && p.plotBedId === bed.id) || p.plotBed === bed.name;
      });
      h += '<div class="ggen-bed"><b>' + esc(bed.name) + '</b> <small>' +
        Math.round(bed.widthIn / 12 * 10) / 10 + ' × ' +
        Math.round(bed.lengthIn / 12 * 10) / 10 + ' ft · ' +
        plural(placed.length, 'new plant', 'new plants') +
        (existing.length ? ' · ' + plural(existing.length, 'existing plant', 'existing plants') +
          ' kept (hollow circles)' : '') + '</small>' +
        '<div class="ggen-canvas">' + bedSvg(bed, placed, existing) + '</div></div>';
    });

    h += '<div class="section">What fits, at what spacing</div><div class="card">' +
      result.summaries.map(function (sum) {
        var companions = [];
        result.placements.forEach(function (p) {
          if (p.name !== sum.name) return;
          p.companions.forEach(function (n) {
            if (companions.indexOf(n) < 0) companions.push(n);
          });
        });
        return '<div class="tableline"><span><b>' + esc(sum.emoji) + ' ' + esc(sum.name) +
          '</b><br><small>' +
          (sum.spacingIn ? sum.spacingIn + '" in-row' +
            (sum.rowIn ? ' · ' + sum.rowIn + '" between rows' : '') :
            'spacing unknown') +
          (companions.length ? ' · good neighbours: ' + esc(companions.join(', ')) : '') +
          (sum.companionData === 'unknown' ? ' · neighbour data unknown, placed on spacing alone' : '') +
          '</small></span><b>' + sum.placed + ' placed' +
          (sum.suggested ? '<br><small>suggested count</small>' :
            sum.wanted != null ? '<br><small>of ' + sum.wanted + ' wanted</small>' : '') +
          '</b></div>';
      }).join('') + '</div>';

    if (result.leftOut.length) {
      h += '<div class="section">Left out, and why</div><div class="card">' +
        '<ul class="ggen-leftout">' + result.leftOut.map(function (l) {
          return '<li><b>' + esc(l.name) + ' × ' + l.count + '</b> — ' + esc(l.detail) + '</li>';
        }).join('') + '</ul></div>';
    }
    if (result.notes.length || result.warnings.length || result.problems.length) {
      h += '<div class="section">Notes</div><div class="card"><ul class="ggen-notes">' +
        result.problems.concat(result.warnings, result.notes).map(function (n) {
          return '<li>' + esc(n) + '</li>';
        }).join('') + '</ul></div>';
    }
    h += '<details><summary class="small">How this layout was worked out</summary>' +
      '<ul class="ggen-notes">' + result.assumptions.map(function (a) {
        return '<li>' + esc(a) + '</li>';
      }).join('') + '</ul></details>';

    if (confirmApply && removals.length) {
      h += '<div class="ggen-note" role="alert"><b>Confirm replacement.</b> Accepting ' +
        'will remove ' + plural(removals.length, 'existing plant record', 'existing plant records') +
        ' from the chosen beds (' +
        esc(removals.slice(0, 8).map(function (p) { return p.name; }).join(', ')) +
        (removals.length > 8 ? ', and ' + (removals.length - 8) + ' more' : '') +
        ') and add the ' + plural(result.totals.placed, 'generated plant', 'generated plants') +
        '. Plants outside these beds, and every other record, are untouched. ' +
        'You can undo this straight after applying.</div>' +
        '<div class="actions">' +
        '<button class="gxbtn danger" onclick="gvGenApplyConfirmed()">Yes, remove ' +
        removals.length + ' and apply</button>' +
        '<button class="gxbtn" onclick="gvGenBackToPreview()">Keep my plants instead</button></div>';
    } else {
      h += '<div class="actions">' +
        (result.totals.placed
          ? '<button class="gxbtn primary" onclick="gvGenApply()">Accept — add ' +
            plural(result.totals.placed, 'plant', 'plants') + ' to my beds</button>'
          : '<span class="small">Nothing could be placed. Adjust the seeds or garden size and generate again.</span>') +
        '<button class="gxbtn" onclick="gvGenEdit()">Change seeds or size</button>' +
        '<button class="gxbtn" onclick="gardenModalClose()">Discard</button></div>';
    }
    return h;
  }

  function doneHtml() {
    var h = '<h3>Layout applied</h3><p class="small">Added ' +
      plural(lastApply.added, 'planned plant', 'planned plants') +
      (lastApply.removed ? ', removed ' +
        plural(lastApply.removed, 'replaced record', 'replaced records') : '') +
      (lastApply.createdBed ? ', and saved "' + esc(lastApply.createdBed) +
        '" as a new bed' : '') +
      '. They are ordinary planned plants now: open a bed to move, remove or ' +
      'add plants until it looks like your garden.</p><div class="actions">';
    lastApply.bedNames.forEach(function (name, i) {
      h += '<button class="gxbtn' + (i === 0 ? ' primary' : '') +
        '" onclick="gvGenOpenBed(' + i + ')">Customise ' + esc(name) + '</button>';
    });
    h += '<button class="gxbtn" onclick="gvGenUndo()">Undo this apply</button>' +
      '<button class="gxbtn" onclick="gardenModalClose()">Done</button></div>';
    return h;
  }

  /* ----- actions ----- */

  function open() {
    css();
    draft = freshDraft();
    result = null; confirmApply = false; errors = []; lastApply = null;
    modal(step1Html());
  }
  window.gvGenOpen = open;
  window.gvGenMode = function (mode) { draft.mode = mode; errors = []; modal(step1Html()); };
  window.gvGenExisting = function (mode) { draft.existingMode = mode; };
  window.gvGenBed = function (el) {
    if (el && el.dataset) draft.bedIds[el.dataset.bed] = !!el.checked;
  };
  window.gvGenSize = function (field, value) { draft[field] = value; };
  window.gvGenSeedNum = function (i, field, value) {
    if (draft.seeds[i]) draft.seeds[i][field] = value;
  };
  window.gvGenSeedDrop = function (i) {
    draft.seeds.splice(i, 1);
    modal(step1Html());
  };
  window.gvGenAddInventory = function () {
    var have = {};
    draft.seeds.forEach(function (r) { have[r.name.toLowerCase()] = true; });
    inventoryRows(readStore(ENH_KEY)).forEach(function (r) {
      if (!have[r.name.toLowerCase()]) draft.seeds.push(r);
    });
    modal(step1Html());
  };
  function addKitVariety(v) {
    if (!v) return false;
    if (draft.seeds.some(function (r) { return r.k === v.k; })) return false;
    draft.seeds.push(kitRow(v));
    return true;
  }
  window.gvGenAddKit = function () {
    var sel = document.getElementById('ggen-kit');
    var v = kit() && sel ? kit().flat[+sel.value] : null;
    if (v && !addKitVariety(v)) { toast(v.n + ' is already in the list'); return; }
    modal(step1Html());
  };
  window.gvGenAddWholeKit = function () {
    if (!kit()) return;
    var added = 0;
    kit().flat.forEach(function (v) { if (addKitVariety(v)) added++; });
    toast(added ? 'Added ' + plural(added, 'variety', 'varieties') + ' from the kit'
      : 'The whole kit is already in the list');
    modal(step1Html());
  };
  window.gvGenAddManual = function () {
    var nameEl = document.getElementById('ggen-manual-name');
    var wantEl = document.getElementById('ggen-manual-want');
    var spEl = document.getElementById('ggen-manual-spacing');
    var name = nameEl ? text(nameEl.value).slice(0, 200) : '';
    if (!name) { toast('Type the variety name first'); return; }
    draft.seeds.push({
      source: 'manual', name: name, qtyText: '',
      want: wantEl ? wantEl.value : '', spacing: spEl ? spEl.value : ''
    });
    modal(step1Html());
  };

  window.gvGenGenerate = function () {
    var bs = beds(), s = S();
    errors = validateDraft(draft, bs);
    if (errors.length) { modal(step1Html()); return; }
    if (!window.GardenLayout) { toast('Layout engine unavailable'); return; }
    var input = buildInput(draft, bs, s ? s.plants : []);
    resultExisting = [];
    input.beds.forEach(function (b) {
      arr(b.existing).forEach(function (p) { resultExisting.push(p); });
    });
    result = window.GardenLayout.generateFromKit(input);
    confirmApply = false;
    modal(previewHtml());
  };
  window.gvGenEdit = function () { result = null; confirmApply = false; modal(step1Html()); };
  window.gvGenBackToPreview = function () {
    /* Backing out of a replacement keeps everything: switch to keep mode
     * and regenerate so the preview matches what applying would do. */
    draft.existingMode = 'keep';
    confirmApply = false;
    window.gvGenGenerate();
  };

  window.gvGenApply = function () {
    var s = S();
    if (!s || !result) return;
    var removals = removalsFor(draft, chosenBeds(draft, beds()), s.plants);
    if (removals.length && !confirmApply) {
      confirmApply = true;
      modal(previewHtml());
      return;
    }
    doApply(removals);
  };
  window.gvGenApplyConfirmed = function () {
    var s = S();
    if (!s || !result) return;
    doApply(removalsFor(draft, chosenBeds(draft, beds()), s.plants));
  };

  function doApply(removals) {
    var s = S();
    if (!s || !result || !result.placements.length) return;
    var snapshot = JSON.parse(JSON.stringify(s.plants || []));
    var createdBed = null, bedIdMap = {};

    if (draft.mode === 'size') {
      var name = text(draft.sizeName) || 'Garden';
      var bed = {
        name: name.slice(0, 80), kind: 'In-ground', north: 'top',
        l: posNum(draft.sizeL), w: posNum(draft.sizeW),
        area: posNum(draft.sizeL) * posNum(draft.sizeW),
        soil: '', crops: '', crop2: '', crop1: '', crop0: '', cropNext: '',
        cropYear: new Date().getFullYear(), mulch: false,
        notes: 'Created by the garden generator.'
      };
      if (typeof window.gsAddBed === 'function') {
        var saved = window.gsAddBed(bed);
        if (!saved) { toast('Could not save the new bed'); return; }
        bedIdMap[SIZE_BED_ID] = saved.id;
        createdBed = saved.name;
      } else {
        toast('Soil workspace unavailable — bed not created');
        return;
      }
    }

    var stamp = Date.now().toString(36);
    var records = result.placements.map(function (p, i) {
      var placement = Object.assign({}, p);
      if (bedIdMap[p.bedId]) placement.bedId = bedIdMap[p.bedId];
      var v = p.k ? varietyByKey(p.k) : null;
      var plan = v && kit() && typeof kit().plan === 'function' ? kit().plan(v) : null;
      return placementRecord(placement, v, plan, stamp + '-' + i);
    });

    s.plants = applyToPlants(s.plants, records, removals.map(function (p) { return p.id; }));
    saveH(); rer();

    var bedNames = [];
    records.forEach(function (r) {
      if (bedNames.indexOf(r.plotBed) < 0) bedNames.push(r.plotBed);
    });
    lastApply = {
      snapshot: snapshot,
      added: records.length,
      removed: removals.length,
      createdBed: createdBed,
      createdBedId: bedIdMap[SIZE_BED_ID] || null,
      bedNames: bedNames
    };
    result = null; confirmApply = false;
    toast('Added ' + plural(records.length, 'planned plant', 'planned plants'));
    modal(doneHtml());
  }

  window.gvGenUndo = function () {
    var s = S();
    if (!s || !lastApply) return;
    s.plants = lastApply.snapshot;
    if (lastApply.createdBedId && typeof window.gsRemoveBed === 'function') {
      window.gsRemoveBed(lastApply.createdBedId);
    }
    saveH(); rer();
    lastApply = null;
    toast('Generator apply undone — your garden is as it was');
    modal(step1Html());
  };

  window.gvGenOpenBed = function (i) {
    if (!lastApply) return;
    var name = lastApply.bedNames[i];
    var bed = beds().filter(function (b) { return b.name === name; })[0];
    if (bed && typeof window.gv7Plot === 'function') window.gv7Plot(bed);
    else toast('Open the visual garden to customise ' + name);
  };

  /* Entry card beside the visual-garden entry on the Garden tab, so the
   * headline flow is where gardeners already plan beds. */
  function inject() {
    try {
      css();
      var g = document.getElementById('garden');
      if (!g) return;
      var existingCard = document.getElementById('ggen-entry');
      var anchor = document.getElementById('gv7-entry');
      if (existingCard) {
        /* The visual-garden card is rebuilt on every render; keep this
         * card directly after it instead of drifting up the tab. */
        if (anchor && anchor.nextElementSibling !== existingCard) {
          anchor.insertAdjacentElement('afterend', existingCard);
        }
        return;
      }
      var card = '<div class="card" id="ggen-entry"><div class="label">Generate my garden</div>' +
        '<p class="small">Tell it the seeds you have — inventory, kit packs or typed in — ' +
        'and your garden size, and get a spaced, neighbour-aware layout to preview, ' +
        'accept and then customise.</p>' +
        '<div class="actions"><button class="gxbtn primary" onclick="gvGenOpen()">' +
        'Generate a layout</button></div></div>';
      var entry = document.getElementById('gv7-entry');
      if (entry) entry.insertAdjacentHTML('afterend', card);
      else {
        var hero = g.querySelector('.hero');
        if (hero) hero.insertAdjacentHTML('afterend', card);
      }
    } catch (e) { /* entry card is progressive enhancement */ }
  }
  api.open = open;
  if (window.GardenSections) {
    window.GardenSections.register('garden-generator-entry', 55, inject);
  }
  return api;
});
