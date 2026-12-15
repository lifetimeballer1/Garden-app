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
new vm.Script(read('garden-context.js'), { filename: 'garden-context.js' });
new vm.Script(read('garden-intelligence.js'), { filename: 'garden-intelligence.js' });
const manifest = JSON.parse(read('manifest.json'));
assert(manifest.name === 'Garden AI', 'manifest identity changed unexpectedly');
assert(manifest.theme_color === '#F4EFE2' && manifest.background_color === '#F4EFE2', 'manifest must use the daylight seed-packet colors');
assert(html.includes('id="themeInput"') && html.includes('function applyTheme()') && html.includes('function themeSave(value)'), 'Auto, Daylight and Night theme controls must be present and persistent');

const screens = ['today', 'garden', 'soil', 'water', 'weather', 'journal', 'more'];
for (const id of screens) {
  assert(html.includes('id="' + id + '"') || html.includes("id='" + id + "'"), 'missing screen: ' + id);
}
const navTabs = [...html.matchAll(/data-tab=["']([^"']+)["']/g)].map(m => m[1]);
assert(navTabs.length >= 5, 'primary navigation must expose its expected tabs');
for (const id of navTabs) {
  assert(screens.includes(id), 'navigation tab has no registered screen: ' + id);
}
assert(html.includes('window.GardenSections={register:function(name,order,fn)') && html.includes('window.GardenSections.render()'), 'Today and extension sections must use the deterministic host registry');
assert(html.includes("document.addEventListener('DOMContentLoaded',function(){render()},{once:true})"), 'host must render again after deferred modules have loaded');
assert(html.includes('function hasWaterHistory(p)') && html.includes('if(!p||isPlanned(p)||!hasWaterHistory(p))return null'), 'watering score must remain unknown without a recorded watering');
assert(html.includes('No watering has been logged for this crop'), 'missing watering history must produce a soil-check task, not a guessed watering task');
assert(html.includes('if(forecastFresh()&&fr>=.75)') && html.includes('rainAhead=wateringRainAhead()'), 'stale forecast data must not drive watering advice or queue status');
assert(html.includes('No watering history is recorded. Check soil at root depth'), 'watering queue must explain missing history');
assert(html.includes('rain:Array.isArray(S.rain)?S.rain:[]') && html.includes('function wateringWhy(p,pred)'), 'watering estimate must use logged rain and explain itself');
assert(html.includes("bed.kind==='Grow bag'") && html.includes('function effectiveMulch(p,bed)'), 'grow bags and bed mulch must feed the watering estimate');
assert(html.includes('./garden-location.js') && html.includes('function placeSearch(') && html.includes('id="placeQuery"'), 'friendly place lookup must load and render in Settings');
assert(html.includes('id="frostLastInput"') && html.includes('frostLogToday'), 'editable frost dates and actual-frost logging must render in Settings');
assert(html.includes('./garden-backup.js') && html.includes('id="last-backup"') && html.includes("gxCsv(\\'harvest\\')"), 'backup safety surface must load and render');
assert(html.includes('./garden-calendar.js') && html.includes('onclick="gxCalendar()"') && html.includes('onclick="gxPrintPlan()"') && html.includes('@media print') && html.includes('#season-print'), 'calendar/print export must load, render in More, and carry print CSS');
assert(read('sw.js').includes('./garden-calendar.js'), 'offline shell must precache the calendar module');
assert(read('plant-picker.js').includes('seedStatusFor') && read('garden-enhancements.js').includes('window.gxCalendar') && read('garden-enhancements.js').includes('window.gxPrintPlan'), 'seed linkage and calendar/print handlers must be wired');
assert(html.includes("if(growingPlants().length)a.push({id:'soil'"), 'a garden with nothing in the ground must not ask for a soil check');
assert(html.includes("if(isPlanned(p))return['Not planted','']"), 'a planned crop is not in the ground and must not ask for a soil check');
assert(!html.includes("plants:[{id:'tomato'") && html.includes('function isDemoPlant(p)'), 'a fresh install must start with an empty garden, and stored demo crops must be recognised and removed');
assert(html.includes('window.goTab=goTab'), 'tab navigation must expose the shared goTab handler');
assert(html.includes("document.querySelectorAll('.nav button').forEach(b=>b.onclick=()=>goTab(b.dataset.tab))"), 'every primary navigation button must receive a click handler');
assert(html.includes("b.onclick=()=>goTab('more')"), 'secondary pages must provide a working back-to-More action');
assert(html.includes('./garden-context.js') && html.includes('./garden-intelligence.js'), 'shared context and intelligence modules must load');
const externalScriptCount = html.split('<script src=').length - 1;
const scriptCloseCount = html.split('</script>').length - 1;
assert(externalScriptCount >= 9 && scriptCloseCount >= externalScriptCount + 1, 'all deferred external script tags must be explicitly closed');
for (const file of ['garden-enhancements.js','garden-v4.js','garden-v5.js','garden-seedkit.js','garden-plot.js','garden-soil.js']) {
  assert(!/window\.render\s*=\s*function/.test(read(file)), file + ' must not wrap the host render function');
  assert(!/setTimeout\(inject/.test(read(file)), file + ' must not inject screen sections on a delayed timer');
}
const swCacheMatch = read('sw.js').match(/const CACHE\s*=\s*'garden-ai-v(\d+)'/);
assert(swCacheMatch && Number(swCacheMatch[1]) >= 58, 'service worker cache must be versioned at v58 or later for the new modules');
assert(read('sw.js').includes('./garden-context.js') && read('sw.js').includes('./garden-intelligence.js'), 'offline shell must precache both intelligence modules');
assert(html.includes('window.gardenModalOpen=open'), 'host must expose the shared modal open API');
assert(html.includes('window.gardenModalClose=closeSheet'), 'host must expose the shared modal close API');
assert(html.includes("'garden-ai-enhancements-v1'") && html.includes("'garden-ai-soil-v1'"), 'reset must clear the separate enhancement and soil data stores');
assert(html.includes('window.location.reload()'), 'reset must reload modules after clearing their stored data');
const backup = read('garden-enhancements.js');
assert(backup.includes("version: 5") && backup.includes("'garden-ai-soil-v1'"), 'full backup must include a versioned soil-record snapshot');
assert(backup.includes('soil: isObj(soil) ? soil : { beds: [], tests: [], inputs: [], compost: [], manure: [], seasonChecks: {} }'), 'full backup must preserve an empty soil store as an explicit snapshot');
assert(backup.includes("Object.prototype.hasOwnProperty.call(j, 'soil')"), 'restore must distinguish older backups without soil from new backups with an empty soil store');
assert(backup.includes('normalizeBackupEnhancements') && backup.includes('normalizeBackupSoil'), 'restore must normalize enhancement and soil schemas');
assert(backup.includes('!recognized') && backup.includes('!Array.isArray(source[keys[i]])'), 'restore must reject empty or malformed enhancement/soil sections');
assert(backup.includes('hasEnhancementField && !hasEnh'), 'restore must reject malformed enhancement sections instead of partially importing them');
assert(backup.includes('if (hasEnh) LEGACY_KEYS.forEach'), 'soil-only and garden-only restores must preserve unrelated legacy toolkit records');
assert(backup.includes('window.confirm('), 'restore must ask before replacing local records');
assert(backup.includes('previous.forEach(function (x)'), 'restore must attempt rollback if a storage write fails');
assert(backup.includes('window.location.reload()'), 'restore must reload modules after replacing their stored state');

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

const contextSource = read('garden-context.js');
assert(contextSource.includes("var PRIMARY = 'garden-ai-v6'"), 'Garden Context must read the current primary store');
assert(contextSource.includes("var SOIL = 'garden-ai-soil-v1'"), 'Garden Context must read the existing soil store');
assert(contextSource.includes("var ENHANCEMENTS = 'garden-ai-enhancements-v1'"), 'Garden Context must read the existing enhancements store');
assert(contextSource.includes('readOnly: true'), 'Garden Context must declare read-only behavior');
assert(contextSource.includes('compostPileTracker') && contextSource.includes('compostRecords'), 'the two existing compost workflows must remain separate');
assert(contextSource.includes("status: 'invalid'") && contextSource.includes("status: 'absent'"), 'Garden Context must distinguish invalid and absent sources');
// Exercise the adapter against isolated stores and prove it never writes.
const sandboxStores = new Map([
  ['garden-ai-v6', JSON.stringify({ settings: { city: 'Rogersville', zone: '7b/8a', lat: 34.8265, piles: [{ id: 'pile-1' }] }, plants: [{ id: 'tomato' }], rain: [], water: [], journal: [], done: {}, weather: null, lastWeather: 0 })],
  ['garden-ai-soil-v1', JSON.stringify({ beds: [{ id: 'bed-1' }], tests: [], inputs: [], compost: [{ id: 'compost-1' }], manure: [], seasonChecks: {} })],
  ['garden-ai-enhancements-v1', '{broken-json']
]);
let storageWrites = 0;
const contextWindow = { localStorage: { getItem: key => sandboxStores.has(key) ? sandboxStores.get(key) : null, setItem: () => { storageWrites++; } } };
vm.runInNewContext(contextSource, { window: contextWindow, Date, JSON, Number, Array, Object });
const snapshot = contextWindow.GardenContext.read();
assert(snapshot.readOnly === true && snapshot.schemaVersion === 1, 'context snapshot must identify its read-only contract');
assert(snapshot.sources.garden.status === 'valid' && snapshot.garden.plants.length === 1, 'context must read primary garden records');
assert(snapshot.sources.soil.status === 'valid' && snapshot.soil.beds.length === 1, 'context must read soil records');
assert(snapshot.sources.enhancements.status === 'invalid', 'context must report malformed enhancement storage without hiding it');
assert(snapshot.garden.compostPileTracker.length === 1 && snapshot.soil.compostRecords.length === 1, 'compost sources must remain separately addressable');
assert(storageWrites === 0, 'context reads must never write or migrate local storage');
// Malformed timestamps must not make the whole context snapshot fail.
sandboxStores.set('garden-ai-v6', JSON.stringify({ settings: {}, plants: [], rain: [], water: [], journal: [], done: {}, weather: {}, lastWeather: 1e100 }));
const malformedTimeSnapshot = contextWindow.GardenContext.read();
assert(malformedTimeSnapshot.garden.weather.lastUpdatedAt === null && malformedTimeSnapshot.garden.weather.stale === null, 'invalid weather timestamps must be represented as unknown');
// Returned records are snapshots, not live references to localStorage data.
sandboxStores.set('garden-ai-v6', JSON.stringify({ settings: {}, plants: [{ id: 'tomato', name: 'Tomato' }], rain: [], water: [], journal: [], done: {}, weather: null, lastWeather: 0 }));
const isolatedSnapshot = contextWindow.GardenContext.read();
isolatedSnapshot.garden.plants[0].name = 'changed in consumer';
const reread = contextWindow.GardenContext.read();
assert(reread.garden.plants[0].name === 'Tomato', 'consumer edits must not mutate stored source records');

const intelligenceSource = read('garden-intelligence.js');
assert(intelligenceSource.includes('requiresUserApproval: true') && intelligenceSource.includes('readOnly: true'), 'intelligence must be advisory and read-only');
const intelligenceWindow = {};
vm.runInNewContext(intelligenceSource, { window: intelligenceWindow, Date, Number, String, Array, Object, Math });
const engine = intelligenceWindow.GardenIntelligence;
const sample = engine.analyze({
  sources: {
    garden: { status: 'valid', key: 'garden-ai-v6' },
    soil: { status: 'valid', key: 'garden-ai-soil-v1' },
    enhancements: { status: 'valid', key: 'garden-ai-enhancements-v1' }
  },
  garden: {
    plants: [{ id: 'tomato' }],
    weather: { payload: { daily: {} }, stale: false, lastUpdatedAt: '2026-12-03T10:00:00.000Z' },
    compostPileTracker: [{ id: 'chips-1', started: '2026-01-01' }]
  },
  soil: {
    beds: [{ id: 'bed-1' }],
    tests: [{ id: 'test-1', date: '2026-10-01', pRating: 'Very high', recommendations: 'No phosphorus needed' }],
    compostRecords: [{ id: 'compost-1', status: 'Finished' }],
    manureRecords: []
  }
}, { now: '2026-12-03T12:00:00.000Z' });
assert(sample.readOnly && sample.mode === 'evidence-first-local-rules', 'engine must disclose its mode and read-only contract');
assert(sample.insights.some(x => x.id === 'soil-phosphorus-high' && x.evidence.some(e => e.recordId === 'test-1')), 'high phosphorus guidance must cite the triggering soil test');
assert(sample.insights.some(x => x.id === 'compost-finished-review'), 'finished compost must not be treated as safety-certified');
assert(sample.insights.some(x => x.id === 'wood-chip-use-review'), 'wood-chip guidance must be evidence-linked');

const pileContext = engine.analyze({
  sources:{garden:{status:'valid'},soil:{status:'valid'},enhancements:{status:'valid'}},
  garden:{plants:[],weather:{payload:{daily:{}},stale:false},compostPileTracker:[
    {id:'dry-pile',name:'Chip pile',moisture:20,n:false,readings:[{date:'2026-11-01',temp:88}]},
    {id:'wet-pile',name:'Leaf pile',moisture:85,n:true,readings:[{date:'2026-12-02',temp:105}]}
  ]},
  soil:{beds:[],tests:[],compostRecords:[],manureRecords:[]}
},{now:'2026-12-03T12:00:00.000Z'});
assert(pileContext.insights.some(x=>x.id==='wood-pile-dry-dry-pile'&&x.evidence.some(e=>e.field==='moisture'&&e.value===20)),'dry pile advice must cite its saved moisture reading');
assert(pileContext.insights.some(x=>x.id==='wood-pile-wet-wet-pile'),'very wet piles must get airflow/dry-brown guidance');
assert(pileContext.insights.some(x=>x.id==='wood-pile-nitrogen-dry-pile'),'a pile with no nitrogen addition logged must get conditional blend guidance');
assert(pileContext.insights.some(x=>x.id==='wood-pile-temperature-dry-pile'),'stale temperature logs must prompt a fresh observation without claiming readiness');
assert(!pileContext.insights.some(x=>x.id==='wood-pile-dry-wet-pile'),'wet piles must not also be classified as dry');
const unknownPileContext = engine.analyze({
  sources:{garden:{status:'valid'},soil:{status:'valid'},enhancements:{status:'valid'}},
  garden:{plants:[],weather:{payload:{daily:{}},stale:false},compostPileTracker:[{id:'unknown',moisture:'',n:true,readings:[]}]},
  soil:{beds:[],tests:[],compostRecords:[],manureRecords:[]}
},{now:'2026-12-03T12:00:00.000Z'});
assert(!unknownPileContext.insights.some(x=>x.id.indexOf('wood-pile-dry-')===0||x.id.indexOf('wood-pile-wet-')===0),'missing pile moisture must remain unknown, not be guessed');

const seasonalSample = engine.analyze({ sources:{garden:{status:'valid'},soil:{status:'valid'},enhancements:{status:'valid'}}, garden:{plants:[],weather:{payload:{daily:{}},stale:false}}, soil:{beds:[],tests:[],compostRecords:[],manureRecords:[]} }, {now:'2026-12-03T12:00:00.000Z',season:{phase:'Early winter',date:new Date('2026-12-03T12:00:00.000Z'),city:'Rogersville',zone:'7b/8a',tasks:[['bed-observation','Inspect beds while the garden rests','Check drainage and keep beds covered.']]}});
assert(seasonalSample.insights.some(x=>x.id==='seasonal-focus'&&x.title.indexOf('Early winter')===0),'advisor must produce a season-aware insight when a location-based profile is supplied');
assert(seasonalSample.insights.find(x=>x.id==='seasonal-focus').evidence.some(x=>x.field==='zone'&&x.value==='7b/8a'),'seasonal advice must expose the saved zone used');
assert(sample.insights.every(x => x.requiresUserApproval && x.action === null), 'recommendations must require user approval and expose no automatic action');
const emptySample = engine.analyze({
  sources: { garden: { status: 'valid' }, soil: { status: 'valid' }, enhancements: { status: 'valid' } },
  garden: { plants: [], weather: { payload: null, stale: null } },
  soil: { beds: [], tests: [], compostRecords: [], manureRecords: [] }
}, { now: '2026-12-03T12:00:00.000Z' });
assert(!emptySample.insights.some(x => x.id.indexOf('soil-test') === 0), 'missing soil tests must not create advisor prompts or warnings');
assert(!emptySample.dataGaps.some(x => x.id.indexOf('soil-test') === 0), 'missing soil tests must not be reported as a data gap');
assert(emptySample.insights.every(x => x.evidence.every(e => e.value === null || e.value !== undefined)), 'evidence values must be explicit');
const plantSample = engine.analyze({
  sources: { garden: { status: 'valid' }, soil: { status: 'valid' }, enhancements: { status: 'valid' } },
  garden: {
    plants: [
      { id: 'active-1', name: 'Tomato', stage: 'Growing', moisture: 25 },
      { id: 'plan-1', name: 'Planned kale', stage: 'Planned', moisture: 20 }
    ],
    weather: { payload: { daily: { hi: [95], rain: [0.8] } }, stale: false },
    rain: [], compostPileTracker: []
  },
  soil: { beds: [], tests: [], compostRecords: [], manureRecords: [] },
  enhancements: {
    harvest: [{ id: 'h1', ts: Date.parse('2026-12-01T12:00:00Z') }],
    pests: [{ id: 'p1', ts: Date.parse('2026-12-02T12:00:00Z') }]
  }
}, { now: '2026-12-03T12:00:00.000Z' });
assert(plantSample.insights.some(x => x.id === 'crop-moisture-low' && x.evidence.some(e => e.recordId === 'active-1')), 'low crop moisture must become an evidence-linked insight');
assert(!plantSample.insights.some(x => x.id === 'crop-moisture-low' && x.evidence.some(e => e.recordId === 'plan-1')), 'planned crops must not produce watering signals');
assert(plantSample.insights.some(x => x.id === 'heat-water-demand'), 'a 95°F forecast high must raise a water-demand insight');
assert(!plantSample.insights.some(x => x.id === 'rain-forecast-hold'), 'rain hold must not appear while a crop is dry');
assert(plantSample.insights.some(x => x.id === 'harvest-log-review'), 'recent harvest logs must be surfaced');
assert(plantSample.insights.some(x => x.id === 'pest-log-review'), 'recent pest observations must be surfaced');

const rainSample = engine.analyze({
  sources: { garden: { status: 'valid' }, soil: { status: 'valid' }, enhancements: { status: 'valid' } },
  garden: { plants: [{ id: 'ok', name: 'Pepper', stage: 'Growing', moisture: 60 }], weather: { payload: { daily: { rain: [0.3, 0.3] } }, stale: false } },
  soil: { beds: [], tests: [], compostRecords: [], manureRecords: [] }
}, { now: '2026-12-03T12:00:00.000Z' });
assert(rainSample.insights.some(x => x.id === 'rain-forecast-hold' && x.evidence.some(e => e.field === 'rain7')), 'forecast rain must produce an evidence-linked hold-off insight');

const calendarSample = engine.analyze({
  sources: { garden: { status: 'valid' }, soil: { status: 'valid' }, enhancements: { status: 'valid' } },
  garden: { plants: [], weather: { payload: null, stale: null } },
  soil: { beds: [], tests: [], compostRecords: [], manureRecords: [] }
}, { now: '2026-12-03T12:00:00.000Z', calendar: [{ x: { n: 'Radish' }, st: 'soon' }] });
assert(calendarSample.insights.some(x => x.id === 'sowing-window-open' && x.evidence.some(e => e.field === 'status')), 'an open or soon sowing window must become an evidence-linked insight');

const staleForecastSample = engine.analyze({
  sources: { garden: { status: 'valid' }, soil: { status: 'valid' }, enhancements: { status: 'valid' } },
  garden: { plants: [], weather: { payload: { daily: { hi: [95], rain: [1.2] } }, stale: true } },
  soil: { beds: [], tests: [], compostRecords: [], manureRecords: [] }
}, { now: '2026-12-03T12:00:00.000Z' });
assert(!staleForecastSample.insights.some(x => x.id === 'rain-forecast-hold' || x.id === 'heat-water-demand'), 'stale forecasts must not drive Garden Advisor recommendations');

const soilWorkspace = read('garden-soil.js');
const todaySource = read('index.html');
const winterModule = read('garden-v5.js');
const inputGuidance = read('garden-v4.js');
assert(!soilWorkspace.includes('Record a soil test.') && !soilWorkspace.includes('No soil test linked.'), 'soil workspace must not require lab tests for a useful plan');
assert(soilWorkspace.includes('Lab reports are optional') && soilWorkspace.includes('Observation-based plan'), 'soil workspace must explain its observation-first fallback');
assert(!/soil-test.{0,35}(Get the soil test done|Take or review a soil test)/i.test(soilWorkspace), 'seasonal soil checklist must not schedule lab testing as required work');
assert(!winterModule.includes('soil test'), 'winter weekly and monthly priorities must not depend on lab testing');
assert(!inputGuidance.includes('soil-test rate') && !inputGuidance.includes('soil test identifies'), 'amendment guidance must not make lab testing the sole path to action');
assert(soilWorkspace.includes('window.GardenSeasonProfile=Object.freeze({read:seasonProfile})'),'soil season profile must be exposed as the shared season source');
assert(todaySource.includes('function gardenAdvisorCard()')&&todaySource.includes('gardenAdvisorCard()')&&todaySource.includes('id="garden-advisor-details"'),'Today screen must render the shared Garden Advisor in its collapsed section');
assert(todaySource.includes('GardenSeasonProfile.read()')&&todaySource.includes('GardenIntelligence.analyze(context,{season,calendar:cal})'),'Today Advisor must use saved-location seasonal profile and evidence engine');
assert(todaySource.includes('function taskEvidence(x)')&&todaySource.includes('class="task-why"'),'every Today task must expose its "Why / based on what" evidence');
assert(todaySource.includes('function quickTask(id,action)')&&todaySource.includes('function quickActions(x)'),'Today tasks must keep their one-tap logging actions');
assert(!todaySource.includes('Other things to review')&&!todaySource.includes('seasonal.map(x=>'),'the Advisor card must not repeat the ranked Today list');
const todoSource = read('garden-todo.js');
assert(todoSource.includes('function tagsFor(id)')&&todoSource.includes('function evidenceOf(insight)'),'the to-do engine must turn Advisor insights into task evidence');
assert(todoSource.includes("id: 'seasonal-soil'"),'the seasonal soil checklist must arrive as one grouped job');
assert(todoSource.includes('wateredToday')&&todoSource.includes('tappedToday')&&todoSource.includes('harvestedRecently'),'a job already logged today must not be asked for again');
const verdictSource = read('garden-bed-verdict.js');
assert(verdictSource.includes("readOnly: true")&&verdictSource.includes('function build(context, options)'),'the bed verdict must be read-only and testable');
assert(soilWorkspace.includes('function verdictPanel()')&&soilWorkspace.includes('GardenBedVerdict.build'),'the Soil workspace must render bed verdicts from their module');
assert(read('sw.js').includes('./garden-bed-verdict.js'),'offline shell must precache the bed verdict module');
assert(read('garden-enhancements.js').includes('window.gxQuickHarvest')&&read('garden-enhancements.js').includes('window.gxRecentFor'),'one-tap capture must write into and read the existing harvest and pest records');
const plotSource = read('garden-plot.js');
assert(plotSource.includes('stop-color="var(--map-soil-top)"') && plotSource.includes('var(--map-dot-ok-bg)') && plotSource.includes('var(--map-space)'), 'visual garden surfaces and status marks must use the active theme tokens');
assert(!plotSource.includes('fill="#2f2418"') && plotSource.includes('gvp-post'), 'bed furrows must stay a soft overlay and the frame keeps its corner posts');


/* Optional-feature switches and first-run setup. */
assert(html.includes('./garden-features.js') && read('sw.js').includes('./garden-features.js'),
  'the feature-switch module must load and be precached for offline use');
assert(html.includes('id="feature-settings"') && html.includes("featureToggleMarkup('compost')") &&
  html.includes("featureToggleMarkup('seedKit')") && html.includes("featureToggleMarkup('journal')"),
  'Settings must offer compost, seed-kit and journal switches');
assert(html.includes('function setupCardMarkup()') && html.includes('id="first-run-setup"') &&
  html.includes('hadSavedGarden'),
  'a fresh install must get first-run setup and existing gardens must skip it');
assert(html.includes('Free, no account, no ads') && html.includes('setup-trust') &&
  html.includes("featurePresetMarkup('setup')") && html.includes("featurePresetMarkup('settings')"),
  'first run must state the trust promise and offer basics/everything presets, also in Settings');
/* Season archive + rotation memory. */
assert(html.includes('./garden-seasons.js') && html.includes('./garden-season-archive.js') &&
  read('sw.js').includes('./garden-seasons.js') && read('sw.js').includes('./garden-season-archive.js'),
  'the season-archive modules must load and be precached for offline use');
assert(html.includes("featureToggleMarkup('seasonMemory')"),
  'Settings must offer the season-memory switch');
assert(read('garden-enhancements.js').includes('seasons: []') &&
  read('garden-enhancements.js').includes('window.gxSeasonStore'),
  'seasons must live in the enhancements store behind its bridge');
assert(read('garden-season-archive.js').includes("register('season-archive'") &&
  read('plant-picker.js').includes('verdictLabelFor') &&
  read('garden-plot.js').includes('rotationWarningFor'),
  'season memory must surface in More/Today, the picker and the plot planner');

assert(read('garden-soil.js').includes('function compostOn()') &&
  read('garden-v5.js').includes('function compostOn()') &&
  read('garden-intelligence.js').includes('compostOn') &&
  read('garden-todo.js').includes('compostOn'),
  'every compost surface must respect the compost switch');

/* Empty / error / loading states: missing data is unknown, never positive. */
assert(html.includes('Loading your garden') && html.includes('<noscript>') &&
  html.includes('Garden AI needs JavaScript'),
  'first paint must show a loading state and a no-JavaScript message, not blank screens');
assert(html.includes('This screen could not be shown') && html.includes('Saved garden data could not be read'),
  'a failing screen and an unreadable store must surface as errors, not blank/empty');
assert(html.includes('Could not save on this device') &&
  read('garden-enhancements.js').includes('Could not save toolkit records'),
  'storage write failures must be told to the gardener, not swallowed');
assert(!html.includes('finNum(p.moisture,50') && html.includes("return['Not recorded','']") &&
  !read('garden-v4.js').includes('moisture:55') && !read('garden-seedkit.js').includes('moisture:55') &&
  !read('garden-plot.js').includes('moisture: 55'),
  'new/unrecorded crops must carry unknown moisture, never an invented percentage');
assert(read('garden-enhancements.js').includes('Not enough recorded yet') &&
  read('garden-enhancements.js').includes('function forecastRainIn()') &&
  read('garden-enhancements.js').includes('return null;'),
  'garden health and forecast rain must be unknown without recorded data');
assert(html.includes('weatherRefreshFailed') && html.includes('Could not refresh') &&
  html.includes("addEventListener('offline'"),
  'weather refresh failure and going offline must be visible on the Weather screen');
assert(read('garden-soil.js').includes('Saved soil records could not be read') &&
  read('garden-soil.js').includes('Bed verdicts could not be worked out'),
  'soil store/verdict failures must surface instead of a blank panel');
assert(read('plant-picker.js').includes('Try again') && read('plant-picker.js').includes('Add custom crop'),
  'plant picker data failure must offer retry and a custom-crop fallback');

console.log('Garden AI static checks passed.');
console.log('- Inline app and all referenced local JavaScript parse');
console.log('- Local script references and PWA shell are present');
console.log('- Manifest and primary screens are valid');
console.log('- Dialogs use the shared accessible modal controller');
console.log('- Date-only keys use local calendar dates');
console.log('Manual browser, backup/restore, offline and iPhone QA remains required.');
