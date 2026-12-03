#!/usr/bin/env node
'use strict';

// Static regression checks only. These do not replace browser or iPhone QA.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const assert = (ok, message) => { if (!ok) throw new Error(message); };

const html = read('index.html');
const inline = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
assert(inline.length > 0, 'index.html must contain its inline application script');
inline.forEach((m, i) => new vm.Script(m[1], { filename: 'index.html:inline-' + (i + 1) }));

const scriptSources = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map(m => m[1]);
assert(scriptSources.length > 0, 'index.html must load application scripts');
for (const src of scriptSources) {
  if (/^(https?:)?\/\//i.test(src)) continue;
  const file = src.replace(/^\.\//, '');
  assert(fs.existsSync(path.join(root, file)), 'missing script referenced by index.html: ' + src);
  if (/\.js(?:\?|$)/i.test(file)) new vm.Script(read(file), { filename: file });
}
new vm.Script(read('sw.js'), { filename: 'sw.js' });
const manifest = JSON.parse(read('manifest.json'));
assert(manifest.name === 'Garden AI', 'manifest identity changed unexpectedly');

const screens = ['today', 'garden', 'soil', 'water', 'weather', 'journal', 'more'];
for (const id of screens) {
  assert(html.includes('id="' + id + '"') || html.includes("id='" + id + "'"), 'missing screen: ' + id);
}
assert(html.includes('window.gardenModalOpen=open'), 'host must expose the shared modal open API');
assert(html.includes('window.gardenModalClose=closeSheet'), 'host must expose the shared modal close API');
assert(html.includes("'garden-ai-enhancements-v1'") && html.includes("'garden-ai-soil-v1'"), 'reset must clear the separate enhancement and soil data stores');
assert(html.includes('window.location.reload()'), 'reset must reload modules after clearing their stored data');

for (const file of ['garden-enhancements.js', 'garden-v4.js', 'garden-v5.js', 'garden-seedkit.js', 'garden-plot.js', 'plant-picker.js', 'garden-soil.js']) {
  const source = read(file);
  assert(source.includes('gardenModalOpen') || source.includes('openSheet'), file + ' must use the shared app modal controller');
  assert(!/window\.open\s*\(/.test(source), file + ' must not call the browser window.open API for dialogs');
  assert(!/window\.close\s*\(/.test(source), file + ' must not call the browser window.close API for dialogs');
  assert(!/onclick=(['"])closeSheet\(\)\1/.test(source), file + ' contains an ambiguous inline close handler');
}
for (const file of ['index.html', 'garden-enhancements.js', 'garden-v4.js', 'garden-v5.js']) {
  assert(!/toISOString\(\)\.slice\(0,\s*10\)/.test(read(file)), file + ' contains a UTC-based date-only default');
}

console.log('Garden AI static checks passed.');
console.log('- Inline app and all referenced local JavaScript parse');
console.log('- Local script references and PWA shell are present');
console.log('- Manifest and primary screens are valid');
console.log('- Dialogs use the shared accessible modal controller');
console.log('- Date-only keys use local calendar dates');
console.log('Manual browser, backup/restore, offline and iPhone QA remains required.');
