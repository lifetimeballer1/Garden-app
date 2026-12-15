/* Garden AI — Soil & Organic Inputs command center.
 * Independent local-first module. Does not overwrite existing garden records.
 * Soil test values and input records are stored separately for safe migration.
 */
(function () {
'use strict';
if (window.__gardenSoilLoaded) return;
window.__gardenSoilLoaded = true;
var KEY = 'garden-ai-soil-v1';
var bidSeq = 0;
var loadError = false;
var state = load();
function base(){return {beds:[],tests:[],inputs:[],compost:[],manure:[],seasonChecks:{}};}
function obj(x){return x&&typeof x==='object'&&!Array.isArray(x);}
function arr(x){return Array.isArray(x)?x:[];}
function bid(){bidSeq=(Number(bidSeq)||0)+1;return 'bed-'+Date.now().toString(36)+'-'+bidSeq.toString(36)+Math.random().toString(36).slice(2,6)}
function load(){
  try {
    var raw=localStorage.getItem(KEY);
    var x=JSON.parse(raw||'null');
    if(!obj(x)){ if(raw) loadError=true; return base(); }
    var b=base(); Object.keys(b).forEach(function(k){b[k]=Array.isArray(b[k])?(Array.isArray(x[k])?x[k]:[]):(obj(x[k])?x[k]:b[k]);});
    return withIds(b);
  } catch(e){ loadError=true; return base(); }
}
/* Beds get a stable id once, so renaming a bed cannot orphan what is plotted in it. */
function withIds(b){
  var dirty=false;
  b.beds.forEach(function(x){ if(obj(x)&&!x.id){ x.id=bid(); dirty=true; } });
  if(dirty){ try{ localStorage.setItem(KEY,JSON.stringify(b)); }catch(e){} }
  return b;
}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));}catch(e){toast('Could not save soil records. Export a backup or free device storage.');}}
function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function n(x,d){var v=Number(x);return Number.isFinite(v)?v:d||0;}
function today(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function daysSince(d){var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d||''));if(!m)return 0;var t=Date.UTC(+m[1],+m[2]-1,+m[3]),now=new Date(),n=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());return Math.max(0,Math.floor((n-t)/86400000));}
function hostToast(s){if(typeof window.toast==='function')window.toast(s);else alert(s);}
function show(html){if(typeof window.gardenModalOpen==='function'){window.gardenModalOpen(html);return;}var modal=document.getElementById('modal'),sheet=document.getElementById('sheet');if(modal&&sheet){sheet.innerHTML=html;modal.classList.add('open');document.body.classList.add('modal-open');}}
function closeSheet(){if(typeof window.gardenModalClose==='function'){window.gardenModalClose();return;}var modal=document.getElementById('modal');if(modal)modal.classList.remove('open');document.body.classList.remove('modal-open');}
function refresh(){render();if(typeof window.render==='function')window.render();}
function el(id){return document.getElementById(id);}
function field(label,id,type,value,extra){var attrs='';if(obj(extra))Object.keys(extra).forEach(function(k){attrs+=' '+k+'="'+esc(extra[k])+'"';});else if(extra)attrs=' '+extra;return '<div class="field"><label for="'+id+'">'+label+'</label><input id="'+id+'" type="'+(type||'text')+'" value="'+esc(value||'')+'"'+attrs+'></div>';}
function select(label,id,options,value){return '<div class="field"><label for="'+id+'">'+label+'</label><select id="'+id+'">'+options.map(function(o){return '<option value="'+esc(o)+'" '+(o===value?'selected':'')+'>'+esc(o)+'</option>';}).join('')+'</select></div>';}
function val(id){return el(id)?el(id).value.trim():'';}
function numval(id){var raw=val(id);if(raw==='')return null;var v=Number(raw);return Number.isFinite(v)?v:null;}
function btn(label,fn,primary){return '<button class="gxbtn '+(primary?'primary':'')+'" onclick="'+fn+'">'+label+'</button>';}
function styles(){
 if(el('gsoil-style'))return;
 var s=document.createElement('style');s.id='gsoil-style';s.textContent=
 '.gsgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.gsstat{background:var(--panel2);border:1px solid var(--line);border-radius:var(--r-md);padding:12px}.gsstat b{display:block;font:700 21px var(--font-display);margin-top:4px}.gs-muted{font-size:12px;line-height:1.55;color:var(--muted)}.gs-note{border-left:3px solid var(--gold);padding:10px 12px;background:var(--gold-wash);border-radius:0 var(--r-sm) var(--r-sm) 0;font-size:12px;line-height:1.55;color:var(--muted);margin:10px 0}.gs-good{color:var(--green2)}.gs-warn{color:var(--orange)}.gs-list>div{padding:11px 0;border-top:1px solid var(--line)}.gs-list>div:first-child{border-top:0}.gs-chip{display:inline-block;padding:3px 7px;border-radius:var(--r-sm);background:var(--tag-bg);color:var(--green2);font-size:10px;margin:2px}.gs-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.gs-empty{padding:17px;border:1px dashed var(--line2);border-radius:var(--r-md);color:var(--muted);font-size:12px;text-align:center}.gs-progress{height:6px;background:var(--line);border-radius:var(--r-pill);overflow:hidden;margin:12px 0}.gs-progress span{display:block;height:100%;background:var(--green2);border-radius:var(--r-pill)}.gs-season-list{margin-top:8px}.gs-season-task{display:flex;gap:10px;align-items:flex-start;padding:12px 0;border-top:1px solid var(--line)}.gs-season-task:first-child{border-top:0}.gs-season-task b{font-size:13px}.gs-season-task p{margin:4px 0 0}.gs-season-task.is-done b{text-decoration:line-through;opacity:.65}.gs-check{flex:none;width:30px;height:30px;border:1px solid var(--line2);border-radius:50%;background:var(--panel2);color:var(--green2);font-size:16px}';
 document.head.appendChild(s);
}
function compostOn(){var host=typeof S!=='undefined'?S:null;return !window.GardenFeatures||window.GardenFeatures.isOn(host&&host.settings,'compost')}
function totals(){
 var area=state.beds.reduce(function(a,b){return a+n(b.area,0);},0);
 var active=state.compost.filter(function(c){return c.status!=='Finished';}).length;
 return {area:area,active:active};
}
function seasonProfile(){
 var d=new Date(),m=d.getMonth()+1,y=d.getFullYear();
 var hostState=typeof S!=='undefined'?S:null;var settings=hostState&&hostState.settings?hostState.settings:{};
 var city=settings.city||'Your garden location',zone=settings.zone||'USDA zone not set';
 var frost=['04-05','10-25'];try{if(window.GV4&&typeof window.GV4.frostFor==='function')frost=window.GV4.frostFor(zone);}catch(e){}
 function frostDate(mmdd,year){var p=String(mmdd||'04-05').split('-');return new Date(year,Number(p[0])-1,Number(p[1]),12);}
 function shiftDate(date,days){var q=new Date(date);q.setDate(q.getDate()+days);return q;}
 var nowDay=new Date(d.getFullYear(),d.getMonth(),d.getDate(),12),firstThis=frostDate(frost[1],y),lastThis=frostDate(frost[0],y);
 var prevFirst=firstThis;
 var nextLast=lastThis<=nowDay?frostDate(frost[0],y+1):lastThis;
 var fallStart=shiftDate(prevFirst,-60),fallEnd=shiftDate(prevFirst,30),lateStart=shiftDate(nextLast,-90),springStart=shiftDate(nextLast,-45),springEnd=shiftDate(nextLast,30);
 var phase=nowDay>=fallStart&&nowDay<=fallEnd?'Fall preparation':nowDay<lateStart?'Early winter':nowDay<springStart?'Late winter':nowDay<springEnd?'Early spring':'Growing season';
 var tasks={
  fall:[
   ['bed-observation','Review bed condition and crop history','Check drainage, compaction, surface cover, crop growth and recent inputs. Avoid guessing at lime or fertilizer needs.'],
   ['clean-beds','Clear diseased crop debris','Remove diseased plants from the garden; healthy residue can be chopped for compost if it is free of persistent herbicide contamination.'],
   ['cover-crop','Protect unused soil','Keep an established cover crop growing where possible. If it is too late to establish one, use clean leaves or surface mulch rather than leaving soil bare.'],
   ['compost-topdress','Use only finished compost on beds','A thin, even topdress can add organic matter. Keep unfinished wood chips and fresh manure in the composting area, not mixed into vegetable soil.'],
   ['compost-build','Build the winter compost pile','Blend high-carbon wood chips with nitrogen-rich materials such as cow manure, grass clippings and vegetable scraps; moisten as you build.']
  ],
  winter:[
   ['bed-observation','Inspect beds while the garden rests','Check whether beds stay waterlogged, crust over, compact easily or lack organic cover. Note these observations before planning spring work.'],
   ['woodchip-balance','Balance the wood-chip pile','Wood chips are very carbon-heavy. Add nitrogen-rich cow manure and green materials in layers; smaller chips break down faster. Aim for a blended starting carbon-to-nitrogen ratio around 25:1–40:1, not a fixed bucket recipe.'],
   ['pile-moisture','Check pile moisture and airflow','The pile should feel like a wrung-out sponge. If dry, add water while turning; if soggy or sour-smelling, add dry leaves/chips and improve airflow.'],
   ['pile-temperature','Check the pile’s center temperature','Record the temperature and turn when needed. A hot-compost target is roughly 135–145°F, but a single reading does not certify pathogen destruction or finished compost.'],
   ['fish-choice','Choose the right fish input','Bottled fish emulsion or hydrolysate is a measured product: follow its label and add only modest amounts to a pile. Fish scraps are different—do not leave them exposed in an open pile; use only a secure, actively managed hot-compost system.'],
   ['manure-source','Check the cow-manure source','Ask whether pasture or hay was treated with persistent herbicides such as aminopyralid, clopyralid or picloram. Residues can survive composting and injure tomatoes, peppers, beans and other broadleaf crops.'],
   ['bed-cover','Keep garden soil covered','Keep wood chips on the surface as mulch, roughly 2–3 inches where appropriate; do not till fresh chips into the soil. Pull mulch back from stems and crowns.'],
   ['wet-soil','Stay off saturated beds','Avoid digging or walking on wet soil. Compaction now can undo the soil structure you are trying to build.']
  ],
  lateWinter:[
   ['soil-review','Build a spring soil-care plan','Use bed observations, crop performance, drainage and input history. Skip pH-changing amendments when pH is unknown; focus on cover, mature compost and workable soil.'],
   ['compost-check','Check whether compost is truly mature','Finished compost should be dark, crumbly and earthy, with no recognizable fresh ingredients. If it still heats or smells sour/ammoniacal, keep curing it.'],
   ['cover-crop-plan','Plan cover-crop termination','Choose a termination date that leaves enough time for residue to break down before planting. Do not bury thick, fresh growth immediately before sowing.'],
   ['bed-map','Map spring beds and rotations','Plan where tomatoes, peppers, cucumbers, watermelons and strawberries will go; avoid repeating the same crop family in the same spot when practical.'],
   ['input-audit','Review manure and amendment history','Avoid stacking compost, manure, fish products and fertilizers. Check product analysis, application history, crop response and reliable local guidance before adding more.']
  ],
  spring:[
   ['soil-workable','Wait until soil is workable','Squeeze a handful: if it smears or forms a wet sticky ball, wait. Work beds when they crumble rather than compact.'],
   ['finished-compost','Topdress with mature compost if needed','Use only finished, known-source compost. Keep it near the surface for a no-dig bed; do not bury fresh wood chips or raw manure.'],
   ['mulch-planting','Prepare planting rows through mulch','Pull wood chips aside where seeds need soil contact. Reapply surface mulch after seedlings establish, keeping it off stems.'],
   ['cover-crop-cut','Finish cover crops before planting','Cut or terminate cover crops in time for residues to settle and decompose; timing depends on species and the next crop.'],
   ['spring-nutrients','Feed crops cautiously and selectively','Do not apply lime or sulfur when pH is unknown, or add concentrated nutrients by habit. Use crop-specific evidence, product analysis and label directions; correct clear growing problems before feeding.']
  ],
  grow:[
   ['mulch-check','Maintain surface mulch','Keep beds covered but avoid thick, wet mulch against plant stems or strawberry crowns.'],
   ['compost-care','Keep the compost process moving','Balance fresh greens with dry browns, maintain moisture and airflow, and record temperature changes.'],
   ['soil-observe','Record soil and plant observations','Note drainage, compaction, earthworm activity, crop response and any unusual leaf distortion. These observations improve next season’s plan.'],
   ['input-log','Log every amendment','Record material, source, amount, bed and date so the app can prevent unnecessary repeat applications.']
  ]
 };
 var key=y+'-'+String(m).padStart(2,'0');
 var list=(phase==='Fall preparation'?tasks.fall:phase==='Early winter'?tasks.winter:phase==='Late winter'?tasks.lateWinter:phase==='Early spring'?tasks.spring:tasks.grow);if(!compostOn()){var compostJobs={'compost-topdress':1,'compost-build':1,'woodchip-balance':1,'pile-moisture':1,'pile-temperature':1,'fish-choice':1,'compost-check':1,'finished-compost':1,'compost-care':1};list=list.filter(function(job){return !compostJobs[job[0]];});}
 return {date:d,month:m,year:y,phase:phase,key:key,city:city,zone:zone,tasks:list};
}
window.GardenSeasonProfile=Object.freeze({read:seasonProfile});
function soilConditionPanel(){
 var host=typeof S!=='undefined'?S:null,weather=host&&host.weather||null,d=weather&&weather.daily||{},now=today(),cut=new Date();cut.setDate(cut.getDate()-2);var cutoff=cut.getFullYear()+'-'+String(cut.getMonth()+1).padStart(2,'0')+'-'+String(cut.getDate()).padStart(2,'0');
 var logged=arr(host&&host.rain).filter(function(x){return x&&x.date>=cutoff&&x.date<=now;}).reduce(function(sum,x){return sum+n(x.amount,0);},0);
 var age=host&&host.lastWeather?Date.now()-Number(host.lastWeather):Infinity,stale=!Number.isFinite(age)||age>36*60*60*1000;
 var forecast=!stale&&Array.isArray(d.rain)?d.rain.slice(0,3).reduce(function(sum,x){return sum+n(x,0);},0):null;
 var forecastDates=Array.isArray(d.time)?d.time.slice(0,3):[],notes=[];
 if(logged>=1)notes.push('<div class="gs-note gs-warn"><b>Recent rain:</b> '+logged.toFixed(2)+' inches logged in the last 3 calendar days. Beds may still be saturated. Avoid digging, tilling or walking on them until a handful of soil crumbles rather than smears.</div>');
 if(forecast!==null&&forecast>=1)notes.push('<div class="gs-note gs-warn"><b>Rain ahead:</b> about '+forecast.toFixed(2)+' inches forecast over the next 3 days'+(forecastDates.length?' ('+esc(forecastDates[0])+' onward)':'')+'. Delay loose amendments and heavy bed work if the soil is wet; avoid applying nutrients before runoff-producing rain.</div>');
 if(!notes.length&&forecast!==null&&!stale)notes.push('<div class="gs-note gs-good">No strong 3-day rainfall warning from the available data. That does not prove a bed is workable—use the squeeze test before digging or topdressing.</div>');
 if(stale)notes.push('<div class="gs-note">The saved forecast is older than 36 hours. Rain-ahead guidance is hidden until weather refreshes; recent rain entries remain available.</div>');
 if(forecast===null&&logged<1&&!stale)notes.push('<div class="gs-note">No rainfall forecast is available. Check the bed by hand before working it; do not treat missing data as dry soil.</div>');
 if(forecast===null&&logged<1&&stale)notes.push('<div class="gs-note">Rain data is missing or out of date. Check the bed by hand before working it; do not treat missing data as dry soil.</div>');
 return '<div class="section">Can I work the beds?</div><div class="card"><p class="gs-muted">A rainfall-based heads-up, not a soil sensor or a promise that every bed is dry. Soil type, slope, drainage and shade change how quickly beds dry.</p>'+notes.join('')+'<div class="gs-list"><div><b>Quick squeeze test</b><p class="gs-muted">Take soil from a few inches down. If it smears, glistens or forms a sticky ribbon, wait. If it breaks apart into crumbs with gentle pressure, light surface work is more likely to be safe.</p></div><div><b>Protect soil structure</b><p class="gs-muted">Keep beds covered with suitable mulch. Do not dig in fresh wood chips or apply manure just because the calendar says it is time.</p></div></div></div>';
}
function seasonPanel(){
 var p=seasonProfile(),done=state.seasonChecks[p.key]||{},count=p.tasks.filter(function(t){return !!done[t[0]];}).length;
 function rows(items){return items.map(function(t){var checked=!!done[t[0]];return '<div class="gs-season-task '+(checked?'is-done':'')+'"><button class="gs-check" aria-label="'+(checked?'Mark incomplete':'Mark complete')+'" onclick="gsSeasonToggle(\''+t[0]+'\')">'+(checked?'✓':'○')+'</button><div><b>'+esc(t[1])+'</b><p class="gs-muted">'+esc(t[2])+'</p></div></div>'}).join('')}
 var list=rows(p.tasks.slice(0,3)),more=rows(p.tasks.slice(3));
 return '<div class="section">What to do now · '+esc(p.phase)+'</div><div class="card"><div class="row"><div><div class="eyebrow">'+esc(p.city)+' · '+esc(p.zone)+'</div><h3 style="margin:5px 0">'+esc(p.date.toLocaleDateString(undefined,{month:'long',year:'numeric'}))+' soil-prep plan</h3></div><span class="gs-chip">'+count+'/'+p.tasks.length+' done</span></div><div class="gs-progress"><span style="width:'+(p.tasks.length?count/p.tasks.length*100:0)+'%"></span></div><p class="gs-muted">Start with these three practical jobs. Timing still depends on actual soil and weather conditions.</p>'+soilConditionPanel()+'<div class="gs-season-list">'+list+'</div>'+(more?'<details class="gs-guidance"><summary>More seasonal jobs · '+p.tasks.slice(3).length+'</summary><div class="gs-season-list">'+more+'</div></details>':'')+'<div class="gs-actions">'+btn('Reset this month','gsSeasonReset()')+'</div></div>'+
 '<div class="gs-note"><b>Manure safety:</b> Confirm the cows’ hay and pasture history. Persistent herbicides can pass through livestock and remain active in manure or compost, potentially damaging tomatoes, peppers, beans and other vegetables.</div>'+
 (compostOn()?'<details class="gs-guidance"><summary>Wood-chip compost coach</summary><div class="card"><p class="gs-muted">Wood chips are a slow, carbon-rich ingredient—not a complete compost on their own. Alabama Extension lists wood chips around 100–500:1 C:N; the starting blend for compost is roughly 25–40:1.</p><div class="gs-list"><div><b>1. Keep the chips as the brown base.</b><p class="gs-muted">Smaller chips expose more surface area and decompose faster. Mix rather than making one solid, dry chip layer.</p></div><div><b>2. Add nitrogen-rich greens.</b><p class="gs-muted">Cow manure, grass clippings and vegetable scraps can balance the carbon. Add in layers, mix well and moisten each layer. There is no reliable universal bucket ratio because manure moisture and chip size vary.</p></div><div><b>3. Use fish carefully.</b><p class="gs-muted">A labelled liquid fish product can be measured and diluted as directed. Raw fish scraps can attract animals and pests; keep them out of an exposed backyard pile unless the system is secure and actively hot-composted.</p></div><div><b>4. Protect the garden soil.</b><p class="gs-muted">Keep the wood chips as surface mulch, not mixed into the vegetable bed. Surface chips help conserve moisture and suppress weeds; mixing fresh high-carbon chips into soil can temporarily tie up nitrogen.</p></div></div><div class="gs-actions">'+(typeof window.gv5Compost==='function'?btn('Open wood-chip pile tracker','gv5Compost()'):btn('Open compost manager','gsCompost()'))+btn('Compost batches','gsCompost()')+btn('Log an organic input','gsInputs()')+'</div></div></details>':'');
}
window.gsSeasonToggle=function(id){
 var p=seasonProfile();if(!state.seasonChecks[p.key])state.seasonChecks[p.key]={};
 state.seasonChecks[p.key][id]=!state.seasonChecks[p.key][id];save();render();
};
window.gsSeasonReset=function(){var p=seasonProfile();if(confirm('Reset this month’s soil-preparation checklist?')){delete state.seasonChecks[p.key];save();render();}};
var CROP_FAMILIES={tomato:'nightshade',bellpepper:'nightshade',serrano:'nightshade',eggplant:'nightshade',cucumber:'cucurbit',zucchini:'cucurbit',watermelon:'cucurbit',cantaloupe:'cucurbit',broccoli:'brassica',brussels:'brassica',cabbage:'brassica',cauliflower:'brassica',kale:'brassica',bokchoy:'brassica',bean:'legume',beet:'root',carrot:'root',radish:'root',onion:'allium',lettuce:'leafy',spinach:'leafy',celery:'leafy',strawberry:'berry',basil:'herb',corn:'grass'};
function cropOptions(){var db=window.GV4&&Array.isArray(window.GV4.DB)?window.GV4.DB:[];return ['Not set'].concat(db.map(function(r){return r[0]+'|'+r[1];}));}
function cropSelect(label,id,value){var opts=cropOptions();return '<div class="field"><label for="'+id+'">'+esc(label)+'</label><select id="'+id+'">'+opts.map(function(o){var v=o==='Not set'?'':o;return '<option value="'+esc(v)+'" '+(v===value?'selected':'')+'>'+(o==='Not set'?'Not set':esc(o.split('|')[1]))+'</option>';}).join('')+'</select></div>';}
function cropName(v){if(!v)return 'Not set';var p=String(v).split('|');return p[1]||v;}
function cropAt(b,year){var anchor=Number(b.cropYear)||new Date().getFullYear(),offset=year-anchor;return offset===-2?b.crop2:offset===-1?b.crop1:offset===0?b.crop0:offset===1?b.cropNext:'';}
function cropFamily(v){if(!v)return '';var id=String(v).split('|')[0];return CROP_FAMILIES[id]||(window.GV6&&window.GV6.family?window.GV6.family(id):'')||'other';}
function cropRotation(b){
 var entries=[{year:new Date().getFullYear()-2,v:cropAt(b,new Date().getFullYear()-2)},{year:new Date().getFullYear()-1,v:cropAt(b,new Date().getFullYear()-1)},{year:new Date().getFullYear(),v:cropAt(b,new Date().getFullYear())},{year:new Date().getFullYear()+1,v:cropAt(b,new Date().getFullYear()+1)}],filled=entries.filter(function(x){return !!x.v;}),warnings=[];
 for(var i=1;i<entries.length;i++){var a=entries[i-1],c=entries[i];if(a.v&&c.v&&cropFamily(a.v)===cropFamily(c.v)&&cropFamily(c.v)!=='other')warnings.push(cropName(a.v)+' and '+cropName(c.v)+' are in the same crop family in consecutive seasons ('+a.year+'–'+c.year+'). Consider a different family if practical.');}
 var seen={};filled.forEach(function(x){var fam=cropFamily(x.v);if(fam&&fam!=='other')seen[fam]=(seen[fam]||0)+1;});
 Object.keys(seen).forEach(function(fam){if(seen[fam]>=3)warnings.push('This bed repeats the '+fam+' family in '+seen[fam]+' of the four recorded seasons. Check crop-specific rotation guidance and disease history.');});
 return {entries:entries,warnings:warnings};
}
function bedPlanner(){
 if(!state.beds.length)return '<div class="gs-empty">Add a bed profile to start a bed-by-bed soil plan.</div>';
 var now=today();
 return '<div class="gs-list">'+state.beds.map(function(b){
  var tests=state.tests.filter(function(t){return t.bed===b.name;}).sort(function(a,c){return (c.date||'').localeCompare(a.date||'');});
  var whole=state.tests.filter(function(t){return !t.bed||t.bed==='Whole garden';}).sort(function(a,c){return (c.date||'').localeCompare(a.date||'');});
  var test=tests[0]||whole[0]||null,scope=tests.length?'bed-specific':'garden-wide fallback';
  var age=test?daysSince(test.date):null;
  var inputs=state.inputs.filter(function(x){return (x.bed===b.name||x.bed==='Whole garden')&&x.date&&x.date<=now&&daysSince(x.date)<=120;}).sort(function(a,c){return (c.date||'').localeCompare(a.date||'');});
  var high=!!(test&&(test.pRating==='High'||test.pRating==='Very high')),warnings=[];
  if(!test)warnings.push('No lab data is recorded. Use this bed’s drainage, texture, crop performance and input history as practical clues; avoid lime or sulfur when pH is unknown and do not add concentrated nutrients by habit.');
  else if(age>730)warnings.push('This saved lab result is over two years old; treat it as historical context rather than a current measurement.');
  else if(age>365)warnings.push('This saved lab result is over a year old; treat it as context, not a current measurement.');
  if(high)warnings.push('Phosphorus is rated '+test.pRating.toLowerCase()+' on the '+scope+' report. Avoid routine manure, compost or phosphorus additions unless the lab plan calls for them.');
  if(inputs.length)warnings.push(inputs.length+' organic input record(s) in the last 120 days. Review amounts and nutrient content before adding more.');
  var latest=test?'<b>Soil baseline:</b> '+esc(test.date)+' · '+esc(scope)+' · pH '+esc(test.ph==null?'not recorded':test.ph)+' · P '+esc(test.pRating||'rating not recorded')+' · '+age+' days old':'<b>Soil baseline:</b> none recorded';
  var inputList=inputs.slice(0,3).map(function(x){return esc(x.date)+' '+esc(x.material)+' ('+esc(x.amount)+' '+esc(x.unit)+')';}).join(' · ');
  return '<div class="card"><div class="row"><div><b>'+esc(b.name)+'</b><div class="gs-muted">'+esc(b.kind)+' · '+n(b.area,0).toFixed(1)+' sq ft</div></div><span class="gs-chip">'+(test?'Lab record available':'Observation-based plan')+'</span></div><p class="gs-muted">'+latest+'</p><p class="gs-muted"><b>Crop rotation:</b> '+cropRotation(b).entries.map(function(x){return x.year+': '+esc(cropName(x.v));}).join(' · ')+'</p>'+(cropRotation(b).warnings.length?'<div class="gs-note">'+cropRotation(b).warnings.map(function(w){return esc(w);}).join(' · ')+'</div>':'')+(b.crops?'<p class="gs-muted"><b>Crop notes:</b> '+esc(b.crops)+'</p>':'')+(inputList?'<p class="gs-muted"><b>Recent inputs:</b> '+inputList+'</p>':'<p class="gs-muted">No organic inputs logged for this bed or whole garden in the last 120 days.</p>')+(warnings.length?'<div class="gs-note">'+warnings.map(function(w){return esc(w);}).join(' · ')+'</div>':'<div class="gs-note gs-good">No immediate record-based caution. Keep observing crop growth, drainage and soil structure; follow product labels for any inputs.</div>')+'<div class="gs-actions">'+btn('Edit bed','gsBedForm('+state.beds.indexOf(b)+')')+btn('Log input','gsInputForm()')+'</div></div>';
 }).join('')+'</div>';
}
/* One glance per bed — workable, covered, fed, compost, manure — from the saved
 * records only. The rules live in garden-bed-verdict.js; this only renders them. */
