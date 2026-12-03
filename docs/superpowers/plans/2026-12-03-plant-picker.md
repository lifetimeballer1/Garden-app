# Plant Picker Unification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the blank "Add a crop" form with one searchable picker over the 64 plants already in `GV4.DB` + `GV6.flat`.

**Architecture:** A new UI-only module `plant-picker.js` loads after `garden-seedkit.js`, builds unified entries from the two existing datasets, and delegates adds to the existing `gv4Add`/`gv6Add`. It overrides `gv4Lib` and `gv6Kit` so every old library entry point opens the same picker. No plant data is authored or duplicated.

**Tech Stack:** Vanilla JS (IIFE modules), inline CSS with Phase 1 tokens, service worker cache `garden-ai-v40`, headless Edge + CDP for verification.

**Spec:** `docs/superpowers/specs/2026-12-03-plant-catalog-design.md`

## Global Constraints

- Do not edit `garden-v4.js` or `garden-seedkit.js`.
- Do not change storage keys, state schema, weather, task or watering logic.
- Keep CSS inline in `index.html`; use existing `var(--…)` tokens.
- All plant data comes from `GV4.DB` and `GV6.flat`; add no new records.
- Escaped text only; no `innerHTML` from unescaped values.
- Service worker cache must be `garden-ai-v40` and must precache the new module.

---

### Task 1: Create the picker module

**Files:**
- Create: `plant-picker.js`
- Test: `node --check plant-picker.js`

**Interfaces:**
- Consumes: `GV4.DB` (14-column rows), `GV4.planFor(row, zone)`, `GV6.flat` (variety objects with `k`), `gv4Add(i)`, `gv6Add(i)`, `openSheet()`, `S`, `esc`, `toast`.
- Produces: `window.PlantPicker = { open, details, add, isAdded, entries, categories }`; overrides `window.gv4Lib` and `window.gv6Kit`.

- [ ] **Step 1: Write the data and delegation layer**

```js
/* Garden AI - unified plant picker over GV4.DB + GV6.flat. */
(function(){'use strict';if(window.__plantPicker)return;window.__plantPicker=true;
function S(){return (window.S&&typeof window.S==='object')?window.S:null}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function toast(x){try{if(typeof window.toast==='function')window.toast(x)}catch(e){}}
function modal(h){try{if(typeof window.openSheet==='function')window.openSheet(h);else if(typeof window.open==='function')window.open(h)}catch(e){}}
var CATS=['All','Fruiting','Leafy','Roots','Herbs','Legumes','Brassicas','Alliums','Small fruits','Other'];
var MAP=[
 ['Herbs',/basil|cilantro|coriander|dill|parsley|mint|oregano|thyme|rosemary|fennel/i],
 ['Small fruits',/strawberr|blueberr|raspberr|blackberr|grape/i],
 ['Legumes',/bean|pea|lentil/i],
 ['Alliums',/onion|garlic|leek|shallot|chive/i],
 ['Brassicas',/broccoli|cauliflower|cabbage|brussels|kale|bok choy|turnip|radicchio/i],
 ['Roots',/carrot|beet|radish|parsnip|potato|salsify/i],
 ['Leafy',/lettuce|spinach|arugula|endive|escarole|mustard|mizuna/i],
 ['Fruiting',/tomato|pepper|eggplant|cucumber|zucchini|squash|pumpkin|okra|cantaloupe|watermelon|melon/i]
];
function category(name){for(var i=0;i<MAP.length;i++)if(MAP[i][1].test(name))return MAP[i][0];return 'Other'}
function db(){return (window.GV4&&Array.isArray(window.GV4.DB))?window.GV4.DB:[]}
function flat(){return (window.GV6&&Array.isArray(window.GV6.flat))?window.GV6.flat:[]}
function entries(){
 var f=flat(),out=[];
 db().forEach(function(r,i){
  var seed=-1;for(var j=0;j<f.length;j++)if(f[j].k===r[0]){seed=j;break}
  var name=String(r[1]||''),days=Number(r[9]);
  out.push({key:String(r[0]),name:name,emoji:String(r[2]||'🌱'),category:category(name),row:r,v4Index:i,seedIndex:seed,
   summary:String(r[3])+'" roots · '+String(r[5])+' · '+(Number.isFinite(days)?days+'d':'—')});
 });
 return out;
}
function isAdded(name){var s=S();return !!s&&(s.plants||[]).some(function(p){return String(p.name||'').trim().toLowerCase()===String(name||'').trim().toLowerCase()})}
function add(key){
 var e=entries().filter(function(x){return x.key===key})[0];if(!e)return toast('Plant not found');
 if(isAdded(e.name))return toast('Already in garden');
 if(e.seedIndex>=0&&typeof window.gv6Add==='function')window.gv6Add(e.seedIndex);
 else if(typeof window.gv4Add==='function')window.gv4Add(e.v4Index);
 else toast('Plant tools not loaded');
}
```

