/* Garden AI v4 - outdoor in-ground knowledge: plant library (common crops; the 40 seed-kit
 * varieties are registered into DB by garden-seedkit.js),
 * zone/frost planting calendar, soil profile, generic input presets (compost/fish/manure+).
 * Offline-first, idempotent, reuses host globals (S,save,render,open,close,toast) and the
 * enhancements store (garden-ai-enhancements-v1) for input logs so backup keeps working. */
(function(){'use strict';if(window.__gv4)return;window.__gv4=true;
function isObj(x){return !!x&&typeof x==='object'&&!Array.isArray(x)}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function S(){return isObj(window.S)?window.S:null}
function saveH(){try{if(typeof window.save==='function')window.save()}catch(e){}}
function rer(){try{if(typeof window.render==='function')window.render()}catch(e){}}
function toast(x){try{if(typeof window.toast==='function')window.toast(x)}catch(e){}}
function localDate(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function modal(h){try{if(typeof window.gardenModalOpen==='function')window.gardenModalOpen(h);else if(typeof window.openSheet==='function')window.openSheet(h)}catch(e){}}
/* id,name,emoji,depthIn,spacingIn,sun,phLo,phHi,germDays,matDays,inWksBeforeLastFrost(99=direct),outWksAfterLastFrost,waterInWk,notes */
var DB=[
['tomato','Tomato','\u{1F345}',18,24,'Full sun',6,6.8,7,75,6,2,1.5,'Sucker below 1st flower. Mulch, deep soak.'],
['cucumber','Cucumber','\u{1F952}',12,36,'Full sun',6,7,5,55,3,2,1.5,'Direct sow best. Trellis, even moisture at fruit set.'],
['zucchini','Zucchini','\u{1F33F}',12,36,'Full sun',6,7.5,5,50,2,2,1.5,'Direct sow. Harvest small, feeds heavily.'],
['bellpepper','Bell Pepper','\u{1FAD1}',12,18,'Full sun',6,6.8,10,70,8,2,1,'Needs warmth. Start earliest indoors. Branch support.'],
['serrano','Serrano Pepper','\u{1F336}',12,18,'Full sun',6,6.8,10,75,8,2,1,'Hot + long season. Pots work too.'],
['bean','Green Bean','\u{1FADB}',8,4,'Full sun',6,7.5,7,55,99,0,1,'Direct sow after frost. Succession every 2-3 wks. Fixes N.'],
['beet','Beet','\u{1FAD4}',8,4,'Full sun',6,7.5,8,55,99,-4,1,'Sow early spring + late summer. Thin to 4in.'],
['broccoli','Broccoli','\u{1F966}',12,18,'Full sun',6,7,7,65,6,0,1.5,'Cool crop. Shade cloth over 80F. Cut-and-come-again sides.'],
['brussels','Brussels Sprout','\u{1F331}',12,24,'Full sun',6,7.5,7,100,8,0,1.5,'Longest cool crop. Top in late summer.'],
['cabbage','Cabbage','\u{1F96C}',12,18,'Full sun',6.2,7.5,6,70,6,0,1.5,'Cool crop. Net vs cabbage worm. Heavy feeder.'],
['carrot','Carrot','\u{1F955}',10,3,'Full sun',6,7,14,70,99,-4,1,'Loose sandy loam, no fresh manure (forks). Keep seedbed moist.'],
['cauliflower','Cauliflower','\u{1F9C0}',12,18,'Part sun',6,7,7,60,6,0,1.5,'Fussy about heat. Tie leaves to blanch.'],
['celery','Celery','\u{1F957}',8,8,'Part sun',6,7,14,85,10,1,2,'Thirstiest crop. Never let dry. Rich, moist soil.'],
['corn','Sweet Corn','\u{1F33D}',12,12,'Full sun',5.8,7,6,75,99,1,1.5,'Block planting for pollination. Side-dress N at knee-high.'],
['eggplant','Eggplant','\u{1F346}',12,24,'Full sun',6,7,10,75,8,2,1.5,'Heat lover like pepper. Flea beetle row cover early.'],
['kale','Kale','\u{1F96C}',10,18,'Full sun',6,7.5,6,55,6,-2,1,'Frost sweetens it. Fall crop excellent in 7b/8a.'],
['lettuce','Lettuce Mix','\u{1F96C}',6,8,'Part sun',6,7,5,45,4,-2,1,'Cool/fast. Sow spring + Sept. Shade + cut-and-come-again.'],
['spinach','Spinach','\u{1F331}',6,6,'Part sun',6.5,7.5,7,40,4,-4,1,'Bolts in heat. Best spring + fall.'],
['onion','Onion','\u{1F9C5}',6,6,'Full sun',6,7,8,100,10,0,1,'Long season. Sets or transplants. Cure before storage.'],
['radish','Radish','\u{1FAD4}',6,2,'Full sun',6,7,4,28,99,-4,1,'Fastest. Sow early, succession. Loosen crust.'],
['cantaloupe','Cantaloupe','\u{1F348}',12,36,'Full sun',6,7,6,80,3,2,1.5,'Hills, mulch, reduce water at ripening.'],
['watermelon','Watermelon','\u{1F349}',18,48,'Full sun',6,6.8,7,80,3,2,1.5,'Room to run. Cut water as fruit ripens.'],
['strawberry','Strawberry','\u{1F353}',8,12,'Full sun',5.8,6.5,0,90,99,0,1.5,'Crowns above soil. Renovate beds yearly.'],
['basil','Basil','\u{1F33F}',8,12,'Full sun',6,7.5,6,68,6,2,1,'Pinch flowers. Companions tomato/pepper.']
/* Bok Choy is not listed here: it is defined once, with the other 39 seed-kit
 * varieties, in garden-seedkit.js, which registers it into this DB at load.
 * Keeping a second row here made the library and the seed kit disagree. */
];
DB.forEach(function(r){if(r[0]==='bellpepper')r[2]='\u{1FAD1}';if(r[0]==='bean')r[2]='\u{1FAD8}';if(r[0]==='beet'||r[0]==='radish')r[2]='\u{1F954}';if(r[0]==='brussels'||r[0]==='kale'||r[0]==='lettuce'||r[0]==='bokchoy')r[2]='\u{1F96C}';if(r[0]==='cauliflower')r[2]='\u{1F955}';if(r[0]==='celery')r[2]='\u{1F96C}';if(r[0]==='zucchini'||r[0]==='basil')r[2]='\u{1F33F}'});
/* zone -> [lastFrost(MM-DD), firstFrost(MM-DD)] */
var FROST={'3a':['05-25','09-10'],'4a':['05-10','09-25'],'5a':['04-25','10-10'],'6a':['04-15','10-20'],'7a':['04-05','10-25'],'7b/8a':['04-05','10-25'],'8a':['03-25','11-05'],'8b':['03-15','11-20'],'9a':['02-25','12-05'],'10a':['01-20','12-20']};
function zoneFrost(zone){zone=String(zone||'7b/8a').trim();if(FROST[zone])return FROST[zone];var z=parseFloat(zone);if(!isFinite(z))return FROST['7b/8a'];if(z<=3.5)return FROST['3a'];if(z<=4.5)return FROST['4a'];if(z<=5.5)return FROST['5a'];if(z<=6.5)return FROST['6a'];if(z<=7.5)return FROST['7a'];if(z<=8.5)return FROST['8a'];if(z<=9.5)return FROST['9a'];return FROST['10a']}
/* The one frost owner: zone estimate, with the gardener's own frost-date
 * overrides (settings.frostLast/frostFirst) winning when the caller is
 * asking about the saved zone. Every engine reads frost through here. */
function frostFor(zone){var pair=zoneFrost(zone);try{var st=window.S&&window.S.settings;if(st&&window.GardenLocation&&String(zone||st.zone||'7b/8a').trim()===String(st.zone||'7b/8a').trim()){var r=window.GardenLocation.resolve(st,pair);return [r.last,r.first]}}catch(e){}return pair}
function addDays(mmdd,weeks,year){var y=year||new Date().getFullYear();var d=new Date(y+'-'+mmdd+'T12:00:00');if(isNaN(d))return null;d.setDate(d.getDate()+Math.round(weeks*7));return d}
function fmtD(d){return d?d.toLocaleDateString('en-US',{month:'short',day:'numeric'}):'-'}
function planFor(row,zone){var f=frostFor(zone),last=f[0];var o={lastFrost:last,firstFrost:f[1]};if(row[10]>=90){o.mode='direct';o.sowOut=fmtD(addDays(last,row[11]))}else{o.mode='indoor';o.sowIn=fmtD(addDays(last,-row[10]));o.sowOut=fmtD(addDays(last,row[11]))}return o}
/* Generic inputs: works for fish/manure compost + anything else */
var INPUTS=[
['compost-fish','Fish + manure compost','Varies by feedstock','Use only when mature; consider material analysis, crop needs and application history',60,'Nutrient content varies. Confirm manure source and compost maturity; do not treat age alone as proof of safety.'],
['fish-emul','Fish emulsion / hydrolysate','Use product label','Follow the exact product label; record label N-P-K',14,'Liquid fish products differ in concentration. Do not use a generic dilution or rate.'],
['cow-manure','Composted cow manure','Varies by source','Use material analysis, crop needs and application history',60,'Use composted material for food beds. Ask about hay/pasture herbicides before using.'],
['chicken-manure','Composted poultry manure','Varies by source','Use material analysis, crop needs and application history',60,'Can be nutrient-dense and salty. Compost properly and avoid repeated phosphorus loading.'],
['blood','Blood meal','Use product label','Only when a soil/crop plan identifies a nitrogen need',30,'Concentrated nitrogen; follow label directions and keep away from pets.'],
['bone','Bone meal','Use product label','Only when a clear crop-specific need is established; avoid routine phosphorus additions',90,'Do not add phosphorus by habit; excess phosphorus can accumulate in garden soil.'],
['mulch','Wood-chip surface mulch','No fertilizer analysis','2–3in around stems and crowns; 4–6in where weeds and winter cover matter',90,'Keep chips on top as mulch. Do not mix fresh high-carbon chips into vegetable-bed soil.'],
['lime','Garden lime','pH amendment','Only when a pH need is established and a reliable rate is available',180,'Do not apply automatically. Confirm that pH correction is actually needed and use reliable local guidance for the material and rate.'],
['sulfur','Elemental sulfur','pH amendment','Only when a pH need is established and a reliable rate is available',180,'Do not apply automatically. Confirm that pH correction is actually needed and use reliable local guidance for the material and rate.']
];
function xStore(){try{var x=JSON.parse(localStorage.getItem('garden-ai-enhancements-v1')||'null');if(!isObj(x))return null;return x}catch(e){return null}}
function xSave(x){try{localStorage.setItem('garden-ai-enhancements-v1',JSON.stringify(x))}catch(e){}} /* fallback only when enhancements module (owner of the in-memory copy) is absent */
function soilGet(){var s=S();if(s&&s.settings&&isObj(s.settings.soil))return s.settings.soil;return {type:'loam',ph:'6.5',om:'4',depth:'12'}}
function soilSet(v){var s=S();if(!s)return;s.settings=s.settings||{};s.settings.soil=v;saveH()}
window.GV4={DB:DB,INPUTS:INPUTS,frostFor:frostFor,zoneFrost:zoneFrost,planFor:planFor,soilGet:soilGet};
window.gv4Lib=function(){var s=S();if(!s)return;var have={};s.plants.forEach(function(p){have[(p.name||'').toLowerCase()]=1});var h='<h3>Plant library</h3><p class="small">Common crops most seed bundles include, plus the 40 Sereniseed kit varieties. Tap to add a crop to your garden.</p>';DB.forEach(function(r,i){var p=planFor(r,(s.settings||{}).zone);var when=r[10]>=90?('Direct sow ~'+p.sowOut):('Start indoors ~'+p.sowIn+' / out ~'+p.sowOut);var dis=have[r[1].toLowerCase()]?'disabled':'';h+='<div class="tableline"><span>'+r[2]+' '+esc(r[1])+' <small>'+esc(when)+' &middot; pH '+r[6]+'-'+r[7]+'</small></span><button class="gxbtn" '+dis+' onclick="gv4Add('+i+')">Add</button></div>'});h+='<div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';modal(h)};
window.gv4Add=function(i){var s=S();if(!s)return;var r=DB[i];if(!r)return;if(s.plants.some(function(p){return (p.name||'').toLowerCase()===r[1].toLowerCase()})){toast('Already in garden');return}var depth=r[3];s.plants.push({id:'v4-'+r[0]+'-'+Date.now().toString(36),name:r[1],emoji:r[2],depth:depth,interval:Math.max(2,Math.round(r[12])),sun:r[5],stage:'Growing',moisture:55,notes:r[13]+' Spacing '+r[4]+'in. Germ ~'+r[8]+'d, harvest ~'+r[9]+'d.'});saveH();rer();toast(r[1]+' added');window.gv4Lib()};
window.gv4Cal=function(){var s=S();if(!s)return;var z=(s.settings||{}).zone||'7b/8a';var f=frostFor(z);var own=(s.settings&&(s.settings.frostLast||s.settings.frostFirst))?' (your own frost dates)':'';var h='<h3>Planting calendar</h3><p class="small">Zone '+esc(z)+own+': last frost ~'+esc(f[0])+', first frost ~'+esc(f[1])+'. Outdoor in-ground dates shift with real weather.</p>';DB.forEach(function(r){var p=planFor(r,z);var w=r[10]>=90?('Direct sow outdoors ~'+p.sowOut):('Indoors ~'+p.sowIn+' &rarr; transplant/garden ~'+p.sowOut);h+='<div class="tableline"><span>'+r[2]+' '+esc(r[1])+'</span><b class="small">'+esc(w)+'</b></div>'});h+='<div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';modal(h)};
window.gv4Inputs=function(){var h='<h3>Inputs</h3><p class="small">One log for everything: your fish+manure compost plus any amendment. Pick a preset, log it, done.</p>';INPUTS.forEach(function(r,i){h+='<div class="tableline"><span><b>'+esc(r[1])+'</b> <small>'+esc(r[2])+' &middot; '+esc(r[3])+'</small><br><small>'+esc(r[5])+'</small></span><button class="gxbtn" onclick="gv4LogInput('+i+')">Log</button></div>'});h+='<div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';modal(h)};
window.gv4LogInput=function(i){var r=INPUTS[i];if(!r)return;var rec={ts:Date.now(),date:localDate(),name:r[1],npk:r[2],rate:r[3],note:r[5]};var kind=/mulch|lime|sulfur|compost|cow|chicken/i.test(r[0]+r[1])?'amendments':'fertilizer';if(typeof window.gxAppendRecord==='function'){if(!window.gxAppendRecord(kind,rec)){toast('Could not log input');return}}else{var x=xStore();if(!x){toast('Open Command Center once to init logs');return}x[kind]=x[kind]||[];x[kind].push(rec);xSave(x)}toast(r[1]+' logged');rer()};
window.gv4Soil=function(){var g=soilGet();modal('<h3>Soil: outdoor in-ground</h3><p class="small">Loam + pH 6-7 + 3-5% organic matter grows everything below. Reuse Open-Meteo soil moisture on Weather tab + finger test at root depth.</p><div class="grid"><div class="field"><label for="gsoil-t">Type</label><select id="gsoil-t"><option'+(g.type==='sand'?' selected':'')+'>sand</option><option'+(g.type==='loam'?' selected':'')+'>loam</option><option'+(g.type==='clay'?' selected':'')+'>clay</option></select></div><div class="field"><label for="gsoil-ph">pH</label><input id="gsoil-ph" type="number" step="0.1" min="4" max="9" value="'+esc(g.ph)+'"></div><div class="field"><label for="gsoil-om">Organic %</label><input id="gsoil-om" type="number" step="0.5" min="0" max="20" value="'+esc(g.om)+'"></div><div class="field"><label for="gsoil-d">Root depth in</label><input id="gsoil-d" type="number" min="4" max="36" value="'+esc(g.depth)+'"></div></div><div class="actions"><button class="gxbtn" onclick="gv4SoilSave()">Save</button><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>')};
window.gv4SoilSave=function(){var t=document.getElementById('gsoil-t'),ph=document.getElementById('gsoil-ph'),om=document.getElementById('gsoil-om'),d=document.getElementById('gsoil-d');soilSet({type:t?t.value:'loam',ph:ph?ph.value:'6.5',om:om?om.value:'4',depth:d?d.value:'12'});if(typeof close==='function')gardenModalClose();toast('Soil saved');rer()};
function inject(){try{var target=document.getElementById('more-learn');if(target&&!document.getElementById('gv4')){var b=document.createElement('div');b.id='gv4';b.className='card';b.innerHTML='<div class="label">Plant library &amp; calendar</div><p class="small">Browse crop varieties, spacing guidance, frost dates and planting references.</p><div class="actions"><button class="gxbtn" onclick="gv4Lib()">'+lineIcon('book')+'Plant library</button><button class="gxbtn" onclick="gv4Cal()">'+lineIcon('calendar')+'Planting calendar</button><button class="gxbtn" onclick="gv4Inputs()">'+lineIcon('leaf')+'Organic inputs guide</button></div>';target.appendChild(b)}}catch(e){}}
window.GardenSections&&window.GardenSections.register('crop-library',20,inject);
})();
