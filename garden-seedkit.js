/* Garden AI - seed kit library.
 * The 40 varieties in a Sereniseed organic 40-pack, grouped by plant family so
 * rotation, pests and timing sit together. Dates are derived from the garden's
 * saved USDA zone via GV4.frostFor(); variety days-to-maturity and sowing method
 * drive the windows. Registering each variety in GV4.DB makes it available to the
 * v4 library, planting calendar, the weekly sow/start/transplant card on Today and the soil crop picker.
 * Idempotent, additive, no saved-data migration. */
(function(){'use strict';if(window.__gv6)return;window.__gv6=true;
function S(){return (window.S&&typeof window.S==='object')?window.S:null}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function saveH(){try{if(typeof window.save==='function')window.save()}catch(e){}}
function rer(){try{if(typeof window.render==='function')window.render()}catch(e){}}
function toast(x){try{if(typeof window.toast==='function')window.toast(x)}catch(e){}}
function modal(h){try{if(typeof window.gardenModalOpen==='function')window.gardenModalOpen(h);else if(typeof window.openSheet==='function')window.openSheet(h)}catch(e){}}

/* Groups follow plant family so the same bed is not replanted with the same family.
 * k=key, n=variety, c=common crop, e=emoji, d=root depth in, sp=spacing in,
 * g=germination days, dtm=[fastest,slowest] days to first harvest,
 * ind=weeks before last frost to start indoors (null = direct sow only),
 * out=weeks after last frost to set out or direct sow (negative = before last frost),
 * w=inches of water per week, hw=harvest window length in weeks,
 * harv=when and how to pick, note=variety note, noFall=never in the fall window. */
var GROUPS=[
{id:'nightshade',name:'Nightshades',fam:'nightshade',note:'Tomatoes, peppers and eggplant are the same family: rotate beds, never follow one nightshade with another, and do not plant them until the soil is warm.',crops:[
 {k:'tom-brandywine',n:'Brandywine Pink Tomato',c:'Tomato',e:'🍅',d:18,sp:30,sun:'Full sun',ph:[6,6.8],g:7,dtm:[78,90],ind:7,out:2,w:1.5,hw:6,
  harv:'Pick at full pink-red, dead ripe; 1–1.5 lb fruit. Crack-prone, so keep moisture even.',
  note:'Indeterminate potato-leaf heirloom. Needs tall staking and gives a moderate, very flavorful set.'},
 {k:'tom-chocolate',n:'Chocolate Cherry Tomato',c:'Tomato',ph:[6,6.8],e:'🍅',d:18,sp:30,sun:'Full sun',g:6,dtm:[65,75],ind:7,out:2,w:1.5,hw:8,
  harv:'Pick fully mahogany 1" cherries; trusses ripen a few at a time over months.',
  note:'Indeterminate and productive. Split-resistant only with even watering; cage or stake.'},
 {k:'tom-sanmarzano',n:'San Marzano Tomato',c:'Tomato',e:'🍅',d:18,sp:24,sun:'Full sun',ph:[6,6.8],g:7,dtm:[78,90],ind:7,out:2,w:1.5,hw:4,
  harv:'Pick deep red at full color; meaty paste fruit holds and finishes ripening off the vine.',
  note:'Indeterminate paste type with a late, concentrated set. Even water prevents blossom-end rot.'},
 {k:'tom-cherokee',n:'Cherokee Purple Tomato',c:'Tomato',e:'🍅',d:18,sp:30,sun:'Full sun',ph:[6,6.8],g:7,dtm:[72,85],ind:7,out:2,w:1.5,hw:6,
  harv:'Pick at dusky rose-purple with green shoulders; 12–16 oz beefsteaks.',
  note:'Vigorous vines need heavy caging. Cracks easily; mulch to slow early blight.'},
 {k:'pep-calwonder',n:'Cal Wonder Bell Pepper',c:'Pepper',e:'🫑',d:12,sp:18,sun:'Full sun',ph:[6,6.8],g:10,dtm:[65,80],ind:8,out:2,w:1,hw:6,
  harv:'Pick green at full size for more fruit, or leave 2–4 weeks longer to ripen red.',
  note:'Needs soil 60°F+ and nights above 55°F. Cold nights cause blossom drop; stake heavy plants.'},
 {k:'pep-jalapeno',n:'Jalapeño Pepper',c:'Pepper',e:'🌶',d:12,sp:15,sun:'Full sun',ph:[6,6.8],g:10,dtm:[65,75],ind:8,out:2,w:1,hw:6,
  harv:'Pick green at 3–3.5", firm and glossy; red ripe takes about 85–90 days from transplant.',
  note:'Warmth lover. Plastic mulch and row cover early, removed once days run above 85°F.'},
 {k:'pep-anaheim',n:'Anaheim Pepper',c:'Pepper',e:'🌶',d:12,sp:18,sun:'Full sun',ph:[6,6.8],g:10,dtm:[68,85],ind:8,out:2,w:1,hw:6,
  harv:'Pick 6–9" pods green for roasting, or leave them red for drying and powder.',
  note:'Mild heat (500–1500 SHU). Transplant only after nights stay above 55°F.'},
 {k:'egg-rosabianca',n:'Rosa Bianca Eggplant',c:'Eggplant',e:'🍆',d:12,sp:21,sun:'Full sun',ph:[6,6.8],g:10,dtm:[73,80],ind:9,out:2,w:1.5,hw:4,
  harv:'Pick at 4–6", glossy, before the skin dulls or seeds brown.',
  note:'Slowest of the warm-season crops to size up; set out last, with plastic mulch for heat.'}
]},
{id:'brassica',name:'Brassicas',fam:'brassica',note:'Cabbage family: they share cabbage worms, flea beetles and clubroot, so rotate and cover. Most do best as a spring or late-summer crop, not in midsummer heat.',crops:[
 {k:'broc-diciccio',n:'Di Ciccio Broccoli',c:'Broccoli',e:'🥦',d:12,sp:15,sun:'Full sun',ph:[6,7],g:7,dtm:[50,60],ind:5,out:0,w:1.5,hw:6,
  harv:'Cut the 3–4" central head before the buds open, then keep cutting side shoots for weeks.',
  note:'Side-shoot (calabrese) type with uneven maturity, which stretches the harvest. Spring and fall both work.'},
 {k:'caul-snowbally',n:'Snowball Y Cauliflower',c:'Cauliflower',e:'🥦',d:12,sp:18,sun:'Part sun',ph:[6,7],g:7,dtm:[65,75],ind:5,out:0,w:1.5,hw:2,
  harv:'Cut while curds are tight and white; tie the wrapper leaves over the head to blanch it.',
  note:'Least forgiving brassica. Never let seedlings stall or go rootbound, and keep water steady.'},
 {k:'cab-goldenacre',n:'Golden Acre Cabbage',c:'Cabbage',e:'🥬',d:12,sp:15,sun:'Full sun',ph:[6.2,7.5],g:7,dtm:[62,70],ind:5,out:-1,w:1.5,hw:3,
  harv:'Cut firm 3–4 lb heads while still tight; early types split if left standing.',
  note:'Compact, tolerates tight spacing. Sets out a week before last frost for an early summer head.'},
 {k:'kale-lacinato',n:'Lacinato Kale',c:'Kale',e:'🥬',d:10,sp:15,sun:'Full sun',ph:[6,7.5],g:7,dtm:[50,60],ind:5,out:-2,w:1,hw:10,
  harv:'Cut outer 6–8" leaves and leave the crown; flavor sweetens after frost.',
  note:'Hardy fall and overwinter crop. Row cover against cabbage worm and flea beetle.'},
 {k:'bokchoy',n:'Bok Choy',c:'Bok Choy',e:'🥬',d:6,sp:8,sun:'Part sun',ph:[6,7.5],g:5,dtm:[45,50],ind:null,out:-2,w:1,hw:2,
  harv:'Cut the whole head before the flower stalk elongates; bolting stalks cook like broccoli.',
  note:'Bolts when seedlings see nights below 50°F, so late summer and fall sowings are more reliable than spring.'}
]},
{id:'leafy',name:'Greens & salads',fam:'leafy',note:'Fast, shallow-rooted and cool-season. Sow in short successions, keep the top inch moist, and expect bolting once heat arrives.',crops:[
 {k:'let-gourmet',n:'Gourmet Mix Lettuce',c:'Lettuce',e:'🥬',d:6,sp:8,sun:'Part sun',ph:[6,7],g:7,dtm:[45,55],ind:null,out:-3,w:1,hw:6,
  harv:'Cut outer leaves or the whole head an inch above the crown for regrowth; baby leaf in 28–35 days.',
  note:'Blend, so maturity varies by leaf type. Germination fails above about 75–80°F; sow spring and late August.'},
 {k:'spi-butterflay',n:'Butterflay Spinach',c:'Spinach',e:'🍃',d:6,sp:6,sun:'Part sun',ph:[6.5,7.5],g:7,dtm:[40,50],ind:null,out:-4,w:1,hw:4,
  harv:'Cut the whole plant or outer leaves before the flower stalk forms; baby leaves at 2–4".',
  note:'Sow as soon as soil can be worked and again in late summer; bolts quickly in heat.'},
 {k:'let-pirat',n:'Pirat Lettuce',c:'Butterhead Lettuce',e:'🥬',d:6,sp:10,sun:'Part sun',ph:[6,7],g:6,dtm:[45,55],ind:null,out:-3,w:1,hw:4,
  harv:'Cut the firm softball-size head, or pick outer leaves as it fills in.',
  note:'Bolt-resistant butterhead for its type. Steady moisture keeps it sweet instead of bitter.'},
 {k:'let-greentowers',n:'Green Towers Romaine',c:'Romaine',e:'🥬',d:6,sp:11,sun:'Part sun',ph:[6,7],g:7,dtm:[60,70],ind:null,out:-3,w:1,hw:3,
  harv:'Cut the 10–12" head when firm, or harvest outer leaves; core the base for a clean cut.',
  note:'Widely adapted and slow to bolt. Strong spring and fall crops; heads hold well.'},
 {k:'aru-garden',n:'Arugula',c:'Arugula',e:'🍃',fam:'brassica',d:6,sp:4,sun:'Part sun',ph:[6,6.8],g:4,dtm:[25,40],ind:null,out:-4,w:1,hw:6,
  harv:'Cut leaves at 3–6", an inch above the crown, every 5–14 days; the flowers are edible too.',
  note:'Fastest green in the kit. Bolts in heat, so sow every 2–3 weeks; row cover against flea beetle.'},
 {k:'chard-rainbow',n:'Rainbow Blend Chard',c:'Swiss Chard',e:'🥬',d:8,sp:8,sun:'Full sun',ph:[6,7],g:7,dtm:[50,60],ind:null,out:-1,w:1.5,hw:12,
  harv:'Cut outer 8–12" leaves and leave the crown; baby leaves at about 30 days.',
  note:'Handles both heat and light frost, so it keeps yielding when lettuce has bolted.'},
 {k:'cel-tallutah',n:'Tall Utah Celery',c:'Celery',e:'🥬',d:8,sp:8,sun:'Part sun',ph:[6,7],g:18,dtm:[100,110],ind:10,out:-2,w:2,hw:6,
  harv:'Cut outer stalks once 12"+, or take the whole plant at 2–2.5 ft.',
  note:'Thirstiest crop here — never let it dry. About 10 days below 55°F makes it bolt, so harden off with water, not cold.'}
]},
{id:'root',name:'Roots & alliums',fam:'root',note:'Root crops want loose, stone-free soil and no fresh manure, which forks them. Onions bulb by daylength, not by age.',crops:[
 {k:'car-scarletnantes',n:'Scarlet Nantes Carrot',c:'Carrot',e:'🥕',d:10,sp:2,sun:'Full sun',ph:[6,7],g:14,dtm:[65,70],ind:null,out:-4,w:1,hw:4,
  harv:'Pull at 6–7" blunt roots after loosening the soil; sweetest after a light frost.',
  note:'Keep the seedbed moist until emergence and thin hard. Fresh manure forks the roots.'},
 {k:'bee-detroit',n:'Detroit Dark Red Beet',c:'Beet',e:'🥕',d:8,sp:3,sun:'Full sun',ph:[6,7.5],g:10,dtm:[55,65],ind:null,out:-4,w:1,hw:4,
  harv:'Pull at 2–3", golf-ball size; bigger roots get woody. Thinnings are edible greens.',
  note:'Each "seed" is a multigerm cluster, so thinning is mandatory. Succession sow every 2–3 weeks.'},
 {k:'tur-purpletop',n:'Purple Top White Globe Turnip',c:'Turnip',e:'🥕',d:8,sp:3,sun:'Full sun',ph:[6,7],g:7,dtm:[50,60],ind:null,out:-3,w:1,hw:4,
  harv:'Lift at 2–4"; greens are ready in about 30 days. Frost improves flavor.',
  note:'Better as a fall crop. Row cover from sowing against flea beetle and root maggot.'},
 {k:'rad-cherrybelle',n:'Cherry Belle Radish',c:'Radish',e:'🥕',d:6,sp:2,sun:'Full sun',ph:[6,7],g:5,dtm:[22,28],ind:null,out:-4,w:1,hw:4,
  harv:'Pull at 3/4–1" before the roots turn pithy. Sow another row every 1–2 weeks.',
  note:'Thin at two true leaves and keep it moist; rich soil makes leaves instead of roots.'},
 {k:'oni-sweetspanish',n:'Yellow Sweet Spanish Onion',c:'Onion',e:'🧅',d:6,sp:4,sun:'Full sun',ph:[6,7],g:10,dtm:[110,120],ind:11,out:-2,w:1,hw:2,noFall:1,
  harv:'Pull when tops fall over and necks shrivel; cure 2–3 weeks. Stores about 2–4 months.',
  note:'Long-day type needing 14–16 hours of daylight to bulb, which suits this latitude. Start indoors very early.'},
 {k:'oni-tokyolong',n:'Tokyo Long White Bunching Onion',c:'Bunching Onion',e:'🧅',d:6,sp:2,sun:'Full sun',ph:[6,7],g:9,dtm:[60,70],ind:null,out:-4,w:1,hw:8,
  harv:'Pull whole plants at about 12" tall and pencil-thick; use them fresh, not for storage.',
  note:'Non-bulbing Japanese type, neutral to daylength. Tolerates heat and light cold; sow in bands.'}
]},
{id:'legume',name:'Peas, beans & okra',fam:'legume',note:'Peas and beans fix their own nitrogen; okra is a different family (mallow) but fills the same warm-season pod slot.',crops:[
 {k:'pea-cascadia',n:'Cascadia Snap Pea',c:'Snap Pea',e:'🫛',d:8,sp:2,sun:'Full sun',ph:[6,7],g:9,dtm:[60,65],ind:null,out:-6,w:1,hw:3,
  harv:'Pick 2.5–3" pods while the seeds are still small, every 1–3 days.',
  note:'Short 18–20" vines need no trellis. Sow as soon as soil can be worked; a late-summer sowing gives a fall crop.'},
 {k:'bean-bluelake',n:'Bush Blue Lake 274 Bean',c:'Bush Bean',e:'🫘',d:8,sp:3,sun:'Full sun',ph:[6,7.5],g:8,dtm:[52,58],ind:null,out:1,w:1,hw:4,
  harv:'Pick slender 6" pods while the seeds are small and keep picking to hold production.',
  note:'Bush habit, no trellis. Inoculate seed and skip extra nitrogen; not heat tolerant, so a fall crop suits it.'},
 {k:'okr-clemson',n:'Clemson Spineless 80 Okra',c:'Okra',e:'🌱',fam:'other',d:12,sp:12,sun:'Full sun',ph:[6,7],g:12,dtm:[50,60],ind:null,out:2,w:1.5,hw:10,
  harv:'Pick 3–4" spineless pods every 1–2 days; they turn woody fast.',
  note:'Heat lover that sulks in cool soil. Soak or pre-sprout the seed before sowing.'}
]},
{id:'cucurbit',name:'Squash, melons & cucumbers',fam:'cucurbit',note:'Vine crops: give them room, bees and steady water, and sow only after the last frost into warm soil. All are frost-tender.',crops:[
 {k:'zuc-cocozelle',n:'Cocozelle Zucchini',c:'Zucchini',e:'🥒',d:12,sp:24,sun:'Full sun',ph:[6,7.5],g:7,dtm:[50,58],ind:null,out:1,w:1.5,hw:8,
  harv:'Pick at 6–8" before the seeds harden, every 1–2 days.',
  note:'Bush habit with a heavy, continuous set. Watch for powdery mildew late in the season.'},
 {k:'cuc-marketmore',n:'Marketmore Cucumber',c:'Cucumber',e:'🥒',d:12,sp:18,sun:'Full sun',ph:[6,7],g:6,dtm:[55,65],ind:null,out:2,w:1.5,hw:6,
  harv:'Pick at 8–9", dark green and firm, every 1–2 days to keep vines producing.',
  note:'Very cold-sensitive. Trellis to save space and reduce disease; even moisture at fruit set.'},
 {k:'wat-moonstars',n:'Moon & Stars Watermelon',c:'Watermelon',e:'🍉',d:18,sp:30,sun:'Full sun',ph:[6,6.8],g:7,dtm:[95,100],ind:null,out:2,w:1.5,hw:3,
  harv:'Cut when the tendril nearest the fruit browns and the ground spot yellows; fruit can reach 40 lb.',
  note:'Needs the most heat and room in the kit, and does not ripen off the vine. Count backwards from first frost.'},
 {k:'mel-halesbest',n:"Hale's Best Cantaloupe",c:'Cantaloupe',e:'🍈',d:12,sp:21,sun:'Full sun',ph:[6,7],g:7,dtm:[80,85],ind:null,out:2,w:1.5,hw:3,
  harv:'Pick at full slip — the stem separates easily, with a heavy net and a yellow ground spot.',
  note:'Limit to 2–3 fruits per vine for size. Mulch and steady water through ripening.'},
 {k:'squ-honeynut',n:'Honeynut Butternut Squash',c:'Winter Squash',e:'🎃',d:12,sp:30,sun:'Full sun',ph:[6,6.8],g:7,dtm:[105,110],ind:null,out:2,w:1.5,hw:3,
  harv:'Cut when the rind is fully tan and hard, before frost; cure 7–10 days, then store.',
  note:'Late-maturing mini butternut, so sow at the frost date rather than after it. Green fruit colors up in storage.'},
 {k:'pum-smallsugar',n:'Small Sugar Pumpkin',c:'Pumpkin',e:'🎃',d:12,sp:30,sun:'Full sun',ph:[6,6.8],g:7,dtm:[100,110],ind:null,out:2,w:1.5,hw:3,
  harv:'Cut when the rind is deep orange and hard with a corky stem, before heavy frost; cure in the sun.',
  note:'Pie type, 4–6 fruits of 6–7 lb per vine. Needs bees for pollination and uniform water.'}
]},
{id:'grass',name:'Corn',fam:'grass',note:'The only grass-family crop in the kit. Wind-pollinated, so block planting matters more than row length.',crops:[
 {k:'cor-goldenbantam',n:'Golden Bantam Corn',c:'Sweet Corn',e:'🌽',d:12,sp:10,sun:'Full sun',ph:[5.8,7],g:10,dtm:[78,85],ind:null,out:1,w:1.5,hw:2,
  harv:'About 18–24 days after silks appear: silks brown and dry, ears plump, kernels milky when pressed. Cook or freeze the same day.',
  note:'Plant in blocks of four or more short rows for pollination. Soil must be 65°F+ or the seed rots.'}
]},
{id:'herb',name:'Herbs',fam:'herb',note:'Mostly Mediterranean: lean soil, sharp drainage and full sun. Basil is the exception — it wants water and warmth.',crops:[
 {k:'bas-genovese',n:'Genovese Basil',c:'Basil',e:'🌿',d:8,sp:8,sun:'Full sun',ph:[6,7.5],g:7,dtm:[60,70],ind:6,out:2,w:1,hw:10,
  harv:'Pinch the tips at 6–8" and harvest before flowering for the best leaf quality.',
  note:'Not drought tolerant — dry soil and heat bring early bolting. Good beside tomato and pepper.'},
 {k:'ore-italian',n:'Italian Oregano',c:'Oregano',e:'🌿',d:8,sp:12,sun:'Full sun',ph:[6,8],g:10,dtm:[80,90],ind:9,out:0,w:1,hw:12,
  harv:'Cut stems once plants reach 6", just before flowering; hard cut back after each flush.',
  note:'Surface sow because the seed needs light. Slow, uneven germination; perennial in zones 4–9.'},
 {k:'thy-common',n:'Common Thyme',c:'Thyme',e:'🌿',d:8,sp:8,sun:'Full sun',ph:[6,8],g:18,dtm:[75,90],ind:9,out:0,w:1,hw:12,
  harv:'Cut only a few stems the first year so plants overwinter; later harvest at early flower.',
  note:'Surface sow and be patient (14–28 days). Wants sharp drainage; replace plants every 3–4 years.'},
 {k:'cil-cilantro',n:'Cilantro',c:'Cilantro',e:'🌿',d:8,sp:4,sun:'Part sun',ph:[6.2,6.8],g:8,dtm:[45,60],ind:null,out:-4,w:1,hw:3,
  harv:'Pick leaves from 4–6" tall before the flower stem bolts; seed heads for coriander take 90–100+ days.',
  note:'Bolts in heat, so succession sow every 2–3 weeks and use part shade in summer. A good fall crop.'}
]}
];
var FLAT=[];GROUPS.forEach(function(g){g.crops.forEach(function(x){if(!x.fam)x.fam=g.fam;FLAT.push(x)})});
function find(k){for(var i=0;i<FLAT.length;i++)if(FLAT[i].k===k)return FLAT[i];return null}
/* Crop kinds: the 32 variety prefixes map onto 27 crop kinds, so a neighbour
 * list is written once (four brassicas, three lettuces, two onions, melons and
 * winter squashes) instead of copied per variety. */
var KINDS={tom:'tomato',pep:'pepper',egg:'eggplant',broc:'brassica',caul:'brassica',cab:'brassica',kale:'brassica',bokchoy:'bokchoy',let:'lettuce',spi:'spinach',aru:'arugula',chard:'chard',cel:'celery',car:'carrot',bee:'beet',tur:'turnip',rad:'radish',oni:'onion',pea:'pea',bean:'bean',okr:'okra',zuc:'squash',cuc:'cucumber',wat:'melon',mel:'melon',squ:'wintersquash',pum:'wintersquash',cor:'corn',bas:'basil',ore:'oregano',thy:'thyme',cil:'cilantro'};
/* One neighbour list per crop kind. Traditional pairings as planning hints; the
 * tested evidence sits above them, and spacing, light and rotation are reliable. */
var COMP={
 tomato:{label:'Tomato',good:['Basil','Onion','Lettuce','Carrot','Marigold','Parsley'],avoid:['Fennel','Cabbage family','Potato','Corn']},
 pepper:{label:'Pepper',good:['Basil','Onion','Spinach','Carrot','Marigold'],avoid:['Fennel','Beans']},
 eggplant:{label:'Eggplant',good:['Beans','Thyme','Marigold'],avoid:['Fennel','Potato']},
 brassica:{label:'Brassica (cabbage family)',good:['Thyme','Oregano','Celery','Onion','Beet','Nasturtium'],avoid:['Tomato','Strawberry','Fennel']},
 bokchoy:{label:'Bok Choy',good:['Onion','Radish','Lettuce','Nasturtium'],avoid:['Tomato','Fennel']},
 lettuce:{label:'Lettuce',good:['Carrot','Radish','Onion','Strawberry','Chives'],avoid:['Fennel']},
 spinach:{label:'Spinach',good:['Peas','Beans','Radish','Strawberry'],avoid:['Fennel']},
 arugula:{label:'Arugula',good:['Lettuce','Radish','Onion'],avoid:['Fennel']},
 chard:{label:'Chard',good:['Onion','Cabbage','Lettuce','Beans'],avoid:['Beet','Fennel']},
 celery:{label:'Celery',good:['Onion','Tomato','Cabbage','Beans'],avoid:['Fennel','Parsnip']},
 carrot:{label:'Carrot',good:['Onion','Lettuce','Tomato','Radish','Peas'],avoid:['Dill','Fennel']},
 beet:{label:'Beet',good:['Onion','Lettuce','Cabbage','Garlic'],avoid:['Beans','Chard','Fennel']},
 turnip:{label:'Turnip',good:['Peas','Lettuce','Onion'],avoid:['Fennel']},
 radish:{label:'Radish',good:['Lettuce','Carrot','Cucumber','Peas'],avoid:['Fennel']},
 onion:{label:'Onion',good:['Carrot','Beet','Lettuce','Tomato','Cabbage'],avoid:['Peas','Beans','Sage']},
 pea:{label:'Peas',good:['Carrot','Radish','Turnip','Lettuce','Corn'],avoid:['Onion','Garlic','Fennel']},
 bean:{label:'Beans',good:['Corn','Cucumber','Radish','Eggplant','Marigold'],avoid:['Onion','Garlic','Beet','Fennel']},
 okra:{label:'Okra',good:['Pepper','Eggplant','Lettuce','Melon'],avoid:['Fennel']},
 squash:{label:'Zucchini / summer squash',good:['Corn','Beans','Radish','Nasturtium'],avoid:['Potato','Fennel']},
 cucumber:{label:'Cucumber',good:['Corn','Beans','Radish','Nasturtium','Lettuce'],avoid:['Potato','Sage','Fennel']},
 melon:{label:'Melon / watermelon',good:['Corn','Radish','Marigold'],avoid:['Potato','Fennel']},
 wintersquash:{label:'Winter squash / pumpkin',good:['Corn','Beans','Nasturtium','Marigold'],avoid:['Potato','Fennel']},
 corn:{label:'Corn',good:['Beans','Peas','Squash','Cucumber','Melon','Pumpkin'],avoid:['Tomato','Fennel']},
 basil:{label:'Basil',good:['Tomato','Pepper','Oregano'],avoid:['Sage','Fennel']},
 oregano:{label:'Oregano',good:['Cabbage','Broccoli','Beans','Thyme'],avoid:['Fennel']},
 thyme:{label:'Thyme',good:['Cabbage','Broccoli','Eggplant','Oregano'],avoid:['Fennel']},
 cilantro:{label:'Cilantro',good:['Spinach','Lettuce','Peas','Dill'],avoid:['Fennel']}
};
/* The short evidence block shown above the neighbour lists. Scent-repellency
 * claims do not survive testing; diversity, ground cover and trap crops do. */
var TESTED='<div class="card"><div class="label">What has actually been tested</div><p class="small">Sweet alyssum with lettuce feeds hoverflies whose larvae eat lettuce aphids. A ring of Blue Hubbard squash pulls cucumber beetles off cucumbers and summer squash. Hairy vetch mulch lifts tomato yields. Clover undersown under brassicas hides them from cabbage root fly. Three or more kinds mixed beats any single trap crop. Keep tomatoes out of a black walnut root zone.</p><p class="small">Not supported: marigolds against Colorado potato beetle, or herbs repelling pests by scent.</p></div>';
/* Between-row spacing in inches, middle of the usual seed-company range per kind. */
var ROWW={tomato:48,pepper:30,eggplant:36,brassica:24,bokchoy:12,lettuce:12,spinach:12,arugula:9,chard:12,celery:24,carrot:12,beet:12,turnip:12,radish:9,onion:12,pea:24,bean:24,okra:36,squash:60,cucumber:48,melon:60,wintersquash:60,corn:30,basil:18,oregano:24,thyme:15,cilantro:15};
function kindOf(x){var k=String(x.k),i=k.indexOf('-');return KINDS[i<0?k:k.slice(0,i)]||''}
/* Returns null when a kind has no usable neighbours, so callers must show that. */
function comp(x){var c=COMP[kindOf(x)];return (c&&c.good&&c.good.length&&c.avoid&&c.avoid.length)?c:null}
function rowOf(x){var r=ROWW[kindOf(x)];return r==null?null:r}
function spaceText(x){var r=rowOf(x);return 'Spacing '+x.sp+' in in-row, '+(r==null?'between-row spacing missing':r+' in between rows')+'.'}
function neighText(x){var c=comp(x);if(!c)return ' Neighbour data missing for this variety.';return ' Good beside: '+c.good.slice(0,3).join(', ')+'. Keep apart from: '+c.avoid.slice(0,3).join(', ')+'.'}
function audit(){var miss=FLAT.filter(function(x){return !comp(x)}).map(function(x){return x.n});if(miss.length&&typeof console!=='undefined'&&console.warn)console.warn('[garden-seedkit] neighbour data missing for: '+miss.join(', '));return miss}
function family(id){var x=find(id);return x?x.fam:''}
/* Register in the v4 crop database so the library, calendar, sow window and soil picker all see these varieties. */
function register(){var DB=window.GV4&&window.GV4.DB;if(!Array.isArray(DB))return;FLAT.forEach(function(x){for(var i=0;i<DB.length;i++)if(DB[i][0]===x.k)return;DB.push([x.k,x.n,x.e,x.d,x.sp,x.sun,x.ph[0],x.ph[1],x.g,Math.round((x.dtm[0]+x.dtm[1])/2),x.ind!=null?x.ind:99,x.out,x.w,x.note])})}
function zone(){var s=S();return (s&&s.settings&&s.settings.zone)||'7b/8a'}
function lastFrostMD(){try{if(window.GV4)return window.GV4.frostFor(zone())[0]}catch(e){}return '04-05'}
function mdDate(md,y){var p=String(md||'04-05').split('-');return new Date(y,Number(p[0])-1,Number(p[1]),12,0,0,0)}
function addDays(d,n){return new Date(d.getTime()+n*864e5)}
function iso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function fmtD(d){return d?d.toLocaleDateString(window.GardenUnits?window.GardenUnits.locale():undefined,{month:'short',day:'numeric'}):'—'}
/* Plan the upcoming season: once last frost is well behind us, show next spring's dates. */
function seasonYear(){var now=new Date(),last=mdDate(lastFrostMD(),now.getFullYear());return (now-last)/864e5>45?now.getFullYear()+1:now.getFullYear()}
function plan(x){var y=seasonYear(),last=mdDate(lastFrostMD(),y),out=addDays(last,Number(x.out||0)*7),sowIn=x.ind!=null?addDays(last,-Number(x.ind)*7):null,h0=addDays(out,x.dtm[0]),h1=addDays(out,x.dtm[1]),hEnd=addDays(h1,Number(x.hw||3)*7);return {year:y,last:last,sowIn:sowIn,out:out,h0:h0,h1:h1,hEnd:hEnd}}
function sowText(x,p){return x.ind!=null?('Indoors '+fmtD(p.sowIn)+' · set out '+fmtD(p.out)):('Sow '+fmtD(p.out))}

/* ---- Weekly tasks on Today, plus the fall window back-planned from first frost ---- */
function todayD(){var n=new Date();return new Date(n.getFullYear(),n.getMonth(),n.getDate(),12,0,0,0)}
function firstFrostMD(){try{if(window.GV4)return window.GV4.frostFor(zone())[1]}catch(e){}return '10-25'}
function frostDay(y){return mdDate(firstFrostMD(),y)}
/* Cool-season crops take a late sowing for a fall harvest; the rest need the whole season. */
function fallOk(x){if(x.noFall)return false;if(x.fam==='brassica'||x.fam==='leafy'||x.fam==='root')return true;return /^(pea|bean|cil)-/.test(String(x.k))}
/* Back off the slowest days-to-maturity plus three weeks for harvest, and the
 * fastest plus one week, so the window ends while the crop can still finish. */
function fallPlan(x,y){var ff=frostDay(y);return {ff:ff,lo:addDays(ff,-(x.dtm[1]+21)),hi:addDays(ff,-(x.dtm[0]+7))}}
function fallYear(from){return from>frostDay(from.getFullYear())?from.getFullYear()+1:from.getFullYear()}
function fallRows(from){var y=fallYear(from),rows=[];FLAT.forEach(function(x){if(!fallOk(x))return;var f=fallPlan(x,y),st='later';if(from>=f.lo&&from<=f.hi)st='open';else if(from<f.lo&&(f.lo-from)<=28*864e5)st='soon';else if(from>f.hi&&from<=f.ff)st='passed';rows.push({x:x,f:f,st:st})});rows.sort(function(a,b){return a.f.lo-b.f.lo});rows.year=y;return rows}
function inGarden(name){var s=S();return !!s&&(s.plants||[]).some(function(p){return String(p.name||'').toLowerCase()===String(name).toLowerCase()})}
function kitRow(x,date,note,noAdd){var i=FLAT.indexOf(x),have=inGarden(x.n),btn=noAdd?'':'<button class="gxbtn" '+(have?'disabled':'')+' onclick="gv6Add('+i+')">'+(have?'In garden':'Add')+'</button>';return '<div class="tableline" style="flex-wrap:wrap"><span>'+x.e+' '+esc(x.n)+(note?' <small>'+esc(note)+'</small>':'')+'</span><span style="display:flex;align-items:center;gap:9px;margin-left:auto">'+(date?'<b class="small">'+esc(date)+'</b>':'')+btn+'</span></div>'}
function seasonEvents(){var out=[];FLAT.forEach(function(x){var p=plan(x);if(x.ind!=null){out.push({x:x,t:'start',d:p.sowIn});out.push({x:x,t:'transplant',d:p.out})}else out.push({x:x,t:'sow',d:p.out})});return out}
/* One line for a fall window: the window, its status, and an Add button only while
 * the window is open or still ahead. A passed window is shown as closed with no
 * button, so the list never invites a sowing that cannot ripen before frost. */
function fallLine(r,from){var gone=r.st==='passed',days=Math.round((r.f.lo-from)/864e5),note=r.st==='open'?'open now':r.st==='soon'?'opens in '+days+(days===1?' day':' days'):gone?'too late for a fall crop':'',i=FLAT.indexOf(r.x),have=inGarden(r.x.n),right=gone?'<b class="small warn">closed</b>':'<button class="gxbtn" '+(have?'disabled':'')+' onclick="gv6Add('+i+')">'+(have?'In garden':'Add')+'</button>';return '<div class="tableline"><span style="min-width:0"><b>'+r.x.e+' '+esc(r.x.n)+'</b><br><small>sow '+esc(fmtD(r.f.lo)+'–'+fmtD(r.f.hi))+(note?' · '+esc(note):'')+'</small></span>'+right+'</div>'}
function fallBlock(from,rows){
 var open=rows.filter(function(r){return r.st==='open'||r.st==='soon'});
 var h='<div class="label" style="margin:14px 0 3px">Fall sowing · first frost '+esc(fmtD(frostDay(rows.year)))+'</div>';
 if(!open.length){
  var later=rows.filter(function(r){return r.st==='later'})[0];
  if(later)h+='<p class="small">Nothing to sow yet: fall windows open '+esc(fmtD(later.f.lo))+', for '+rows.length+' varieties. Open all fall dates for the list.</p>';
  else{var mh=rows.reduce(function(a,r){return r.f.hi>a?r.f.hi:a},rows[0].f.hi);h+='<p class="small">This year\'s fall windows have closed (the last ended '+esc(fmtD(mh))+'). Next year\'s dates appear after first frost.</p>'}
  return h}
 open.slice(0,5).forEach(function(r){h+=fallLine(r,from)});
 if(open.length>5)h+='<p class="small">'+(open.length-5)+' more opening within four weeks · open all fall dates.</p>';
 return h}
function todayCard(){
 var s=S();if(!s)return '';
 var from=todayD(),to=addDays(from,6),rows=fallRows(from),all=seasonEvents();
 var live=rows.filter(function(r){return r.st==='open'||r.st==='soon'});
 var week=all.filter(function(e){return e.d>=from&&e.d<=to}).sort(function(a,b){return a.d-b.d});
 var h='<div class="section">Seed kit · this week</div><div class="card"><div class="row"><div><div class="label">Sow · start · transplant</div><b>'+esc(fmtD(from)+' – '+fmtD(to))+'</b></div><span class="small">zone '+esc(zone())+'</span></div>';
 [['start','Start indoors'],['sow','Sow outdoors'],['transplant','Set out / transplant']].forEach(function(g){var rr=week.filter(function(e){return e.t===g[0]});if(!rr.length)return;h+='<div class="label" style="margin:13px 0 3px">'+g[1]+'</div>';rr.forEach(function(e){h+=kitRow(e.x,fmtD(e.d))})});
 if(!week.length){
  if(live.length)h+='<p class="small">No spring sowings due this week; the fall windows below are the work now.</p>';
  else{h+='<p class="small">Nothing in the kit is due this week. Next up:</p>';all.filter(function(e){return e.d>to}).sort(function(a,b){return a.d-b.d}).filter(function(e,i,a){return a.findIndex(function(o){return o.x.k===e.x.k})===i}).slice(0,3).forEach(function(e){h+=kitRow(e.x,fmtD(e.d),e.t==='start'?'indoors':e.t==='sow'?'sow':'set out')})}
 }
 h+=fallBlock(from,rows);
 h+='<div class="actions" style="margin-top:13px"><button class="gxbtn" onclick="gv6Kit()">Full seed kit</button><button class="gxbtn" onclick="gv6Fall()">All fall dates</button></div>';
 h+='<p class="small">Windows come from your saved zone: last frost '+esc(lastFrostMD())+', first frost '+esc(firstFrostMD())+'. Weather and the packet still decide, so treat these as reminders rather than guarantees.</p></div>';
 return h}
window.gv6Fall=function(){
 var s=S();if(!s)return;var from=todayD(),rows=fallRows(from);
 var h='<h3>Fall sowing · '+rows.year+'</h3><p class="small">Counted back from first frost ('+esc(fmtD(frostDay(rows.year)))+', zone '+esc(zone())+'): each window runs from the slowest days-to-maturity plus three weeks for harvest to the fastest plus one week. Hardy greens and roots keep yielding after light frost; frost-tender crops need to finish first.</p>';
 rows.forEach(function(r){h+=fallLine(r,from)});
 h+='<p class="small">Passed windows are kept for reference and cannot be added \u2014 sowing that late will not ripen before frost. Direct sow outdoors for a fall crop. Where a spring sowing is also listed, the fall one is usually the easier of the two for these crops.</p><div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gv6Kit()">Back to seed kit</button><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';
 modal(h)};
window.gv6Kit=function(){var s=S();if(!s)return;var have={};(s.plants||[]).forEach(function(p){have[String(p.name||'').toLowerCase()]=1});var h='<h3>Seed kit · 40 varieties</h3><p class="small">The Sereniseed pack, grouped by plant family so rotation, pests and timing stay together. Windows are worked out from your saved zone ('+esc(zone())+', last frost ~'+esc(lastFrostMD())+'). Weather and the packet still decide.</p>';GROUPS.forEach(function(g){h+='<div class="section">'+esc(g.name)+'</div><div class="card"><p class="small">'+esc(g.note)+'</p>';g.crops.forEach(function(x){var p=plan(x),i=FLAT.indexOf(x),already=have[String(x.n).toLowerCase()];var sub=String(x.c).toLowerCase()===String(x.n).toLowerCase()?'':' <small>'+esc(x.c)+'</small>';h+='<div class="tableline" style="flex-wrap:wrap;align-items:flex-start"><span style="min-width:56%"><b>'+x.e+' '+esc(x.n)+'</b>'+sub+'<br><small>🌱 '+esc(sowText(x,p))+'</small><br><small>🧺 '+fmtD(p.h0)+'–'+fmtD(p.hEnd)+' · '+x.dtm[0]+'–'+x.dtm[1]+' days · '+x.sp+'" in-row</small><br><small>'+esc(x.harv)+'</small></span><button class="gxbtn" '+(already?'disabled':'')+' onclick="gv6Add('+i+')">'+(already?'In garden':'Add')+'</button></div>'});h+='</div>'});h+='<p class="small">Days to maturity are seed-industry ranges, not a promise. Cool-season crops (peas, greens, roots, brassicas) also take a late-summer sowing for a fall harvest; warm-season crops need frost-free soil. Dates are planning estimates you can edit on each plant.</p><div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gv6Companions()">'+lineIcon('leaf')+'Neighbours &amp; spacing</button><button class="gxbtn" onclick="gv4Cal()">All-crop calendar</button><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';modal(h)};
window.gv6Add=function(i){var s=S(),x=FLAT[i];if(!s||!x)return;if((s.plants||[]).some(function(p){return String(p.name||'').toLowerCase()===String(x.n).toLowerCase()})){toast('Already in garden');return}var p=plan(x);s.plants.push({id:'v6-'+x.k+'-'+Date.now().toString(36),name:x.n,emoji:x.e,depth:x.d,interval:Number(x.w)>=1.5?3:2,sun:x.sun,stage:'Growing',moisture:55,plantedDate:iso(p.out),harvestDate:iso(p.h0),notes:x.note+' '+spaceText(x)+' Germ ~'+x.g+' d, harvest ~'+x.dtm[0]+'–'+x.dtm[1]+' d. '+x.harv+neighText(x)});saveH();rer();toast(x.n+' added');window.gv6Kit()};
window.gv6Companions=function(){if(!S())return;var h='<h3>Neighbours & spacing</h3><p class="small">One line per crop: in-row spacing is the range across the kit varieties of that crop, between-row is the usual spacing. Pairings are traditional charts, kept as planning hints; the tested evidence is below, and spacing, light and rotation are the reliable part. Fennel is the one plant to keep out of the beds.</p>'+TESTED;GROUPS.forEach(function(g){var kinds=[];g.crops.forEach(function(x){var k=kindOf(x);if(kinds.indexOf(k)<0)kinds.push(k)});h+='<div class="section">'+esc(g.name)+'</div><div class="card">';kinds.forEach(function(k){var crops=g.crops.filter(function(x){return kindOf(x)===k}),sp=crops.map(function(x){return x.sp}),lo=Math.min.apply(null,sp),hi=Math.max.apply(null,sp),c=COMP[k],r=ROWW[k];h+='<div class="tableline" style="flex-wrap:wrap"><span style="min-width:60%"><b>'+crops[0].e+' '+esc(c?c.label:k)+'</b> <small>'+esc(crops.map(function(x){return x.n}).join(' \u00b7 '))+'</small><br><small>\ud83d\udccf '+(lo===hi?lo:lo+'\u2013'+hi)+' in in-row \u00b7 '+(r==null?'row spacing missing':r+' in between rows')+'</small>'+(c?'<br><small class="good">\u2714 '+esc(c.good.join(', '))+'</small><br><small class="warn">\u2715 '+esc(c.avoid.join(', '))+'</small>':'<br><small class="warn">\u26a0 Neighbour data missing for this crop \u2014 add it to garden-seedkit.js</small>')+'</span></div>'});h+='</div>'});h+='<p class="small">Between-row distances are the middle of the usual seed-company range for the crop. Narrow rows are fine if you can still walk and harvest; wider rows help airflow in humid weather.</p><div class="actions" style="margin-top:12px"><button class="gxbtn" onclick="gv6Kit()">Back to seed kit</button><button class="gxbtn" onclick="gardenModalClose()">Close</button></div>';modal(h)};
function nextSowingRow(){var from=todayD(),to=addDays(from,6),all=seasonEvents(),due=all.filter(function(e){return e.d>=from&&e.d<=to}).sort(function(a,b){return a.d-b.d}),chosen=due[0]||all.filter(function(e){return e.d>to}).sort(function(a,b){return a.d-b.d})[0];if(!chosen)return '<div class="next-sowing"><div><b>Next sowing</b><span>No upcoming seed-kit date is available</span></div><button class="btn" onclick="gv6Kit()">Seed kit</button></div>';var i=FLAT.indexOf(chosen.x),dueNow=due.length>0,have=inGarden(chosen.x.n),kind=chosen.t==='start'?'indoors':chosen.t==='sow'?'outdoors':'transplant';return '<div class="next-sowing"><div><b>Next sowing</b><span>'+esc(chosen.x.n)+' · '+kind+' · '+esc(fmtD(chosen.d))+'</span></div>'+(dueNow&&!have?'<button class="btn" onclick="gv6Add('+i+')">Add</button>':have?'<span class="small">In garden</span>':'<button class="btn" onclick="gv6Kit()">Seed kit</button>')+'</div>'}
window.GV6={groups:GROUPS,flat:FLAT,family:family,plan:plan,comp:comp,rowOf:rowOf,audit:audit,today:todayCard,nextSowing:nextSowingRow,fall:fallRows};
function inject(){try{
 var target=document.getElementById('more-plan');var existing=document.getElementById('gv6');var seedKitOn=!window.GardenFeatures||window.GardenFeatures.isOn(S()&&S().settings,'seedKit');if(!seedKitOn){if(existing)existing.remove();return}if(target&&!existing){var b=document.createElement('div');b.id='gv6';b.className='card';b.innerHTML='<div class="label">Seed kit · 40 varieties</div><p class="small">Your saved seed varieties, grouped by plant family, with sowing windows for zone '+esc(zone())+'.</p><div class="actions"><button class="gxbtn" onclick="gv6Kit()">'+lineIcon('seed')+'Open seed kit</button><button class="gxbtn" onclick="gv6Companions()">Neighbours &amp; spacing</button></div>';target.appendChild(b)}

}catch(e){}}
register();audit();window.addEventListener('load',register);
window.GardenSections&&window.GardenSections.register('seed-kit-sections',40,inject);
})();