- [ ] **Step 2: Write the picker UI**

```js
var state={cat:'All',q:''};
function listHtml(es){
 var q=state.q.trim().toLowerCase();
 var rows=es.filter(function(e){return (state.cat==='All'||e.category===state.cat)&&(!q||e.name.toLowerCase().indexOf(q)>=0||e.category.toLowerCase().indexOf(q)>=0)});
 if(!rows.length)return '<div class="empty"><b>No plants match</b><p>Try another search or category.</p></div>';
 return rows.map(function(e){var have=isAdded(e.name);
  return '<div class="pp-row"><div class="pp-emoji">'+esc(e.emoji)+'</div><div class="pp-info"><b>'+esc(e.name)+'</b><div class="small">'+esc(e.summary)+'</div></div>'+
   '<div class="pp-actions"><button type="button" class="btn" data-details="'+esc(e.key)+'">Details</button>'+
   '<button type="button" class="btn primary" data-add="'+esc(e.key)+'"'+(have?' disabled':'')+'>'+(have?'Added':'Add')+'</button></div></div>';
 }).join('');
}
function bindList(){
 var sh=document.getElementById('sheet');if(!sh)return;
 sh.querySelectorAll('[data-details]').forEach(function(b){b.onclick=function(){details(b.getAttribute('data-details'))}});
 sh.querySelectorAll('[data-add]').forEach(function(b){b.onclick=function(){add(b.getAttribute('data-add'))}});
}
function bind(){
 var sh=document.getElementById('sheet');if(!sh)return;
 var q=sh.querySelector('#pp-q');
 if(q)q.addEventListener('input',function(){state.q=q.value;var l=sh.querySelector('.pp-list');if(l)l.innerHTML=listHtml(entries());bindList()});
 sh.querySelectorAll('[data-cat]').forEach(function(b){b.onclick=function(){state.cat=b.getAttribute('data-cat');open()}});
 bindList();
}
function open(){
 var es=entries();
 if(!es.length)return modal('<h3>Add a plant</h3><p class="small">Plant data is still loading. Try again in a moment.</p><div class="actions"><button class="btn" onclick="closeSheet()">Close</button></div>');
 var h='<h3>Add a plant</h3><p class="small">Pick from '+es.length+' crops and varieties. Everything is filled in for you.</p>';
 h+='<div class="field"><label for="pp-q">Search plants</label><input id="pp-q" type="search" placeholder="Tomato, basil, roots…" value="'+esc(state.q)+'"></div>';
 h+='<div class="pillrow pp-cats">'+CATS.map(function(c){return '<button type="button" class="pill'+(c===state.cat?' active':'')+'" aria-pressed="'+(c===state.cat)+'" data-cat="'+esc(c)+'">'+esc(c)+'</button>'}).join('')+'</div>';
 h+='<div class="pp-list">'+listHtml(es)+'</div>';
 h+='<div class="actions" style="margin-top:14px"><button class="btn" onclick="plantModal()">Can\'t find it? Add custom</button>'+
    '<button class="btn" onclick="gv6Companions()">Neighbours &amp; spacing</button>'+
    '<button class="btn" onclick="gv4Cal()">All-crop calendar</button></div>';
 modal(h);bind();
}
```

- [ ] **Step 3: Write the details view and module exports**

