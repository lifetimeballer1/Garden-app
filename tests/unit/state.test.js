'use strict';
/* State-management guards: one in-memory owner per store, cross-tab sync,
 * and no create-once cards freezing stale values. Behavioural coverage is
 * in tests/e2e/state-sync.spec.js; these pins stop the patterns returning. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', '..', name), 'utf8');

test('v4 input logging goes through the enhancements owner, not a direct write', () => {
  const v4 = read('garden-v4.js');
  assert.ok(v4.includes("window.gxAppendRecord(kind,rec)"),
    'gv4LogInput must append through gxAppendRecord so saveX cannot clobber it');
  const enh = read('garden-enhancements.js');
  assert.ok(enh.includes('window.gxAppendRecord = function (kind, record)'));
  assert.ok(enh.includes('X[kind].push(record);'));
});

test('every store adopts cross-tab writes instead of overwriting them', () => {
  assert.ok(read('index.html').includes("window.addEventListener('storage'"),
    'primary store must listen for storage events');
  assert.ok(read('garden-enhancements.js').includes("window.addEventListener('storage'"),
    'enhancements store must listen for storage events');
  assert.ok(read('garden-soil.js').includes("window.addEventListener('storage'"),
    'soil store must listen for storage events');
  assert.ok(read('garden-enhancements.js').includes('window.gxReloadFromStorage'));
  assert.ok(read('garden-soil.js').includes('window.gsReloadFromStorage'));
});

test('backup restore replaces the host state copy, not just window.S', () => {
  assert.ok(read('index.html').includes('window.gardenReplaceState=function(next)'));
  const enh = read('garden-enhancements.js');
  assert.ok(enh.includes('window.gardenReplaceState(restoredGarden)'));
  assert.ok(enh.includes('window.gsReloadFromStorage()'),
    'restore must refresh the soil module copy before the reload');
  assert.ok(!enh.includes('window.S = JSON.parse(changes.filter'),
    'the old split-brain assignment must not return');
});

test('health card recomputes on render instead of freezing at first paint', () => {
  const enh = read('garden-enhancements.js');
  assert.ok(!enh.includes("if (more && !document.getElementById('gx-health-card'))"),
    'create-once health card left the score stale');
  assert.ok(enh.includes("var healthBox = document.getElementById('gx-health-card');"));
});

test('soil saves refresh the host views, not only the open sheet', () => {
  const soil = read('garden-soil.js');
  for (const marker of ['save();refresh();gsBeds();', 'save();refresh();gsInputs();',
    'save();refresh();gsCompost();', 'save();refresh();gsManure();']) {
    assert.ok(soil.includes(marker), 'missing host refresh: ' + marker);
  }
});

test('compost update validates before mutating in-memory state', () => {
  const soil = read('garden-soil.js');
  const start = soil.indexOf('window.gsSaveCompostUpdate');
  const slice = soil.slice(start, start + 400);
  assert.ok(slice.indexOf('temp>200') < slice.indexOf("c.status=val('gcu-status')"),
    'a rejected temperature must not leave a half-applied status in memory');
});
