/* Garden AI — season archive + rotation memory (UI).
 *
 * Wrap up a season into enhancements.seasons (see garden-seasons.js for the
 * pure logic), then let that memory surface where next season is planned:
 * a rotation warning in the plot planner and verdict labels in the variety
 * picker. Entry points: a card in More → Records, plus a dismissible
 * Nov–Jan card on Today (never for the basics preset).
 *
 * The seasonMemory feature switch hides every surface here and in the
 * picker/planner; archived seasons are preserved untouched while it is off.
 * Confirming a wrap-up writes a snapshot only — current plants stay put
 * unless the gardener explicitly ticks "clear finished plants".
 */
(function () {
  'use strict';
  if (window.__gsaLoaded) return;
  window.__gsaLoaded = true;

  function GS() { return window.GardenSeasons || null; }
  function S() { return (window.S && typeof window.S === 'object') ? window.S : null; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function jsArg(v) { return esc(JSON.stringify(String(v == null ? '' : v))); }
  function featureOn() {
    var s = S();
    return !window.GardenFeatures || window.GardenFeatures.isOn(s && s.settings, 'seasonMemory');
  }
  function preset() {
    var s = S();
    return window.GardenFeatures ? window.GardenFeatures.presetOf(s && s.settings) : 'custom';
  }
  function seasons() {
    if (window.gxSeasonStore) return window.gxSeasonStore.seasons();
    try {
      var x = JSON.parse(localStorage.getItem('garden-ai-enhancements-v1') || 'null');
      return x && Array.isArray(x.seasons) ? x.seasons : [];
    } catch (e) { return []; }
  }
  function harvest() {
    if (window.gxSeasonStore) return window.gxSeasonStore.harvest();
    try {
      var x = JSON.parse(localStorage.getItem('garden-ai-enhancements-v1') || 'null');
      return x && Array.isArray(x.harvest) ? x.harvest : [];
    } catch (e) { return []; }
  }
  function beds() {
    try {
      var x = JSON.parse(localStorage.getItem('garden-ai-soil-v1') || 'null');
      return x && Array.isArray(x.beds) ? x.beds : [];
    } catch (e) { return []; }
  }
  function plants() {
    var s = S();
    return s && Array.isArray(s.plants) ? s.plants : [];
  }
  function modal(html) {
    if (typeof window.gardenModalOpen === 'function') window.gardenModalOpen(html);
    else if (typeof window.openSheet === 'function') window.openSheet(html);
  }
  function toastMsg(x) { if (typeof window.toast === 'function') window.toast(x); }
  function rerender() { if (typeof window.render === 'function') { try { window.render(); } catch (e) {} } }
  function icon(name) { return typeof window.lineIcon === 'function' ? window.lineIcon(name) : ''; }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }
  function totalsText(crop) {
    var totals = Array.isArray(crop.harvestTotals) ? crop.harvestTotals : [];
    if (!totals.length) return 'no harvest logged';
    return totals.map(function (t) {
      return Number(t.amount).toLocaleString(undefined, { maximumFractionDigits: 3 }) + ' ' + t.unit;
    }).join(' + ') + ' harvested';
  }

  /* ---- helpers for the picker and plot planner ---------------------------
   * All return empty/null while season memory is off, so callers need no
   * switch logic of their own. Warnings are warn-only: nothing here blocks
   * planting. */
  function verdictLabelFor(variety) {
    var gs = GS();
    if (!gs || !featureOn()) return '';
    return gs.verdictLabel(gs.verdictFor(seasons(), variety));
  }
  function familyFor(crop) {
    var gs = GS();
    if (!gs) return '';
    return gs.resolveFamily(crop, window.GV6 || null);
  }
  function rotationWarningFor(bed, crop) {
    var gs = GS();
    if (!gs || !featureOn() || !bed) return null;
    /* No year cutoff: the most recent archive is the warning source, so a
     * December wrap-up already guards spring planning that same month. */
    return gs.rotationWarning(seasons(), {
      bedId: bed.id, bedName: bed.name,
      family: familyFor(crop)
    });
  }
  /* For add-plant surfaces with no bed chosen yet: which beds to avoid. */
  function rotationNoteFor(crop) {
    var gs = GS();
    if (!gs || !featureOn()) return '';
    var family = familyFor(crop);
    var grown = gs.rotationBeds(seasons(), family);
    if (!grown.length) return '';
    var names = grown.map(function (b) { return b.bedName; }).join(', ');
    return gs.familyLabel(family) + ' grew in ' + names + ' in ' + grown[0].year +
      ' — a different bed this year invites less disease.';
  }
  window.GardenSeasonArchive = {
    seasons: seasons,
    verdictLabelFor: verdictLabelFor,
    rotationWarningFor: rotationWarningFor,
    rotationNoteFor: rotationNoteFor
  };

  /* ---- wrap-up review ------------------------------------------------------ */
  var draft = null; /* { year, verdicts: {}, varieties: [] } */

  function draftSnapshot() {
    return GS().buildSnapshot({
      year: draft.year,
      wrappedAt: todayStr(),
      plants: plants(),
      beds: beds(),
      harvest: harvest(),
      verdicts: draft.verdicts,
      kit: window.GV6 || null
    });
  }

  function verdictButtons(variety) {
    var idx = draft.varieties.indexOf(variety);
    var current = draft.verdicts[variety] || '';
    return '<span class="gsa-verdicts" role="group" aria-label="Verdict for ' + esc(variety) + '">' +
      GS().verdicts.map(function (v) {
        var on = current === v;
        return '<button type="button" class="gxbtn gsa-verdict' + (on ? ' primary' : '') +
          '" data-vidx="' + idx + '" data-verdict="' + esc(v) + '" aria-pressed="' + on +
          '" onclick="gsaVerdict(' + idx + ',' + jsArg(v) + ')">' + esc(v) + '</button>';
      }).join('') + '</span>';
  }

  window.gsaVerdict = function (idx, verdict) {
    if (!draft) return;
    var variety = draft.varieties[idx];
    if (!variety) return;
    /* Tapping the chosen verdict again clears it — verdicts stay optional. */
    if (draft.verdicts[variety] === verdict) delete draft.verdicts[variety];
    else draft.verdicts[variety] = verdict;
    var buttons = document.querySelectorAll('.gsa-verdict[data-vidx="' + idx + '"]');
    buttons.forEach(function (b) {
      var on = draft.verdicts[variety] === b.getAttribute('data-verdict');
      b.classList.toggle('primary', on);
      b.setAttribute('aria-pressed', String(on));
    });
  };

  function wrapUp(year) {
    var gs = GS();
    if (!gs || !featureOn()) return;
    var targetYear = Number(year) || gs.wrapYearFor(new Date());
    var existing = gs.seasonForYear(seasons(), targetYear);
    draft = {
      year: targetYear,
      verdicts: existing ? Object.assign({}, existing.verdicts) : {},
      varieties: []
    };
    var snap = draftSnapshot();
    snap.beds.forEach(function (bed) {
      bed.crops.forEach(function (crop) {
        if (draft.varieties.indexOf(crop.variety) < 0) draft.varieties.push(crop.variety);
      });
    });

    var h = '<h3>' + icon('history') + 'Wrap up the ' + targetYear + ' season</h3>';
    if (!snap.beds.length) {
      h += '<div class="empty">Nothing to wrap up for ' + targetYear +
        ' yet — no crops or harvests are recorded for that year. ' +
        'When the season has something in it, this review fills itself in from your plants and harvest log.</div>' +
        '<div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';
      modal(h);
      return;
    }
    h += '<p class="small">Everything below is pre-filled from your plants and harvest log. ' +
      'Tap a verdict per variety if you want — great, ok or skip — or leave them blank. ' +
      'Confirming saves this as the ' + targetYear + ' archive; your current plants stay exactly as they are.</p>';
    snap.beds.forEach(function (bed) {
      h += '<div class="section">' + esc(bed.bedName) + '</div><div class="card"><div class="gxlist">';
      bed.crops.forEach(function (crop) {
        var bits = [totalsText(crop)];
        if (crop.firstHarvest) bits.push('first picked ' + crop.firstHarvest);
        bits.push(crop.family ? GS().familyLabel(crop.family) : 'family unknown');
        h += '<div><div class="row"><b>' + esc(crop.variety) + '</b>' + verdictButtons(crop.variety) +
          '</div><div class="small">' + esc(bits.join(' · ')) + '</div></div>';
      });
      h += '</div></div>';
    });
    var finished = plants().filter(function (p) { return /^finished$/i.test(String(p.stage || '').trim()); }).length;
    if (finished) {
      h += '<label class="small" style="display:flex;gap:8px;align-items:flex-start;margin-top:12px">' +
        '<input type="checkbox" id="gsa-clear-finished" style="margin-top:2px"> ' +
        '<span>Also clear ' + finished + ' finished plant' + (finished === 1 ? '' : 's') +
        ' from the garden (off by default — the archive alone deletes nothing)</span></label>';
    }
    h += '<div class="actions" style="margin-top:12px">' +
      '<button class="gxbtn primary" onclick="gsaConfirm()">' +
      (existing ? 'Update the ' + targetYear + ' archive' : 'Save the ' + targetYear + ' archive') + '</button>' +
      '<button class="gxbtn" onclick="gsaArchive()">Cancel</button></div>';
    modal(h);
  }
  window.gsaWrapUp = wrapUp;

  window.gsaConfirm = function () {
    var gs = GS();
    if (!gs || !draft || !window.gxSeasonStore) return;
    var snap = draftSnapshot();
    if (!snap.beds.length) { toastMsg('Nothing recorded for ' + draft.year + ' to archive'); return; }
    window.gxSeasonStore.saveSeasons(gs.upsertSeason(seasons(), snap));
    var clearBox = document.getElementById('gsa-clear-finished');
    var cleared = 0;
    if (clearBox && clearBox.checked) {
      var s = S();
      var before = plants().length;
      s.plants = plants().filter(function (p) { return !/^finished$/i.test(String(p.stage || '').trim()); });
      cleared = before - s.plants.length;
      if (typeof window.save === 'function') window.save();
    }
    var year = draft.year;
    draft = null;
    toastMsg(year + ' season archived' + (cleared ? ' · ' + cleared + ' finished plant' + (cleared === 1 ? '' : 's') + ' cleared' : ''));
    rerender();
    archiveView();
  };

  /* ---- archive view --------------------------------------------------------- */
  function archiveView() {
    var gs = GS();
    if (!gs || !featureOn()) return;
    var list = gs.normalizeSeasons(seasons()).slice().reverse();
    var year = gs.wrapYearFor(new Date());
    var existing = gs.seasonForYear(list, year);
    var h = '<h3>' + icon('history') + 'Season memory</h3>' +
      '<p class="small">Each wrapped-up season is a frozen record of what grew where, what it yielded, ' +
      'and whether it earned another year. Next season, the plot planner warns before a family repeats ' +
      'in the same bed, and the variety picker shows your verdicts.</p>' +
      '<div class="actions"><button class="gxbtn primary" onclick="gsaWrapUp()">' +
      (existing ? 'Update the ' + year + ' wrap-up' : 'Wrap up the ' + year + ' season') + '</button></div>';
    if (!list.length) {
      h += '<div class="empty" style="margin-top:12px">No seasons archived yet. Wrap up this season and ' +
        'next year\'s planning starts smarter.</div>';
    }
    list.forEach(function (season) {
      h += '<div class="section">' + season.year + (season.wrappedAt ? ' · wrapped ' + esc(season.wrappedAt) : '') + '</div>';
      if (!season.beds.length) h += '<div class="card"><p class="small">No crops recorded.</p></div>';
      season.beds.forEach(function (bed) {
        h += '<div class="card"><div class="label">' + esc(bed.bedName) + '</div><div class="gxlist">' +
          bed.crops.map(function (crop) {
            var label = gs.verdictLabel(gs.verdictFor([season], crop.variety));
            return '<div><div class="row"><b>' + esc(crop.variety) + '</b>' +
              (label ? '<span class="small">' + esc(label) + '</span>' : '') + '</div>' +
              '<div class="small">' + esc(totalsText(crop)) + ' · ' +
              esc(crop.family ? gs.familyLabel(crop.family) : 'family unknown') + '</div></div>';
          }).join('') + '</div></div>';
      });
    });
    h += '<div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';
    modal(h);
  }
  window.gsaArchive = archiveView;

  window.gsaDismiss = function () {
    var s = S(), gs = GS();
    if (s && gs) {
      s.settings = s.settings || {};
      s.settings.seasonWrapDismissedYear = gs.wrapYearFor(new Date());
      if (typeof window.save === 'function') window.save();
    }
    rerender();
  };

  /* ---- entry points ---------------------------------------------------------- */
  function inject() {
    try {
      var gs = GS();
      var more = document.getElementById('more-records');
      var existingCard = document.getElementById('gsa-card');
      if (!gs || !featureOn()) {
        if (existingCard) existingCard.remove();
        var todayCard = document.getElementById('gsa-today-card');
        if (todayCard) todayCard.remove();
        return;
      }
      if (more) {
        var list = gs.normalizeSeasons(seasons());
        var latest = list.length ? list[list.length - 1] : null;
        var card = existingCard || document.createElement('div');
        card.id = 'gsa-card';
        card.className = 'card';
        card.innerHTML = '<div class="label">Season memory</div>' +
          '<p class="small">' + (latest
            ? 'Last archived: ' + latest.year + '. Rotation warnings and variety verdicts are on for next season.'
            : 'Wrap up a season once, and next year the app remembers what grew where — and what earned another year.') +
          '</p><div class="actions"><button class="gxbtn" onclick="gsaArchive()">' +
          icon('history') + 'Open season memory</button>' +
          '<button class="gxbtn" onclick="gsaWrapUp()">Wrap up ' + gs.wrapYearFor(new Date()) + '</button></div>';
        if (!existingCard) more.appendChild(card);
      }
      /* Dismissible Nov–Jan Today card; basics preset never sees it. */
      var today = document.getElementById('today');
      if (today && !document.getElementById('gsa-today-card')) {
        var s = S();
        var show = gs.shouldPrompt({
          now: new Date(),
          plants: plants(),
          harvest: harvest(),
          seasons: seasons(),
          dismissedYear: s && s.settings ? s.settings.seasonWrapDismissedYear : null,
          featureOn: featureOn(),
          preset: preset()
        });
        if (show) {
          var year = gs.wrapYearFor(new Date());
          var prompt = document.createElement('section');
          prompt.id = 'gsa-today-card';
          prompt.className = 'card';
          prompt.innerHTML = '<div class="label">Season memory</div>' +
            '<p class="small"><b>Wrap up the ' + year + ' season?</b> One review, pre-filled from your ' +
            'plants and harvest log, and next year\'s planning remembers what grew where. ' +
            'Nothing is deleted.</p>' +
            '<div class="actions"><button class="gxbtn primary" onclick="gsaWrapUp()">Wrap up ' + year + '</button>' +
            '<button class="gxbtn" onclick="gsaDismiss()">Not now</button></div>';
          var focus = document.getElementById('do-first');
          if (focus && focus.parentNode === today) today.insertBefore(prompt, focus);
          else today.appendChild(prompt);
        }
      }
    } catch (e) { /* never break host render */ }
  }

  if (window.GardenSections) window.GardenSections.register('season-archive', 15, inject);
})();