```js
function details(key){
 var e=entries().filter(function(x){return x.key===key})[0];if(!e)return toast('Plant not found');
 var r=e.row,s=S(),z=(s&&s.settings&&s.settings.zone)||'7b/8a',plan=null;
 try{if(window.GV4&&typeof window.GV4.planFor==='function')plan=window.GV4.planFor(r,z)}catch(err){}
 var when=plan?(Number(r[10])>=90?('Direct sow ~'+plan.sowOut):('Start indoors ~'+plan.sowIn+' / out ~'+plan.sowOut)):'After last frost';
 var seed=e.seedIndex>=0?flat()[e.seedIndex]:null,have=isAdded(e.name);
 var h='<h3>'+esc(e.name)+'</h3><div class="pp-detail-emoji">'+esc(e.emoji)+'</div><div class="small">'+esc(e.category)+'</div>';
 h+='<div class="grid" style="margin:14px 0"><div class="metric"><span class="label">Spacing</span><b>'+esc(r[4])+'”</b></div>'+
    '<div class="metric"><span class="label">pH range</span><b>'+esc(r[6])+'–'+esc(r[7])+'</b></div>'+
    '<div class="metric"><span class="label">Germination</span><b>'+esc(r[8])+'d</b></div>'+
    '<div class="metric"><span class="label">Harvest</span><b>~'+esc(r[9])+'d</b></div>'+
    '<div class="metric"><span class="label">Water</span><b>'+esc(r[12])+'”/wk</b></div>'+
    '<div class="metric"><span class="label">Root depth</span><b>'+esc(r[3])+'”</b></div></div>';
 h+='<div class="card"><div class="label">Sowing window · zone '+esc(z)+'</div><p class="small">'+esc(when)+'</p></div>';
 h+='<div class="card"><div class="label">Care notes</div><p class="small">'+esc(r[13]||'No notes saved.')+'</p>'+
    (seed&&seed.harv?'<p class="small"><b>Harvest:</b> '+esc(seed.harv)+'</p>':'')+
    (seed&&seed.note?'<p class="small">'+esc(seed.note)+'</p>':'')+'</div>';
 h+='<div class="actions"><button class="btn primary" onclick="PlantPicker.add(\''+esc(e.key)+'\')"'+(have?' disabled':'')+'>'+(have?'Added':'Add to garden')+'</button>'+
    '<button class="btn" onclick="PlantPicker.open()">Back</button></div>';
 modal(h);
}
window.PlantPicker={open:open,details:details,add:add,isAdded:isAdded,entries:entries,categories:function(){return CATS.slice()}};
window.gv4Lib=function(){open()};
window.gv6Kit=function(){open()};
window.addEventListener('load',function(){if(entries().length)return;setTimeout(open,0)});
})();
```

- [ ] **Step 4: Verify and commit**

Run `node --check plant-picker.js`; expect no output. Then:

```bash
git add plant-picker.js
git commit -m "Add unified plant picker over existing crop data"
```

---

### Task 2: Wire entry points and styles

**Files:**
- Modify: `index.html` (script tag, four `onclick="plantModal()"` occurrences, appended CSS)

**Interfaces:**
- Consumes: `window.PlantPicker.open()` from Task 1.
- Produces: all add buttons open the picker; "Add custom" remains available inside it.

- [ ] **Step 1: Add the script tag after the seed kit**

Replace:
```html
<script src="./garden-seedkit.js" defer></script><script src="./garden-soil.js" defer></script>
```
with:
```html
<script src="./garden-seedkit.js" defer></script><script src="./plant-picker.js" defer></script><script src="./garden-soil.js" defer></script>
```

- [ ] **Step 2: Point all add buttons at the picker**

Replace every `onclick="plantModal()"` in `index.html` (Today hero, Today empty crop health, Garden hero, Garden empty state, and the season-planner "Add crop details" button) with `onclick="PlantPicker.open()"`. Expect five replacements. Do **not** change `plantModal()` definitions, `plantSave`, `plantDelete`, or Edit buttons.

- [ ] **Step 3: Append picker CSS before `</style>`**