function verdictPanel(){
 if(!window.GardenBedVerdict||typeof window.GardenBedVerdict.build!=='function'){
   return state.beds.length ? '<div class="section">Bed verdicts</div><div class="gs-empty" role="status">Bed verdicts are still loading. Your bed records below are unchanged; reopen Soil in a moment if this stays.</div>' : '';
 }
 var host=typeof S!=='undefined'?S:null,stamp=host&&host.lastWeather?Number(host.lastWeather):NaN;
 var age=Number.isFinite(stamp)&&stamp>0?Date.now()-stamp:null;
 var stale=age===null||age>36*60*60*1000;
 var report;
 try{
  report=window.GardenBedVerdict.build({
   soil:{beds:state.beds,tests:state.tests,inputs:state.inputs,compostRecords:state.compost,manureRecords:state.manure},
   garden:{rain:arr(host&&host.rain),weather:host&&host.weather?{payload:host.weather,stale:stale}:null,weatherAgeMs:age,settings:host&&host.settings?host.settings:{}}
  },{now:new Date()});
 }catch(e){return '<div class="section">Bed verdicts</div><div class="gs-empty" role="alert">Bed verdicts could not be worked out from the saved records just now — that is unknown, not all-clear. Your records are unchanged.</div>';}
 if(!report||!Array.isArray(report.beds))return '<div class="section">Bed verdicts</div><div class="gs-empty" role="alert">Bed verdicts are unavailable right now — that is unknown, not all-clear.</div>';
 if(!report.beds.length)return '<div class="section">Bed verdicts</div><div class="gs-empty">Add a bed profile to see a one-glance verdict for it.</div>';
 return '<div class="section">Bed verdicts</div><div class="card"><p class="gs-muted">One glance per bed from your saved records only. Missing records stay unknown, and rain alone never proves a bed is workable.</p><div class="gs-list">'+report.beds.map(function(v){
  return '<div><div class="row"><b>'+esc(v.name)+'</b><span class="gs-chip">'+esc(v.headline)+'</span></div>'+v.lines.map(function(l){
   return '<div class="gs-muted"><b class="'+(l.status==='watch'?'gs-warn':l.status==='ok'?'gs-good':'')+'">'+esc(l.label)+'</b> '+esc(l.text)+'</div>';
  }).join('')+'</div>';
 }).join('')+'</div><div class="gs-actions">'+btn('Garden bed profiles','gsBeds()')+'</div></div>';
}
function render(){
 styles();
 var screen=el('soil');if(!screen)return;screen.removeAttribute('aria-busy');
 var t=totals();
 screen.innerHTML=(loadError?'<div class="card" role="alert"><b>Saved soil records could not be read</b><p class="gs-muted">This workspace may look empty, but that does not prove your beds and inputs are gone. Do not reset the app. Restore a backup from More if you have one, or reload to try again.</p></div>':'')+seasonPanel()+'<div class="hero"><div class="eyebrow">Soil-first organic growing</div><h2>Build the soil. Feed the biology. Grow stronger crops.</h2><p>Use observations, crop history and saved inputs to guide soil care. Lab reports are optional; the plan does not depend on having one.</p></div>'+
 '<div class="gsgrid"><div class="gsstat"><span class="label">Garden beds</span><b>'+state.beds.length+'</b><span class="gs-muted">'+t.area.toFixed(0)+' sq ft recorded</span></div>'+(compostOn()?'<div class="gsstat"><span class="label">Compost batches</span><b>'+t.active+'</b><span class="gs-muted">in progress</span></div>':'<div class="gsstat"><span class="label">Soil tests</span><b>'+state.tests.length+'</b><span class="gs-muted">lab reports saved</span></div>')+'<div class="gsstat"><span class="label">Input records</span><b>'+state.inputs.length+'</b><span class="gs-muted">amendments & feeds</span></div></div>'+
 verdictPanel()+'<div class="section">Bed-by-bed soil planner</div>'+bedPlanner()+'<div class="section">Manage your soil</div><div class="card"><p class="gs-muted">Start with bed profiles, crop history and observations. The calculator estimates material volume only; use product analysis, crop needs and reliable local guidance before applying nutrients.</p><div class="gs-actions">'+btn('Bed profiles','gsBeds()',true)+btn('Amendment calculator','gsCalc()')+'</div></div><div class="section">'+(compostOn()?'Compost & organic inputs':'Organic inputs')+'</div><div class="card"><p class="gs-muted">'+(compostOn()?'Track what goes into each bed, how compost is developing and any raw-manure safety intervals.':'Track what goes into each bed and any raw-manure safety intervals.')+'</p><div class="gs-actions">'+(compostOn()?btn('Compost manager','gsCompost()'):'')+btn('Organic input log','gsInputs()')+btn('Manure safety tracker','gsManure()')+'</div></div><details class="gs-guidance"><summary>Latest soil intelligence</summary>'+insights()+'</details><details class="gs-guidance"><summary>Recent activity</summary><div class="card"><div class="gs-list">'+recent()+'</div></div></details>'+
 '<div class="gs-note"><b>Important:</b> Organic does not automatically mean harmless or balanced. Compost and manure can add phosphorus and salts; fish products can supply nutrients quickly. Review material analysis, crop response, application history and product labels; avoid pH-changing amendments when pH is unknown.</div><div class="card"><div class="row"><div><b>Keep a copy of your soil records</b><div class="gs-muted">'+(compostOn()?'Export beds, compost, inputs and any historical soil-test records.':'Export beds, inputs and any historical soil-test records.')+'</div></div>'+btn('Export records','gsExport()')+'</div></div>';
}
function insights(){
 var out=[],test=state.tests.slice().sort(function(a,b){return (b.date||'').localeCompare(a.date||'');})[0];
 if(!state.beds.length)out.push('Add your garden beds and their growing areas to calculate amendment volumes.');
 if(!test)out.push('No lab report is saved. That is okay: observe drainage, compaction, earthworm activity, crop growth and leaf symptoms; keep records of every input. Avoid lime or sulfur while pH is unknown, and do not add concentrated nutrients without a clear crop-specific reason.');
 else {var age=daysSince(test.date);out.push('Latest soil test: '+esc(test.date)+' · '+esc(test.bed||'Whole garden')+(age>730?' — more than two years old; consider retesting.':age>365?' — over a year old; consider retesting.':' — use this report as your current baseline.'));if(test.ph!=null&&test.ph!=='')out.push('Recorded pH: '+esc(test.ph)+'. pH alone does not determine a lime rate; use the lab recommendation, including buffer pH when supplied.');if(test.pRating==='High'||test.pRating==='Very high')out.push('Phosphorus caution: the lab rates this sample '+test.pRating.toLowerCase()+'. Do not add manure, compost or phosphorus fertilizer by default; check the lab crop recommendation first.');if(test.recommendations)out.push('A lab nutrient recommendation is saved for this sample. Open Soil test history and follow the exact crop, rate, units and timing printed by the lab.');}
 var raw=state.manure.slice();
 raw.forEach(function(m){var wait=m.contact==='Soil-contact crop'?120:90,remain=Math.max(0,wait-daysSince(m.date));out.push((remain?'Manure harvest interval: ':'Manure interval reached: ')+esc(m.material)+' — '+(remain?remain+' days remain':'check records and local guidance')+'.');});
 if(compostOn()&&state.compost.some(function(c){return c.status!=='Finished';}))out.push(state.compost.filter(function(c){return c.status!=='Finished';}).length+' compost batch(es) are still being tracked. Confirm temperature, moisture, turning and curing before use.');
 if(!out.length)out.push('Your soil workspace is ready. Keep bed observations, crop history and input records current to improve recommendations. Lab reports can add detail but are not required.');
 return '<div class="card"><div class="gs-list">'+out.map(function(x){return '<div class="gs-muted">'+esc(x)+'</div>';}).join('')+'</div></div>';
}
function recent(){
 var a=[];
 state.inputs.forEach(function(x){a.push({date:x.date,label:x.material+' · '+x.amount+' '+x.unit});});
 state.tests.forEach(function(x){a.push({date:x.date,label:'Soil test recorded'});});
 if(compostOn())state.compost.forEach(function(x){a.push({date:x.started,label:'Compost batch: '+x.name});});
 a.sort(function(x,y){return (y.date||'').localeCompare(x.date||'');});
 return a.slice(0,5).map(function(x){return '<div class="row"><span>'+esc(x.label)+'</span><span class="gs-muted">'+esc(x.date)+'</span></div>';}).join('')||'<div class="gs-empty">'+(compostOn()?'Log a compost batch or organic input':'Log an organic input')+' to start your soil activity history.</div>';
}
function gsTests(){
 var bedOptions=['Whole garden'].concat(state.beds.map(function(b){return b.name;}));
 show('<h3>'+lineIcon('book')+'Record a soil laboratory report</h3><p class="gs-muted">Enter values exactly as printed. Soil labs use different extraction methods and units, so the app will not invent universal nutrient thresholds or fertilizer rates.</p>'+field('Sample date','gst-date','date',today())+field('Lab / report ID','gst-lab','text','')+select('Sample area / bed','gst-bed',bedOptions,'Whole garden')+field('Crop or crop group tested for','gst-crop','text','Vegetables')+'<div class="gsgrid">'+field('pH','gst-ph','number','',{step:'0.1',min:'0',max:'14'})+field('Buffer pH (if reported)','gst-buffer','number','',{step:'0.1',min:'0',max:'14'})+field('Organic matter (%)','gst-om','number','',{step:'0.1',min:'0',max:'100'})+field('CEC (unit as printed)','gst-cec','text','')+field('Phosphorus (value + unit)','gst-p','text','')+field('Potassium (value + unit)','gst-k','text','')+field('Calcium (value + unit)','gst-ca','text','')+field('Magnesium (value + unit)','gst-mg','text','')+'</div><div class="gsgrid">'+select('Lab phosphorus rating','gst-p-rating',['Not reported','Very low','Low','Optimum','High','Very high'],'Not reported')+select('Lab potassium rating','gst-k-rating',['Not reported','Very low','Low','Optimum','High','Very high'],'Not reported')+'</div><div class="field"><label for="gst-lime">Lab lime / pH recommendation (copy exact wording)</label><textarea id="gst-lime" placeholder="Include rate, material, units, and the area it applies to."></textarea></div><div class="field"><label for="gst-rec">Lab nutrient recommendations (copy exact wording)</label><textarea id="gst-rec" placeholder="Copy the crop-specific N-P-K or other recommendations, including units and timing."></textarea></div><div class="field"><label for="gst-notes">Other lab notes / method</label><textarea id="gst-notes" placeholder="Extraction method, micronutrients, salinity, sample depth, or other report notes."></textarea></div><div class="gs-note">Important: Keep the lab’s original units and wording. A recommendation for pounds per acre is not the same as pounds per 100 square feet. Do not apply a rate until the units and product analysis are clear.</div><div class="gs-actions">'+btn('Save soil test','gsSaveTest()',true)+btn('View history','gsTestHistory')+btn('Cancel','closeSheet()')+'</div>');
}
window.gsTests=gsTests;
window.gsSaveTest=function(){
 var date=val('gst-date'),ph=numval('gst-ph'),buffer=numval('gst-buffer'),om=numval('gst-om');
 if(!date)return hostToast('Enter the sample date.');
 if(ph!==null&&(ph<0||ph>14))return hostToast('pH must be between 0 and 14.');
 if(buffer!==null&&(buffer<0||buffer>14))return hostToast('Buffer pH must be between 0 and 14.');
 if(om!==null&&(om<0||om>100))return hostToast('Organic matter must be between 0 and 100%.');
 var record={id:'test-'+Date.now(),date:date,lab:val('gst-lab'),bed:val('gst-bed'),crop:val('gst-crop'),ph:ph,buffer:buffer,om:om,cec:val('gst-cec'),p:val('gst-p'),k:val('gst-k'),ca:val('gst-ca'),mg:val('gst-mg'),pRating:val('gst-p-rating'),kRating:val('gst-k-rating'),lime:val('gst-lime'),recommendations:val('gst-rec'),notes:val('gst-notes')};
 state.tests.push(record);
 save();closeSheet();render();hostToast('Soil test saved with its original lab recommendations.');
};
window.gsTestHistory=function(){
 var a=state.tests.slice().sort(function(x,y){return (y.date||'').localeCompare(x.date||'');});
 show('<h3>Soil test history</h3><p class="gs-muted">Each record preserves its sample area, lab values, ratings and the lab’s own recommendations.</p><div class="gs-list">'+(a.length?a.map(function(x){var warning=(x.pRating==='High'||x.pRating==='Very high')?'<div class="gs-note">Phosphorus is rated '+esc(x.pRating.toLowerCase())+' by the lab. Avoid adding manure, compost or phosphorus products automatically; use the lab’s crop-specific plan.</div>':'';return '<div><div class="row"><b>'+esc(x.date)+'</b><span class="gs-chip">'+esc(x.lab||'Lab not named')+'</span></div><div class="gs-muted">'+esc(x.bed||'Whole garden')+' · '+esc(x.crop||'Crop not specified')+'</div><div class="gs-muted">pH '+esc(x.ph==null?'—':x.ph)+' · Buffer pH '+esc(x.buffer==null?'—':x.buffer)+' · OM '+esc(x.om==null?'—':x.om)+'% · CEC '+esc(x.cec||'—')+'</div><div class="gs-muted">P '+esc(x.p||'—')+' ('+esc(x.pRating||'rating not entered')+') · K '+esc(x.k||'—')+' ('+esc(x.kRating||'rating not entered')+') · Ca '+esc(x.ca||'—')+' · Mg '+esc(x.mg||'—')+'</div>'+warning+(x.lime?'<p class="gs-muted"><b>Lab lime recommendation:</b> '+esc(x.lime)+'</p>':'')+(x.recommendations?'<p class="gs-muted"><b>Lab nutrient recommendations:</b> '+esc(x.recommendations)+'</p>':'')+(x.notes?'<p class="gs-muted">'+esc(x.notes)+'</p>':'')+'</div>';}).join(''):'<div class="gs-empty">No lab report is saved. Continue with soil observations and input history; a test is optional.</div>')+'</div><div class="gs-actions">'+btn('Add test','gsTests()',true)+btn('Close','closeSheet()')+'</div>');
};
function gsBeds(){
 show('<h3>'+lineIcon('soil')+'Garden bed profiles</h3><p class="gs-muted">Use separate records for in-ground plots, raised beds and containers. This helps the calculator estimate material volume correctly.</p><div class="gs-actions">'+btn('＋ Add bed','gsBedForm()',true)+'</div><div class="gs-list">'+(state.beds.length?state.beds.map(function(b,i){return '<div><div class="row"><b>'+esc(b.name)+'</b><span>'+n(b.area,0).toFixed(1)+' sq ft</span></div><div class="gs-muted">'+esc(b.kind)+' · '+esc(b.soil||'Soil not described')+' · '+esc(b.notes||'')+'</div><div class="gs-actions">'+btn('Edit','gsBedForm('+i+')')+btn('Delete','gsDeleteBed('+i+')')+'</div></div>';}).join(''):'<div class="gs-empty">No beds yet. Add one to unlock accurate volume calculations.</div>')+'</div><div class="gs-actions">'+btn('Close','closeSheet()')+'</div>');
}
window.gsBeds=gsBeds;
window.gsBedNames=function(){return state.beds.map(function(b){return b.name;});};
window.gsBedForm=function(i){
 var b=i==null?{}:state.beds[i]||{};
 var north=['top','left','right','bottom'].indexOf(b.north)>=0?b.north:'top';
 var northField='<div class="field"><label for="gsb-north">North edge</label><select id="gsb-north">'+[['top','Top'],['left','Left'],['right','Right'],['bottom','Bottom']].map(function(o){return '<option value="'+o[0]+'"'+(o[0]===north?' selected':'')+'>'+o[1]+'</option>';}).join('')+'</select></div>';
 show('<h3>'+(i==null?'Add garden bed':'Edit garden bed')+'</h3>'+field('Bed name','gsb-name','text',b.name||'')+select('Growing setup','gsb-kind',['In-ground','Raised bed','Container','Grow bag'],b.kind||'In-ground')+northField+'<div class="gsgrid">'+field('Length (feet)','gsb-l','number',b.l||'',{min:'0',step:'0.1'})+field('Width (feet)','gsb-w','number',b.w||'',{min:'0',step:'0.1'})+'</div>'+field('Soil type / texture','gsb-soil','text',b.soil||'')+select('Mulch on this bed','gsb-mulch',['No','Yes'],b.mulch===true?'Yes':'No')+'<div class="gs-note">Soil type, container/grow-bag setup and mulch feed the watering estimate for crops in this bed. A crop\'s own mulch/container choice overrides the bed.</div>'+'<div class="gs-note">Crop rotation planner · record crop families by season. This flags repeated families; it does not prescribe fertilizer rates.</div>'+cropSelect('Two seasons ago ('+(new Date().getFullYear()-2)+')','gsb-crop2',cropAt(b,new Date().getFullYear()-2))+cropSelect('Last season ('+(new Date().getFullYear()-1)+')','gsb-crop1',cropAt(b,new Date().getFullYear()-1))+cropSelect('Current season ('+new Date().getFullYear()+')','gsb-crop0',cropAt(b,new Date().getFullYear()))+cropSelect('Next season ('+(new Date().getFullYear()+1)+')','gsb-cropNext',cropAt(b,new Date().getFullYear()+1))+field('Other crop / rotation notes','gsb-crops','text',b.crops||'','placeholder="Varieties, succession dates, cover crops…"')+'<div class="field"><label for="gsb-notes">Notes</label><textarea id="gsb-notes">'+esc(b.notes||'')+'</textarea></div><div class="gs-actions">'+btn('Save bed','gsSaveBed('+(i==null?'null':i)+')',true)+btn('Cancel','closeSheet()')+'</div>');
};
window.gsSaveBed=function(i){
 var name=val('gsb-name'),l=numval('gsb-l'),w=numval('gsb-w');
 if(!name||l===null||w===null||l<=0||w<=0)return hostToast('Enter a name and positive length and width.');
 var duplicate=state.beds.some(function(x,j){return j!==i&&String(x.name||'').trim().toLowerCase()===name.trim().toLowerCase();});if(duplicate)return hostToast('Each bed needs a unique name so its soil records stay linked.');
 var northRaw=val('gsb-north'),north=['top','left','right','bottom'].indexOf(northRaw)>=0?northRaw:'top';
 var b={id:(i!==null&&state.beds[i]&&state.beds[i].id)||bid(),name:name.slice(0,80),kind:val('gsb-kind'),north:north,l:l,w:w,area:l*w,soil:val('gsb-soil').slice(0,100),crops:val('gsb-crops').slice(0,240),crop2:val('gsb-crop2'),crop1:val('gsb-crop1'),crop0:val('gsb-crop0'),cropNext:val('gsb-cropNext'),cropYear:new Date().getFullYear(),mulch:val('gsb-mulch')==='Yes',notes:val('gsb-notes').slice(0,1000)};
 if(i===null)state.beds.push(b);else {var oldName=state.beds[i]&&state.beds[i].name;if(oldName&&oldName!==b.name){['tests','inputs','manure'].forEach(function(k){state[k].forEach(function(x){if(x.bed===oldName)x.bed=b.name;});});if(typeof window.gxRenameBedRecords==='function')window.gxRenameBedRecords(oldName,b.name);if(typeof window.gv7RenameBed==='function')window.gv7RenameBed(b.id,oldName,b.name);}state.beds[i]=b;}
 save();gsBeds();
};
window.gsDeleteBed=function(i){if(confirm('Delete this bed profile?')){state.beds.splice(i,1);save();gsBeds();}};
window.gsCalc=function(){
 var opts=state.beds.map(function(b){return '<option value="'+esc(b.name)+'">'+esc(b.name)+' ('+b.area.toFixed(1)+' sq ft)</option>';}).join('');
 show('<h3>'+lineIcon('plus')+'Amendment volume calculator</h3><p class="gs-muted">Calculates volume only—not a fertilizer recommendation. Choose a target depth based on your soil plan or local extension advice.</p>'+(opts?select('Use saved bed','gsc-bed',['Custom area'].concat(state.beds.map(function(b){return b.name;})),'Custom area'):'')+'<div class="gsgrid">'+field('Area (square feet)','gsc-area','number','100',{min:'0',step:'0.1'})+field('Layer depth (inches)','gsc-depth','number','1',{min:'0',step:'0.25'})+'</div><div class="gs-actions">'+btn('Calculate volume','gsCalcRun()',true)+'</div><div id="gsc-result" class="gs-note">Enter the bed area and planned layer depth.</div><div class="gs-actions">'+btn('Close','closeSheet()')+'</div>');
 if(state.beds.length){el('gsc-bed').onchange=function(){var i=state.beds.findIndex(function(b){return b.name===this.value;},this);if(i>=0)el('gsc-area').value=state.beds[i].area;else el('gsc-area').value='100';};}
};
window.gsCalcRun=function(){
 var area=numval('gsc-area'),depth=numval('gsc-depth');
 if(area===null||depth===null||area<=0||depth<=0||depth>12)return hostToast('Enter a positive area and a depth no greater than 12 inches.');
 var cf=area*(depth/12),cy=cf/27,litres=cf*28.3168;
 el('gsc-result').innerHTML='<b>Estimated material volume</b><div class="gsgrid"><div class="gsstat"><span class="label">Cubic feet</span><b>'+cf.toFixed(2)+'</b></div><div class="gsstat"><span class="label">Cubic yards</span><b>'+cy.toFixed(3)+'</b></div><div class="gsstat"><span class="label">Litres</span><b>'+Math.round(litres)+'</b></div><div class="gsstat"><span class="label">1.5 cu ft bags</span><b>'+Math.ceil(cf/1.5)+'</b></div></div><p class="gs-muted">This is a geometric estimate. Actual application rate must be based on material analysis, crop needs, label directions and reliable local guidance; a soil report can add useful detail but is not required.</p>';
};
function gsInputs(){
 var types=['Finished plant compost','Composted cow manure','Composted poultry manure','Composted horse manure','Rabbit manure','Raw manure','Fish emulsion','Fish hydrolysate','Fish meal','Kelp / seaweed','Worm castings','Leaf mold','Cover crop residue','Other organic input'];
 show('<h3>'+lineIcon('leaf')+'Organic input log</h3><p class="gs-muted">Track exactly what went onto each bed. Record product label N-P-K when available; different products and batches are not interchangeable.</p><div class="gs-actions">'+btn('＋ Log an input','gsInputForm()',true)+'</div><div class="gs-list">'+(state.inputs.length?state.inputs.slice().sort(function(a,b){return (b.date||'').localeCompare(a.date||'');}).map(function(x){return '<div><div class="row"><b>'+esc(x.material)+'</b><span class="gs-muted">'+esc(x.date)+'</span></div><div class="gs-muted">'+esc(x.amount)+' '+esc(x.unit)+' · '+esc(x.bed||'No bed selected')+' · N-P-K '+esc(x.npk||'not recorded')+'</div><div class="gs-muted">'+esc(x.notes||'')+'</div></div>';}).join(''):'<div class="gs-empty">No organic inputs logged yet. Log manure, compost, fish or another amendment when you apply it.</div>')+'</div><div class="gs-actions">'+btn('Close','closeSheet()')+'</div>');
}
window.gsInputs=gsInputs;
window.gsInputForm=function(){
 var types=['Finished plant compost','Composted cow manure','Composted poultry manure','Composted horse manure','Rabbit manure','Raw manure','Fish emulsion','Fish hydrolysate','Fish meal','Kelp / seaweed','Worm castings','Leaf mold','Cover crop residue','Other organic input'];
 var beds=['Whole garden'].concat(state.beds.map(function(b){return b.name;}));
 show('<h3>Log organic input</h3>'+select('Material','gsi-type',types,'Finished plant compost')+field('Product / source name','gsi-name','text','')+'<div class="gsgrid">'+field('Amount applied','gsi-amount','number','',{min:'0',step:'any'})+select('Unit','gsi-unit',['cu ft','cu yd','gallons','pounds','ounces','cups','tablespoons','teaspoons','mL','litres','label rate'], 'cu ft')+'</div>'+select('Bed / area','gsi-bed',beds,'Whole garden')+field('Date applied','gsi-date','date',today())+field('N-P-K from label (optional)','gsi-npk','text','')+'<div class="field"><label for="gsi-notes">Notes / label directions / dilution</label><textarea id="gsi-notes"></textarea></div><div class="gs-actions">'+btn('Save input','gsSaveInput()',true)+btn('Cancel','closeSheet()')+'</div>');
};
window.gsSaveInput=function(){
 var amount=numval('gsi-amount');if(!val('gsi-type')||amount===null||amount<0||!val('gsi-date'))return hostToast('Enter a material, valid amount and date.');
 var x={id:'input-'+Date.now(),material:val('gsi-type')+(val('gsi-name')?' — '+val('gsi-name'):''),amount:amount,unit:val('gsi-unit'),bed:val('gsi-bed'),date:val('gsi-date'),npk:val('gsi-npk'),notes:val('gsi-notes').slice(0,1500)};
 state.inputs.push(x);
 if(x.material.indexOf('Raw manure')===0){state.manure.push({id:'manure-'+Date.now(),material:val('gsi-name')?val('gsi-name')+' raw manure':'Raw manure',date:x.date,contact:'Soil-contact crop',bed:x.bed,notes:'Automatically added from Organic Input Log. Conservative 120-day interval selected; edit the Manure Safety Tracker if the applicable crop category differs. '+(x.notes||'')});}
 save();gsInputs();
 if(x.material.indexOf('Raw manure')===0)hostToast('Raw manure logged and added to the safety tracker with a conservative 120-day interval.');
};
function gsCompost(){
 show('<h3>♻️ Compost manager</h3><p class="gs-muted">Track batches from ingredients through active heating, turning and curing. Calendar age alone does not prove compost is pathogen-safe or finished.</p><div class="gs-actions">'+btn('＋ New batch','gsCompostForm()',true)+'</div><div class="gs-list">'+(state.compost.length?state.compost.map(function(c,i){return '<div><div class="row"><b>'+esc(c.name)+'</b><span class="gs-chip">'+esc(c.status)+'</span></div><div class="gs-muted">Started '+esc(c.started)+' · '+daysSince(c.started)+' days tracked · '+esc(c.materials||'')+'</div><div class="gs-muted">Latest temperature: '+esc(c.temp||'not logged')+' · Moisture: '+esc(c.moisture||'not logged')+'</div>'+(Array.isArray(c.readings)&&c.readings.length?'<div class="gs-muted">Recent readings: '+c.readings.slice(-3).reverse().map(function(r){return esc(r.date)+' '+esc(r.time||'')+': '+esc(r.temp)+'°F';}).join(' · ')+'</div>':'')+'<div class="gs-actions">'+btn('Update','gsCompostUpdate('+i+')')+btn('Delete','gsCompostDelete('+i+')')+'</div></div>';}).join(''):'<div class="gs-empty">No compost batches yet. Create a batch to track your pile’s progress.</div>')+'</div><div class="gs-actions">'+btn('Close','closeSheet()')+'</div>');
}
window.gsCompost=gsCompost;
window.gsCompostForm=function(){
 show('<h3>Start a compost batch</h3>'+field('Batch name','gsc-name','text','Backyard compost')+field('Start date','gsc-start','date',today())+'<div class="field"><label for="gsc-materials">Materials / carbon and nitrogen sources</label><textarea id="gsc-materials" placeholder="Leaves, wood chips, vegetable scraps, grass, aged manure…"></textarea></div>'+select('Current stage','gsc-status',['Building','Active decomposition','Curing','Finished'],'Building')+field('Starting moisture observation','gsc-moist','text','Moist like a wrung-out sponge')+'<div class="gs-actions">'+btn('Create batch','gsSaveCompost()',true)+btn('Cancel','closeSheet()')+'</div>');
};
window.gsSaveCompost=function(){
 if(!val('gsc-name')||!val('gsc-start'))return hostToast('Enter a batch name and start date.');
 state.compost.push({id:'compost-'+Date.now(),name:val('gsc-name').slice(0,100),started:val('gsc-start'),materials:val('gsc-materials').slice(0,2000),status:val('gsc-status'),moisture:val('gsc-moist'),temp:'',turns:[],notes:[]});
 save();gsCompost();
};
window.gsCompostUpdate=function(i){
 var c=state.compost[i];if(!c)return;
 show('<h3>Update '+esc(c.name)+'</h3>'+select('Stage','gcu-status',['Building','Active decomposition','Curing','Finished'],c.status)+field('Current internal temperature (°F)','gcu-temp','number',c.temp||'',{step:'1'})+field('Moisture observation','gcu-moist','text',c.moisture||'')+'<div class="field"><label for="gcu-notes">Update notes</label><textarea id="gcu-notes"></textarea></div><div class="gs-actions">'+btn('Save update','gsSaveCompostUpdate('+i+')',true)+btn('Cancel','closeSheet()')+'</div><div class="gs-note">A finished status is your own assessment, not a safety certification. For manure-based compost, follow a validated composting process and applicable food-safety guidance.</div>');
};
window.gsSaveCompostUpdate=function(i){
 var c=state.compost[i];if(!c)return;
 c.status=val('gcu-status');var tempText=val('gcu-temp'),temp=tempText===''?null:Number(tempText);if(temp!==null&&(!Number.isFinite(temp)||temp<0||temp>200))return hostToast('Enter a compost temperature from 0 to 200°F.');c.temp=temp===null?'':String(temp);c.moisture=val('gcu-moist');
 if(temp!==null){if(!Array.isArray(c.readings))c.readings=[];var now=new Date();c.readings.push({date:today(),time:String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0'),temp:temp,moisture:c.moisture});if(c.readings.length>100)c.readings=c.readings.slice(-100);}
 if(!Array.isArray(c.notes))c.notes=[];
 if(val('gcu-notes'))c.notes.push({date:today(),text:val('gcu-notes').slice(0,1000)});
 if(!Array.isArray(c.turns))c.turns=[];
 if(val('gcu-notes').toLowerCase().indexOf('turn')>=0)c.turns.push(today());
 save();gsCompost();
};
window.gsCompostDelete=function(i){if(confirm('Delete this compost batch?')){state.compost.splice(i,1);save();gsCompost();}};
function gsManure(){
 show('<h3>'+lineIcon('check')+'Manure safety tracker</h3><p class="gs-muted">For raw or untreated manure used on food crops, use conservative pre-harvest intervals: 120 days where the edible portion may contact soil, and 90 days where it does not. These are USDA National Organic Program intervals, not a substitute for current local rules or food-safety advice. Properly composted manure has different handling requirements.</p><div class="gs-actions">'+btn('＋ Record manure application','gsManureForm()',true)+'</div><div class="gs-list">'+(state.manure.length?state.manure.slice().sort(function(a,b){return (b.date||'').localeCompare(a.date||'');}).map(function(m){var wait=m.contact==='Soil-contact crop'?120:90,remain=Math.max(0,wait-daysSince(m.date));return '<div><div class="row"><b>'+esc(m.material)+'</b><span class="'+(remain?'gs-warn':'gs-good')+'">'+(remain?remain+' days remain':'interval elapsed')+'</span></div><div class="gs-muted">Applied '+esc(m.date)+' · '+esc(m.contact)+' · '+esc(m.bed||'No bed specified')+'</div><div class="gs-muted">'+esc(m.notes||'')+'</div></div>';}).join(''):'<div class="gs-empty">No raw manure applications recorded. If you use raw manure, log its date and bed to track harvest safety intervals.</div>')+'</div><div class="gs-actions">'+btn('Close','closeSheet()')+'</div>');
}
window.gsManure=gsManure;
window.gsManureForm=function(){
 show('<h3>Record raw manure</h3>'+select('Manure source','gsm-type',['Cow','Horse','Chicken / poultry','Rabbit','Sheep / goat','Other animal manure'],'Cow')+field('Application date','gsm-date','date',today())+select('Crop contact category','gsm-contact',['Soil-contact crop','Crop does not contact soil'],'Soil-contact crop')+field('Bed / area','gsm-bed','text','')+field('Amount / incorporation details','gsm-notes','text','')+'<div class="gs-note">Do not apply raw manure directly to growing vegetable plants. Keep it away from harvestable produce and water sources. Do not use dog or cat feces in food gardens or compost.</div><div class="gs-actions">'+btn('Save application','gsSaveManure()',true)+btn('Cancel','closeSheet()')+'</div>');
};
window.gsSaveManure=function(){
 if(!val('gsm-date'))return hostToast('Enter the application date.');
 state.manure.push({id:'manure-'+Date.now(),material:val('gsm-type')+' raw manure',date:val('gsm-date'),contact:val('gsm-contact'),bed:val('gsm-bed'),notes:val('gsm-notes')});
 save();gsManure();
};
function exportData(){
 var blob=new Blob([JSON.stringify({version:1,exported:new Date().toISOString(),soil:state},null,2)],{type:'application/json'});
 var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='garden-soil-backup-'+today()+'.json';document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1000);
}
function attach(){
 /* The "Soil-first organic growing" card that used to sit at the foot of More
  * repeated the Soil workspace row, so it is no longer added. */
}
window.gsOpen=function(){
 if(typeof window.goTab==='function')window.goTab('soil');
 else{document.querySelectorAll('.nav button').forEach(function(b){var active=b.dataset.tab==='soil';b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});document.querySelectorAll('.screen').forEach(function(s){s.classList.toggle('active',s.id==='soil');});window.scrollTo(0,0);}
 render();
};
if(typeof window.gxSeason==='function')window.gxSeason=function(){window.gsOpen();};
window.gsExport=exportData;
function init(){
 var nav=document.querySelector('.nav');
 if(nav&&!nav.querySelector('[data-tab="soil"]')){
  var b=document.createElement('button');b.dataset.tab='soil';b.innerHTML='<span>🪱</span>Soil';b.onclick=window.gsOpen;nav.appendChild(b);
 }
 var main=document.querySelector('main.wrap');
 if(main&&!el('soil')){var sec=document.createElement('section');sec.id='soil';sec.className='screen';main.appendChild(sec);}
 attach();render();
}
window.GardenSections&&window.GardenSections.register('soil-workspace',90,init);
})();
