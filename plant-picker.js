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
 ['Leafy',/lettuce|spinach|arugula|endive|escarole|mustard|mizuna|chard|celery/i],
 ['Fruiting',/tomato|pepper|eggplant|cucumber|zucchini|squash|pumpkin|okra|cantaloupe|watermelon|melon/i]
];
function category(name){for(var i=0;i<MAP.length;i++)if(MAP[i][1].test(name))return MAP[i][0];return 'Other'}
/* Forgiving search: case/diacritic/punctuation-insensitive, every word must
 * match somewhere (any order), plurals stemmed, common synonyms expanded. */
function norm(s){return String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim()}
function stem(w){if(w.length>4&&/ies$/.test(w))return w.slice(0,-3)+'y';if(w.length>4&&/oes$/.test(w))return w.slice(0,-2);if(w.length>4&&/(ches|shes|sses|xes|zes)$/.test(w))return w.slice(0,-2);if(w.length>3&&/s$/.test(w)&&!/ss$/.test(w))return w.slice(0,-1);return w}
var PHRASES=[['green onion','bunching onion'],['spring onion','bunching onion'],['pak choi','bok choy'],['sweet pepper','bell pepper']];
var SYN={aubergine:'eggplant',courgette:'zucchini',capsicum:'pepper',beetroot:'beet',rocket:'arugula',coriander:'cilantro',chilli:'pepper',chili:'pepper',maize:'corn',sweetcorn:'corn',scallion:'bunching onion',salad:'lettuce'};
function queryTokens(q){var n=' '+norm(q)+' ';PHRASES.forEach(function(p){n=n.split(' '+p[0]+' ').join(' '+p[1]+' ')});
 var out=[];n.trim().split(' ').forEach(function(w){if(!w)return;(SYN[w]||SYN[stem(w)]||w).split(' ').forEach(function(t){out.push(stem(t))})});return out}