```css
/* Unified plant picker */
.pp-cats{flex-wrap:wrap;margin-bottom:8px}
.pp-cats .pill.active{border-color:var(--gold);background:var(--nav-active);color:var(--gold)}
.pp-list{max-height:min(52dvh,520px);overflow:auto;overscroll-behavior:contain;margin:0 -4px;padding:0 4px}
.pp-row{display:flex;align-items:center;gap:11px;padding:11px 2px;border-top:1px solid var(--line)}
.pp-row:first-child{border-top:0}
.pp-emoji{width:42px;height:42px;flex:none;display:grid;place-items:center;border:1px solid var(--line2);border-radius:var(--r-md);background:var(--panel2);font-size:23px}
.pp-info{flex:1;min-width:0}
.pp-info b{display:block;font-size:14px;font-weight:650;margin-bottom:3px}
.pp-actions{display:flex;gap:6px;flex:none}
.pp-actions .btn{min-height:38px;padding:8px 11px;font-size:12px}
.pp-detail-emoji{width:58px;height:58px;display:grid;place-items:center;margin:6px 0 10px;border:1px solid var(--line2);border-radius:var(--r-lg);background:var(--panel2);font-size:31px}
@media(max-width:380px){.pp-row{gap:8px}.pp-emoji{width:36px;height:36px;font-size:19px}.pp-actions{flex-direction:column}.pp-actions .btn{min-height:34px;padding:6px 9px}}
```

- [ ] **Step 4: Verify and commit**

Run the inline-script syntax check and CSS balance check. Then:

```bash
git add index.html
git commit -m "Wire add buttons to the unified plant picker"
```

---

### Task 3: Service worker cache

**Files:**
- Modify: `sw.js`

**Interfaces:**
- Consumes: new module path from Task 1.
- Produces: cache `garden-ai-v40` containing `plant-picker.js`.

- [ ] **Step 1: Bump cache and precache the module**

Replace `const CACHE = 'garden-ai-v39';` with `const CACHE = 'garden-ai-v40';`.
Replace `'./garden-seedkit.js',` with `'./garden-seedkit.js','./plant-picker.js',`.

- [ ] **Step 2: Verify and commit**

Run `node --check sw.js`. Then:

```bash
git add sw.js
git commit -m "Precache plant picker module in v40"
```

---

### Task 4: Browser verification

**Files:**
- Test artifacts only: screenshots under the session temp directory.

**Interfaces:**
- Consumes: all three tasks.
- Produces: verified picker behavior; no code changes expected.

- [ ] **Step 1: Start a local server and open the app over HTTP**

```bash
python -m http.server 8770 --bind 127.0.0.1
```
Serve from the repo directory. Do not use `file://` — fonts and the service worker require HTTP.

- [ ] **Step 2: Check picker data and entry points with CDP at 390 px**

Evaluate in the page:
```js
JSON.stringify({
  entries: PlantPicker.entries().length,
  cats: PlantPicker.categories().length,
  buttons: [...document.querySelectorAll('button')].filter(b=>b.textContent.includes('Add a crop')).length,
  overflow: document.documentElement.scrollWidth
})
```
Expected: `entries:64`, `cats:10`, `buttons:2` on the visible screen, `overflow:390`.

- [ ] **Step 3: Check search, categories, details and add**

Open `PlantPicker.open()`, type `tomato` into `#pp-q`, assert the row count drops and all visible rows contain "tomato". Click a category chip, assert filtering. Open Details on a row, assert the sowing-window text is present, click Back. Click an Add button and assert `S.plants.length` increased by one and the new entry has `name`, `emoji`, `depth`, `interval`, `sun`, `stage`, `moisture`, `notes`. Click Add again and assert "Added" and a toast.

- [ ] **Step 4: Check delegated entry points and cache**

Call `gv4Lib()`, `gv6Kit()`, `gv6Companions()` and `gv4Cal()`; assert no exceptions and that the first two open the picker. Check `caches.keys()` contains `garden-ai-v40` and that its `SHELL` includes `plant-picker.js`. Repeat overflow check at 1280 px (expect `1265`).

- [ ] **Step 5: Stop the server and report**

No commit needed. Report any failures with the exact evaluation output.
