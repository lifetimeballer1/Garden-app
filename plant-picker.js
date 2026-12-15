/* Garden AI - unified plant picker over GV4.DB + GV6.flat.
 * No plant data is authored here. Adds delegate to the existing gv4Add/gv6Add,
 * and the old library globals are replaced so every entry point opens this picker. */
(function(){'use strict';if(window.__plantPicker)return;window.__plantPicker=true;
function S(){return (window.S&&typeof window.S==='object')?window.S:null}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function jsArg(s){return esc(JSON.stringify(String(s==null?'':s)))}
function toast(x){try{if(typeof window.toast==='function')window.toast(x)}catch(e){}}
function modal(h){try{if(typeof window.gardenModalOpen==='function')window.gardenModalOpen(h);else if(typeof window.openSheet==='function')window.openSheet(h)}catch(e){}}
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
   summary:String(r[3])+'” roots · '+String(r[5])+' · '+(Number.isFinite(days)?days+'d':'—')});
 });
 return out;
}
/* Seed-inventory linkage: read the enhancements store read-only. Missing or
 * unreadable inventory is null, which seedStatusFor reports as unknown —
 * never as "no seeds". */
function seedRecords(){
 try{var x=JSON.parse(localStorage.getItem('garden-ai-enhancements-v1')||'null');
  return x&&Array.isArray(x.seeds)?x.seeds:null}catch(e){return null}
}
function seedStatus(name,seeds){
 if(!window.GardenCalendar)return null;
 return window.GardenCalendar.seedStatusFor(name,seeds,{});
}
function seedBadge(name,seeds){
 var st=seedStatus(name,seeds);
 if(!st||st.status==='unknown')return '';
 var text=st.status==='owned'?'Seeds: '+st.matches.filter(function(m){return !m.out}).map(function(m){return (m.qty||'recorded')+(m.year?' · '+m.year:'')}).join('; ')
  :st.status==='out'?'Seeds recorded as out':'No seeds in inventory';
 return '<div class="small pp-seeds">'+esc(text)+'</div>';
}
function seasonLabel(name){try{return window.GardenSeasonArchive?window.GardenSeasonArchive.verdictLabelFor(name):''}catch(e){return ''}}
function seasonNote(e){try{return window.GardenSeasonArchive?window.GardenSeasonArchive.rotationNoteFor({name:e.name,key:e.key}):''}catch(err){return ''}}
function isAdded(name){var s=S();return !!s&&(s.plants||[]).some(function(p){return String(p.name||'').trim().toLowerCase()===String(name||'').trim().toLowerCase()})}
function add(key){
 var e=entries().filter(function(x){return x.key===key})[0];if(!e)return toast('Plant not found');
 if(isAdded(e.name))return toast('Already in garden');
 if(e.seedIndex>=0&&typeof window.gv6Add==='function')window.gv6Add(e.seedIndex);
 else if(typeof window.gv4Add==='function')window.gv4Add(e.v4Index);
 else toast('Plant tools not loaded');
}
var state={cat:'All',q:''};
function listHtml(es){
 var q=state.q.trim().toLowerCase();
 var rows=es.filter(function(e){return (state.cat==='All'||e.category===state.cat)&&(!q||e.name.toLowerCase().indexOf(q)>=0||e.category.toLowerCase().indexOf(q)>=0)});
 if(!rows.length)return '<div class="empty"><b>No plants match</b><p>Nothing in the plant list matches '+(q?'“'+esc(state.q.trim())+'”':'this category')+(state.cat!=='All'?' in '+esc(state.cat):'')+'. Try another search or category, or add it as a custom crop below.</p></div>';
 var seeds=seedRecords();
 return rows.map(function(e){var have=isAdded(e.name),verdict=seasonLabel(e.name);
  return '<div class="pp-row"><div class="pp-emoji">'+esc(e.emoji)+'</div><div class="pp-info"><b>'+esc(e.name)+'</b>'+(verdict?' <span class="small">'+esc(verdict)+'</span>':'')+'<div class="small">'+esc(e.summary)+'</div>'+seedBadge(e.name,seeds)+'</div>'+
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
 if(!es.length)return modal('<h3>Add a plant</h3><p class="small" role="status">The plant list is not available yet — it may still be loading, or part of the app did not load. Your garden records are unchanged. Try again, or add a custom crop meanwhile.</p><div class="actions"><button class="btn primary" onclick="PlantPicker.open()">Try again</button><button class="btn" onclick="plantModal()">Add custom crop</button><button class="btn" onclick="gardenModalClose()">Close</button></div>');
 var h='<h3>Add a plant</h3><p class="small">Pick from '+es.length+' crops and varieties. Everything is filled in for you.</p>';
 h+='<div class="field"><label for="pp-q">Search plants</label><input id="pp-q" type="search" placeholder="Tomato, basil, roots…" value="'+esc(state.q)+'"></div>';
 h+='<div class="pillrow pp-cats">'+CATS.map(function(c){return '<button type="button" class="pill'+(c===state.cat?' active':'')+'" aria-pressed="'+(c===state.cat)+'" data-cat="'+esc(c)+'">'+esc(c)+'</button>'}).join('')+'</div>';
 h+='<div class="pp-list">'+listHtml(es)+'</div>';
 h+='<div class="actions" style="margin-top:14px"><button class="btn" onclick="plantModal()">Can\'t find it? Add custom</button>'+
    '<button class="btn" onclick="gv6Companions()">Neighbours &amp; spacing</button>'+
    '<button class="btn" onclick="gv4Cal()">All-crop calendar</button></div>';
 modal(h);bind();
}
function details(key){
 var e=entries().filter(function(x){return x.key===key})[0];if(!e)return toast('Plant not found');
 var r=e.row,s=S(),z=(s&&s.settings&&s.settings.zone)||'7b/8a',plan=null;
 try{if(window.GV4&&typeof window.GV4.planFor==='function')plan=window.GV4.planFor(r,z)}catch(err){}
 var when=plan?(Number(r[10])>=90?('Direct sow ~'+plan.sowOut):('Start indoors ~'+plan.sowIn+' / out ~'+plan.sowOut)):'After last frost';
 var seed=e.seedIndex>=0?flat()[e.seedIndex]:null,have=isAdded(e.name),verdict=seasonLabel(e.name),rotation=seasonNote(e);
 var h='<h3>'+esc(e.name)+'</h3><div class="pp-detail-emoji">'+esc(e.emoji)+'</div><div class="small">'+esc(e.category)+'</div>';
 h+='<div class="grid" style="margin:14px 0"><div class="metric"><span class="label">Spacing</span><b>'+esc(r[4])+'”</b></div>'+
    '<div class="metric"><span class="label">pH range</span><b>'+esc(r[6])+'–'+esc(r[7])+'</b></div>'+
    '<div class="metric"><span class="label">Germination</span><b>'+esc(r[8])+'d</b></div>'+
    '<div class="metric"><span class="label">Harvest</span><b>~'+esc(r[9])+'d</b></div>'+
    '<div class="metric"><span class="label">Water</span><b>'+esc(r[12])+'”/wk</b></div>'+
    '<div class="metric"><span class="label">Root depth</span><b>'+esc(r[3])+'”</b></div></div>';
 h+='<div class="card"><div class="label">Sowing window · zone '+esc(z)+'</div><p class="small">'+esc(when)+'</p></div>';
 var seedSt=seedStatus(e.name,seedRecords());
 if(seedSt)h+='<div class="card"><div class="label">Seeds</div><p class="small">'+esc(seedSt.label)+'</p></div>';
 if(verdict||rotation)h+='<div class="card"><div class="label">Season memory</div>'+(verdict?'<p class="small">'+esc(verdict)+'</p>':'')+(rotation?'<p class="small">'+esc(rotation)+'</p>':'')+'</div>';
 h+='<div class="card"><div class="label">Care notes</div><p class="small">'+esc(r[13]||'No notes saved.')+'</p>'+
    (seed&&seed.harv?'<p class="small"><b>Harvest:</b> '+esc(seed.harv)+'</p>':'')+
    (seed&&seed.note?'<p class="small">'+esc(seed.note)+'</p>':'')+'</div>';
 h+='<div class="actions"><button class="btn primary" onclick="PlantPicker.add('+jsArg(e.key)+')"'+(have?' disabled':'')+'>'+(have?'Added':'Add to garden')+'</button>'+
    '<button class="btn" onclick="PlantPicker.open()">Back</button></div>';
 modal(h);
}
window.PlantPicker={open:open,details:details,add:add,isAdded:isAdded,entries:entries,categories:function(){return CATS.slice()}};
window.gv4Lib=function(){open()};
window.gv6Kit=function(){open()};
window.addEventListener('load',function(){if(entries().length)return;setTimeout(open,0)});
})();