function searchMatches(hay,q){var h=norm(hay);return queryTokens(q).every(function(t){return h.indexOf(t)>=0})}
var CAT_ALIAS={Leafy:'greens salad',Fruiting:'fruit',Roots:'root vegetable',Herbs:'herb',Legumes:'pea bean pod',Brassicas:'cabbage family cruciferous',Alliums:'onion family','Small fruits':'berry fruit',Other:''};
function db(){return (window.GV4&&Array.isArray(window.GV4.DB))?window.GV4.DB:[]}
function flat(){return (window.GV6&&Array.isArray(window.GV6.flat))?window.GV6.flat:[]}
function entries(){
 var f=flat(),out=[];
 db().forEach(function(r,i){
  var seed=-1;for(var j=0;j<f.length;j++)if(f[j].k===r[0]){seed=j;break}
  var name=String(r[1]||''),days=Number(r[9]),cat=category(name),seedRow=seed>=0?f[seed]:null;
  out.push({key:String(r[0]),name:name,emoji:String(r[2]||'🌱'),category:cat,row:r,v4Index:i,seedIndex:seed,
   hay:name+' '+cat+' '+(CAT_ALIAS[cat]||'')+' '+(seedRow?String(seedRow.c||'')+' '+String(seedRow.fam||''):'')+' '+String(r[5]||''),
   summary:String(r[3])+'” roots · '+String(r[5])+' · '+(Number.isFinite(days)?days+'d':'—')});
 });
 return out;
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
function countHtml(shown,total){
 var ctx=(state.cat!=='All'?' in '+esc(state.cat):'')+(state.q.trim()?' for \u201c'+esc(state.q.trim())+'\u201d':'');
 return '<p class="small pp-count" role="status">Showing '+shown+' of '+total+' plants'+ctx+'</p>';
}
function listHtml(es){
 var rows=es.filter(function(e){return (state.cat==='All'||e.category===state.cat)&&searchMatches(e.hay,state.q)});
 if(!rows.length)return countHtml(0,es.length)+'<div class="empty"><b>No plants match'+(state.q.trim()?' \u201c'+esc(state.q.trim())+'\u201d':'')+(state.cat!=='All'?' in '+esc(state.cat):'')+'</b><p>Nothing in the plant list fits that. Try fewer words, another name (aubergine, courgette and coriander work), or clear the search.</p><button type="button" class="btn" data-pp-clear>Clear search'+(state.cat!=='All'?' and category':'')+'</button></div>';
 return countHtml(rows.length,es.length)+rows.map(function(e){var have=isAdded(e.name),verdict=seasonLabel(e.name);
  return '<div class="pp-row"><div class="pp-emoji">'+esc(e.emoji)+'</div><div class="pp-info"><b>'+esc(e.name)+'</b>'+(verdict?' <span class="small">'+esc(verdict)+'</span>':'')+'<div class="small">'+esc(e.summary)+'</div></div>'+
   '<div class="pp-actions"><button type="button" class="btn" data-details="'+esc(e.key)+'">Details</button>'+
   '<button type="button" class="btn primary" data-add="'+esc(e.key)+'"'+(have?' disabled':'')+'>'+(have?'Added':'Add')+'</button></div></div>';
 }).join('');
}
function bindList(){
 var sh=document.getElementById('sheet');if(!sh)return;
 sh.querySelectorAll('[data-details]').forEach(function(b){b.onclick=function(){details(b.getAttribute('data-details'))}});
 sh.querySelectorAll('[data-add]').forEach(function(b){b.onclick=function(){add(b.getAttribute('data-add'))}});
 sh.querySelectorAll('[data-pp-clear]').forEach(function(b){b.onclick=function(){state.q='';state.cat='All';open();var q=document.getElementById('pp-q');if(q)q.focus()}});
}
function bind(){
 var sh=document.getElementById('sheet');if(!sh)return;
 var q=sh.querySelector('#pp-q'),clear=sh.querySelector('#pp-clear');
 function refresh(){var l=sh.querySelector('.pp-list');if(l)l.innerHTML=listHtml(entries());if(clear)clear.hidden=!state.q;bindList()}
 if(q)q.addEventListener('input',function(){state.q=q.value;refresh()});
 if(clear)clear.onclick=function(){state.q='';if(q){q.value='';q.focus()}refresh()};
 sh.querySelectorAll('[data-cat]').forEach(function(b){b.onclick=function(){state.cat=b.getAttribute('data-cat');
  sh.querySelectorAll('[data-cat]').forEach(function(x){var on=x===b;x.classList.toggle('active',on);x.setAttribute('aria-pressed',String(on))});refresh()}});
 bindList();
}
function open(){
 var es=entries();
 if(!es.length)return modal('<h3>Add a plant</h3><p class="small">Plant data is still loading. Try again in a moment.</p><div class="actions"><button class="btn" onclick="gardenModalClose()">Close</button></div>');
 var h='<h3>Add a plant</h3><p class="small">Pick from '+es.length+' crops and varieties. Everything is filled in for you.</p>';
 h+='<div class="field"><label for="pp-q">Search plants</label><div class="pp-searchrow"><input id="pp-q" type="search" autocomplete="off" placeholder="Tomato, basil, roots…" value="'+esc(state.q)+'"><button type="button" class="btn" id="pp-clear" aria-label="Clear plant search"'+(state.q?'':' hidden')+'>Clear</button></div></div>';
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
 if(verdict||rotation)h+='<div class="card"><div class="label">Season memory</div>'+(verdict?'<p class="small">'+esc(verdict)+'</p>':'')+(rotation?'<p class="small">'+esc(rotation)+'</p>':'')+'</div>';
 h+='<div class="card"><div class="label">Care notes</div><p class="small">'+esc(r[13]||'No notes saved.')+'</p>'+
    (seed&&seed.harv?'<p class="small"><b>Harvest:</b> '+esc(seed.harv)+'</p>':'')+
    (seed&&seed.note?'<p class="small">'+esc(seed.note)+'</p>':'')+'</div>';
 h+='<div class="actions"><button class="btn primary" onclick="PlantPicker.add('+jsArg(e.key)+')"'+(have?' disabled':'')+'>'+(have?'Added':'Add to garden')+'</button>'+
    '<button class="btn" onclick="PlantPicker.open()">Back</button></div>';
 modal(h);
}
window.PlantPicker={open:open,details:details,add:add,isAdded:isAdded,entries:entries,searchMatches:searchMatches,normalizeSearch:norm,categories:function(){return CATS.slice()}};
window.gv4Lib=function(){open()};
window.gv6Kit=function(){open()};
window.addEventListener('load',function(){if(entries().length)return;setTimeout(open,0)});
})();
