// Falling cards (Ethan, 2026-12-22: "Lets do it"): a question drifts down, answer it before it lands. This is the game
// only: the page's play button, cards, review schedule and end screen come in through g (src/games.js).
// A typed answer only has to be close (Ethan, 2026-12-22: "it has to be close but not the exact same as definition"). It
// is checked at each pause in the typing. When it is close enough the box and the card turn into the card's own words.
// Until then the card shows a blank for every word, and fills in only the words that were typed.
// One animation frame loop runs the fall and every pause on an answer, so a hidden tab stops all of it and stop() has
// one thing to cancel. Sizes are measured, not guessed: the game takes the height the phone keyboard leaves free, the
// choices shrink before the stage does, and the card shrinks its text and only then scrolls.
export const FALL_CSS = `
.fa-on{overflow:hidden}
.fa-game{display:flex;flex-direction:column;gap:.6rem;max-height:46rem;padding-bottom:max(.75rem,env(safe-area-inset-bottom))}
.fa-game.fa-kb{padding-bottom:.5rem}
.fa-stage{flex:1;min-height:0;position:relative;overflow:hidden;border-radius:1.4rem;background:var(--soft)}
.fa-warm{position:absolute;inset:0;background:var(--hl-soft);opacity:0;transition:opacity .7s cubic-bezier(.16,1,.3,1)}
.fa-card{position:absolute;top:0;left:50%;width:min(88%,25rem);margin-left:calc(min(88%,25rem)/-2);z-index:20;display:flex;flex-direction:column;padding:1em .9em;text-align:center;line-height:1.35;overflow-wrap:anywhere;color:var(--ink);background:var(--card);border:2px solid var(--ink);border-radius:1.1rem;box-shadow:0 .5rem 1.2rem -.6rem var(--shadow);animation:fa-in .24s cubic-bezier(.16,1,.3,1);will-change:transform}
@keyframes fa-in{from{opacity:0;translate:0 -.5rem}}
.fa-body{min-height:0;padding:.15em 0 .3em;overflow:auto;overscroll-behavior:contain}
.fa-q{text-wrap:balance}
.fa-a{margin-top:.55em;padding-top:.55em;border-top:1px solid var(--line2);font-weight:650;text-wrap:balance}
.fa-ok .fa-a,.fa-no .fa-a{border-top-color:currentColor}
.fa-a b{font-weight:inherit;color:transparent;border-bottom:2px solid var(--line2);user-select:none;transition:color .16s,border-color .16s}
.fa-a .fa-near{border-color:var(--good)}.fa-a .fa-got{color:inherit;border-color:transparent}
.fa-you{margin-top:.5em;font-size:.8em;opacity:.8}
.fa-card.fa-ok{border-color:var(--good);background:linear-gradient(var(--good-bg) 0 0),var(--card);animation:fa-pop .34s cubic-bezier(.2,.8,.3,1)}
@keyframes fa-pop{35%{scale:1.045}}
.fa-card.fa-no{border-color:var(--bad);background:linear-gradient(var(--bad-bg) 0 0),var(--card)}
.fa-card.fa-gone,.fa-card.fa-drop{transition:translate .24s cubic-bezier(.5,0,.9,.5),scale .24s ease-in,opacity .1s ease-in .15s;opacity:0}
.fa-card.fa-gone{translate:0 var(--fa-up);scale:.94}.fa-card.fa-drop{translate:0 1.5rem}
.fa-pile i,.fa-done i{position:absolute;left:50%;width:min(88%,25rem);margin-left:calc(min(88%,25rem)/-2);background:var(--card);border:1.5px solid var(--ink);border-radius:.7rem}
.fa-pile i{bottom:-6px}
.fa-done i{top:-10px;height:14px;border-color:var(--good);background:linear-gradient(var(--good-bg) 0 0),var(--card)}
.fa-bit{position:absolute;bottom:.5rem;left:50%;width:.6rem;height:.8rem;z-index:22;border-radius:2px;background:var(--accent);opacity:0;pointer-events:none}
.fa-bit:nth-child(even){background:var(--card);border:1.5px solid var(--ink)}
.fa-time{position:absolute;inset:0 0 auto;height:.4rem;z-index:21;background:var(--accent);transform-origin:0 50%}
.fa-form{flex:none;display:flex;gap:.5rem;margin:0}
.fa-form input{flex:1;min-width:0;height:3rem;font:inherit;font-size:1.05rem;padding:0 1rem;border-radius:1rem;border:2px solid var(--line2);background:var(--card);color:var(--ink)}
.fa-form input:focus{outline:none;border-color:var(--ink)}
.fa-form input.fa-bad,.fa-form input.fa-bad:focus{border-color:var(--bad);background:linear-gradient(var(--bad-bg) 0 0),var(--card)}
.fa-form input.fa-yes,.fa-form input.fa-yes:focus{border-color:var(--good);background:linear-gradient(var(--good-bg) 0 0),var(--card);font-weight:650}
.fa-form button{flex:none;min-width:6.4rem;height:3rem;padding:0 .9rem;border:2px solid var(--btn);border-radius:1rem;background:var(--btn);color:var(--btn-ink);font-weight:650;font-size:1rem;white-space:nowrap}
.fa-form .fa-mine{min-width:0}.fa-form .fa-mine:not([hidden])+button{min-width:0}
.fa-form .fa-quiet{background:var(--card);color:var(--ink);border-color:var(--line2)}
.fa-form.fa-shake{animation:fa-shake .28s}
@keyframes fa-shake{25%{translate:-5px}50%{translate:4px}75%{translate:-3px}}
.fa-opts{flex:none;display:grid;grid-auto-rows:max-content;gap:.5rem;overflow:auto;overscroll-behavior:contain;padding:3px;margin:-3px}
.fa-opts:focus{outline:none}
.fa-opts button{display:flex;gap:.7em;align-items:center;min-width:0;min-height:2.75rem;padding:.5em .9em;text-align:left;font-size:inherit;line-height:1.3;border-radius:1rem;border:2px solid var(--line2);background:var(--card);color:var(--ink)}
.fa-opts i{flex:none;display:grid;place-items:center;width:1.4rem;height:1.4rem;border-radius:50%;background:var(--soft);color:var(--muted);font-style:normal;font-size:.8125rem;font-weight:700}
.fa-opts span{min-width:0;overflow-wrap:anywhere}.fa-opts button>span{flex:1;overflow:auto hidden}
.fa-opts .fa-yes{border-color:var(--good);background:linear-gradient(var(--good-bg) 0 0),var(--card)}
.fa-opts .fa-bad{border-color:var(--bad);background:linear-gradient(var(--bad-bg) 0 0),var(--card)}
.fa-form button:focus-visible,.fa-opts button:focus-visible{outline:2px solid var(--ink);outline-offset:1px}
@media (hover:none){.fa-opts i{display:none}}
@media (min-width:560px){.fa-opts{grid-template-columns:1fr 1fr}}
`;

// Is a typed answer close enough to the card's? It runs on the page, with no network. It compares the words that carry
// meaning, and would rather miss a right answer than pass a wrong one:
// - small words, order, case, accents, punctuation, plurals, -ing, -ed and a slip or two in a long word are forgiven;
// - AXES are opposites: a word matches the others on its side, and the other side is a wrong answer. A star marks the
//   ones an answer cannot leave out. SAME are plain synonyms. TWINS are different words one slip apart;
// - numbers and single letters are exact, and a "not" has to sit on the same word;
// - when the card sets two things against each other, the words have to come in the card's order;
// - words the question gives away count for nothing, and text that fits another card as well is wrong.
// close(text, answer, others, ask) gives {ok, near, got}. near is a shorter answer that is right as far as it goes: half the
// words that count, none of its own and nothing against the card. It passes on enter or as the card lands, not in the
// middle of the typing.  got[i] is 2 when word i of the answer (split at spaces) was typed, 1
// when a word with the same meaning was, else 0. close.can(answer) is false when there is nothing here to compare.
export const CLOSE_JS = String.raw`const close=(()=>{
const bag=(t)=>new Set(t.split(' '));
const STOP=bag('a an the and or but of in on at to for with by as is are was were be been being am it its this that these those they them their there then than which who whom whose what when where how why do does did doing done has have had having can could may might will would should must shall so if such also just very quite about roughly around generally usually often mainly mostly chiefly nearly almost typically especially some any each every another other others one ones you your yours yourself we our us i me my he she his her him from onto upon within between among through throughout during while until across along over under up down out off via per own both either something thing things someone somebody like because since therefore thus called known named refer refers mean means meaning default follow follows followed following basically really actually etc ie eg ce ad if whether vs versus get gets getting got go goes going only much made largely containing equals plus many several certain toward towards');
const WEAK=bag('view belief idea concept term school state against part way person people group process time system type kind form side place area main small word use used using set level amount number');
// Words that name a whole kind of thing: next to the word that matters they add nothing, and alone they say nothing.
const KIND=bag('theory policy act law rule effect test model method cell cells bone muscle nerve enzyme hormone vitamin acid valve disease syndrome disorder organ tissue reaction bond energy force war battle treaty amendment party court rate cost risk value layer lobe gland artery vein protein molecule data analysis search tree number amount level light solution pressure conditioning selection reflex ratio price demand supply income system structure');
const NEG=bag('not no never without cannot neither nor none non lack lacks lacking absent fail fails failed unable cant dont doesnt didnt isnt arent wasnt werent wont wouldnt couldnt shouldnt hasnt havent');
const TURN=bag('but so because although though while whereas instead rather');
const NUM={zero:'0',two:'2',three:'3',four:'4',five:'5',six:'6',seven:'7',eight:'8',nine:'9',ten:'10',eleven:'11',twelve:'12',thirteen:'13',fourteen:'14',fifteen:'15',sixteen:'16',seventeen:'17',eighteen:'18',nineteen:'19',twenty:'20',thirty:'30',forty:'40',fifty:'50',sixty:'60',hundred:'100',thousand:'1000',second:'2nd',third:'3rd',thirds:'3rd','3th':'3rd',fourth:'4th',fourths:'4th',quarters:'4th',fifth:'5th',sixth:'6th'},ROMAN={ii:'2',iii:'3',iv:'4',vi:'6',vii:'7',viii:'8',ix:'9'};
const AXES=[
'*more most high higher highest greater greatest increase increased increases increasing rise rises rising rose raise raises raised raising grow grows growing grew growth excess above exceed exceeds larger bigger/less least fewer fewest few low lower lowest lowers lowered lowering decrease decreased decreases decreasing fall falls falling fell drop drops dropped decline declines reduce reduces reduced reducing below smaller shrink shrinks','gain gains gained gaining/lose loses lost losing loss',
'large larger largest big bigger biggest huge great/small smaller smallest tiny little','long longer longest/short shorter shortest shorten shortens','tall taller/short shorter','fast faster fastest quick quickly rapid rapidly quicker speed speeds speeding/slow slower slowly slowest slows',
'before prior earlier early/after later afterward late','first begin begins beginning start starts starting started began begun initial/last end ends ending ended final finish finishes finished stop stops','old older oldest ancient/new newer newest newly recent young younger',
'*left/right','into inside inner inward inwards internal within enter enters entering/outof outside outer outward outwards external exit exits leave leaves leaving','open opens opening opened/close closes closing closed shut shuts','*positive positively/negative negatively','buy buys buying bought buyer buyers/sell sells selling sold seller sellers','same identical equal alike similar/different differently differ differs unequal opposite','strong stronger strongest strongly/weak weaker weakest weakly','hot hotter warm warmer heat/cold colder cool cooler','rich richer wealthy/poor poorer','true/false','towards toward/awayfrom','top upper above/bottom lower below','front/back','over/under','*active actively/passive passively','alive living live/dead dying die dies death','day/night','male males men man/female females women woman','mother/father','north northern/south southern','east eastern/west western','asset assets/liability liabilities','debit debits/credit credits','supply supplied/demand demands demanded','import imports/export exports','cause causes/effect effects result','acid acids acidic/base bases basic alkaline','anterior/posterior','dorsal/ventral','superior/inferior','proximal/distal','medial/lateral','sensory/motor','artery arteries/vein veins','atrium atria atrial/ventricle ventricles ventricular','dominant/recessive','voluntary/involuntary','primary/secondary','fixed/variable','contract contracts contracting contraction constrict constricts constricting constriction/relax relaxes relaxing relaxation dilate dilates dilating dilation widen widens widening','absorb absorbs absorbing absorption/release releases releasing released secrete secretes secreting','stimulate stimulates stimulating activate activates activating trigger triggers/inhibit inhibits inhibiting suppress suppresses suppressing block blocks blocking','accept accepts/reject rejects','lend lends lender/borrow borrows borrower','wide wider widens/narrow narrower narrows narrowing narrowed','thick thicker/thin thinner','hard/soft','majority/minority','maximum maximize maximizes/minimum minimize minimizes','single/multiple','simple/complex','attract attracts attracting attraction/repel repels repelling repulsion','win wins won/lose loses lost','push pushes/pull pulls','public/private','real/nominal','gross/net','valid/invalid','inductive/deductive','rural/urban','aerobic/anaerobic','homozygous/heterozygous','prokaryotic prokaryote prokaryotes/eukaryotic eukaryote eukaryotes','genotype/phenotype','sympathetic/parasympathetic','systolic systole/diastolic diastole','monosaccharide/polysaccharide','solid/liquid','liquid fluid/gas','exothermic/endothermic','reactant reactants/product products','oxidation oxidize oxidized/reduction reduced','win/lose','unconditioned/conditioned','add adds adding added/remove removes removing removed subtract subtracts','build builds building make makes making made create creates creating produce produces producing form forms forming synthesize synthesizes/break breaks breaking broke broken split splits splitting digest digests digesting destroy destroys destroying','always/never','plaintiff/defendant','legislative legislature/executive/judicial','federal national/state states','saturated/unsaturated','microscopic/macroscopic','union/confederacy confederate'];
const SAME=['turn turns turning turned convert converts converting converted change changes changed become becomes','run runs running ran lead leads leading led rule rules ruled ruling','protect protects protecting cover covers','basic smallest','imported import imports','remember remembering remembers memory','spine spinal','better best','clean cleans filter filters','write writes writing wrote written author','gap gaps space spaces place places','fear fears scared afraid phobia','job jobs work','percent percentage share','fast quick quickly','copy copies copying duplicate duplicates replicate replicates','find finds finding locate locates discover discovers discovered','own owns owned have','rule rules ruled govern governs governed','fight fights fighting fought battle','talk talks talking speak speaks speaking speech','goods products','carry carries carrying move moves moving transport transports transporting pump pumps pumping','particle particles molecule molecules','spread spreads spreading move moves moving moved movement travel travels flow flows flowing','carry carries carrying transport transports transporting bring brings bringing deliver delivers','control controls controlling regulate regulates regulating manage manages','protect protects protecting defend defends defense protection guard guards','kill kills killing destroy destroys','keep keeps keeping kept maintain maintains maintaining hold holds holding store stores storing stored','need needs require requires','let lets allow allows permit permits','join joins joining connect connects connecting attach attaches attached link links bind binds binding','change changes changing alter alters modify modifies','normal typical','use uses using spend spends spending','whole total entire full','choose chooses choosing pick picks select selects prefer prefers preferring','message messages signal signals','end ends ended ending abolish abolishes abolished abolishing','rivet rivets fasten fastens hold holds','free open empty available','sense senses sensory','relay relays pass passes passing','conclude concludes concluding assume assumes assuming think thinks thinking believe believes believing','grow grows live lives survive survives','change changes affect affects changing affecting','event events happening','fort ft','fair just','unfair unequal unjust','cover covers covering coating coat','idea belief view','company firm business companies firms businesses','money cash','money funds','teach teaches teaching taught','help helps aid aids assist assists','show shows showing shown reveal reveals','give gives giving given provide provides supply supplies','receive receives receiving','work works working','job jobs employment','unemployment joblessness','law laws','war conflict','tissue tissues','sugar glucose','fat fats lipid lipids','nation country nations countries','city cities town towns','ruler king monarch','speed rate','injury damage','illness disease sickness','doctor physician','amount quantity','price cost','area region','see sees seeing saw','say says saying said','eat eats eating consume consumes','understand understanding','remember remembering remembers recall recalling','learn learns learning learned','near beside next close','middle center central','surround surrounds surrounding','sac bag pouch','membrane membranes','clot clots clotting','brain cerebral','heart cardiac','kidney kidneys renal','liver hepatic','lung lungs pulmonary','skin cutaneous','happen happens occur occurs','people humans','swell swells swelling','burst bursts','water h2o','oxygen o2','significant big major important','blood bloodstream','hint hints clue clues','data information info','gather gathers gathered gathering collect collects collected collecting','senate senator senators','repetition repeat repeats repeating repeated','narrator teller storyteller','crossing trip voyage journey','calm calms calming settle settles settling','linking connecting links connects joining','watch watches watching observe observes observing','test tests testing check checks checking','belief beliefs','rome roman romans','europe european europeans','america american americas americans us','africa african africans','asia asian asians','britain british england english','france french','germany german germans','russia russian russians soviet','china chinese','japan japanese','spain spanish','egypt egyptian egyptians','india indian indians','greece greek greeks','kid kids child children','mom mother','dad father'];
const TWINS=['hyper hypo','inter intra','endo exo','ender exer','macro micro','philic phobic','phil phob','blast clast','ase ose','ate ite','ate ide','ite ide','ane ene','ane yne','ene yne','abd add','abs ads','neuron neutron','proton photon','ileum ilium','medial median','creatine creatinine','sub super','per pre','frac flec','duct vect','phyl phil','desc asc','mono poly','anti ante','emi immi'].map((x)=>x.split(' '));
const BEFORE=['un','in','im','non','dis','ir','il','an','a','anti','mis','de','para','sub','pre'];
const plain=(t)=>String(t).normalize('NFKD').replace(/\p{M}/gu,'').replace(/[\u2018\u2019\u02bc]/g,"'");
const one=(w)=>w.length<4||/(ss|us|is|as)$/.test(w)?w:/ies$/.test(w)&&w.length>4?w.slice(0,-3)+'y':/(x|ch|sh|s|z)es$/.test(w)&&!/(as|os|is|us)es$/.test(w)?w.slice(0,-2):/s$/.test(w)?w.slice(0,-1):w;
const stem=(w)=>{let x=one(w);if(x.length>5||/[^e]ed$/.test(x)&&x.length>4){const y=x.replace(/(ing|ed)$/,'');if(y!==x&&y.length>2&&/[aeiouy]/.test(y))x=y.replace(/([^aeiouls])\1$/,'$1')}x=x.replace(/^(.{4,})(ation|ate|ator|at)$/,'$1').replace(/^(.{5,})(ion|ity|ly)$/,'$1').replace(/^(.{4,})ment$/,'$1').replace(/^(.{5,})(ence|ent|ential|age)$/,'$1');x=x.replace(/e$/,'');return x.length>3?x.replace(/y$/,'i'):x};
const sides=new Map(),alike=new Map();
AXES.forEach((l,a)=>l.replace('*','').split('/').forEach((s,k)=>s.split(' ').forEach((w)=>{if(!sides.has(w))sides.set(w,[]);sides.get(w).push([a,k])})));
SAME.forEach((l,a)=>l.split(' ').forEach((w)=>{if(!alike.has(w))alike.set(w,[]);alike.get(w).push(a)}));
const must=AXES.map((l)=>l[0]==='*'),none=[];
// One entry per word: its letters, root, which opposites and synonyms it belongs to, and what it counts as.
const read=(text)=>{const out=[],raws=plain(text).replace(/\b(ww ?|world war )(?:(1|one|i)|(?:2|two|ii))\b/gi,(_,w,k)=>(w.length>3?w:'worldwar')+(k?'1st':'2nd')).split(/\s+/);let sent=0,fresh=true;raws.forEach((raw,at)=>{
let t=raw.toLowerCase().replace(/^(\W*)worldwar/,'$1world war ').replace(/^co2(?=\W*$)/,'carbon dioxide').replace(/^h2o(?=\W*$)/,'water').replace(/^1\/2/,'half').replace(/^([23])\/([34])/,'$1 $2th').replace(/^1\/3/,'one third').replace(/(\d),(?=\d{3})/g,'$1').replace(/%/g,' percent ').replace(/^([("']*)-(?=\.?\d)/,'$1minus').replace(/'s(?=$|[^a-z])/g,'').replace(/'/g,'');
// "a" and "i" are little words, but "vitamin A", "A, B or O" and "prophase I" name something.
const caps=!/["\u201c\u201d]/.test(raw)&&(/^\W*[aiAI]\W+$/.test(raw)||at>0&&at===raws.length-1||!fresh&&/^\W*[AI]\W*$/.test(raw));fresh=/[.;:!?][)"']*$/.test(raw);
for(let w of t.match(/[\p{L}\p{N}]+(?:\.\d+)?/gu)||[]){if(/^\d+s$/.test(w))w=w.slice(0,-1);w=ROMAN[w]||w;
if(/^non.{4,}/.test(w)){out.push({w:'non',root:'non',at,sent,neg:true,sides:none,alike:none});w=w.slice(3)}
const spelt=NUM[w],num=Boolean(spelt)||/\d/.test(w),letter=!num&&[...w].length===1;
out.push({w:spelt||w,at,sent,num,hard:num&&!spelt,letter:letter&&(w!=='a'&&w!=='i'||caps),neg:NEG.has(w),turn:TURN.has(w),stop:!num&&(letter?(w==='a'||w==='i')&&!caps:STOP.has(w)),root:stem(w),sides:sides.get(w)||none,alike:alike.get(w)||none})}
if(/[.;:!?][)"']*$/.test(raw))sent++});
for(let i=0;i+1<out.length;i++){const a=out[i],b=out[i+1],to=(w)=>{Object.assign(b,{w,root:w,stop:false,sides:sides.get(w)||none});a.stop=true;a.sides=none};
if(a.w==='out'&&b.w==='of')to('outof');else if(b.num&&/^(over|under)$/.test(a.w))Object.assign(a,{w:a.w==='over'?'more':'less',stop:false,sides:sides.get(a.w==='over'?'more':'less')},{root:a.w==='over'?'more':'less'});else if(a.w==='away'&&b.w==='from')to('awayfrom');else if(/^(go|goes|going|went)$/.test(a.w)&&b.w==='up')to('increase');else if(/^(go|goes|going|went)$/.test(a.w)&&b.w==='down')to('decrease');
if(/^acids?$/.test(b.w)&&/^(amino|fatty|nucleic)$/.test(a.w))b.sides=none;
if(a.w==='more'&&/ly$/.test(b.w)){a.stop=true;a.was=a.sides;a.sides=none}
if(a.neg&&/^(only|just|necessarily)$/.test(b.w)||b.neg&&a.w==='or'&&i&&out[i-1].w==='whether'){(a.neg?a:b).neg=false;(a.neg?a:b).stop=true}}
for(const x of out){if(x.neg)x.stop=true;x.key=!x.stop}
// What each "not" sits on, and every word it reaches.
out.forEach((x,i)=>{if(!x.neg)return;let head=null;for(let j=i+1;j<out.length&&out[j].sent===x.sent&&!out[j].turn;j++)if(out[j].key){head=head||out[j];out[j].under=true}
if(!head)for(let j=i-1;j>=0&&!head;j--)if(out[j].key)head=out[j];if(head)head.head=head.under=true});
return out};
const kept=new Map(),words=(t)=>{let r=kept.get(t);if(!r){if(kept.size>999)kept.clear();kept.set(t,r=read(t))}return r};
// Letters to change, add, drop or swap to turn a into b.
const slips=(a,b)=>{const m=[];for(let x=0;x<=a.length;x++){m[x]=[x];for(let y=1;y<=b.length;y++){m[x][y]=x?Math.min(m[x-1][y]+1,m[x][y-1]+1,m[x-1][y-1]+(a[x-1]===b[y-1]?0:1)):y;if(x>1&&y>1&&a[x-1]===b[y-2]&&a[x-2]===b[y-1])m[x][y]=Math.min(m[x][y],m[x-2][y-2]+1)}}return m[a.length][b.length]};
const bones=(w)=>w.replace(/ph/g,'f').replace(/[aeiouyh]/g,'').replace(/[cq]/g,'k').replace(/z/g,'s').replace(/(.)\1+/g,'$1');
const twin=(a,b)=>TWINS.some(([x,y])=>a.includes(x)&&a.replace(x,y)===b||b.includes(x)&&b.replace(x,y)===a);
const slip=(t,a,real)=>{const x=one(t.w),y=one(a.w),n=Math.min(x.length,y.length);if(t.num||a.num||n<5||x[0]!==y[0]||Math.abs(x.length-y.length)>2||real.has(t.w)||sides.has(t.w)||alike.has(t.w)||STOP.has(t.w))return false;
if(x.endsWith(y)||y.endsWith(x)||twin(x,y)||x.length===y.length&&x.slice(0,-1)===y.slice(0,-1))return false;const d=slips(x,y);return d===1||d===2&&n>7&&bones(x)===bones(y)};
const meet=(a,b)=>a.some(([x,s])=>b.some(([y,r])=>x===y&&s===r)),clash=(a,b)=>a.some(([x,s])=>b.some(([y,r])=>x===y&&s!==r));
// How well a typed word fits a card's word: 1 the same word, .9 a slip, .8 the same meaning, 0 no.
const fits=(t,a,real)=>t.w===a.w||!t.num&&!a.num&&t.root===a.root?1:t.num||a.num||t.letter||a.letter?0:meet(t.sides,a.sides)||t.alike.some((x)=>a.alike.includes(x))?.8:slip(t,a,real)?.9:0;
const best=(t,list,real)=>list.reduce((m,a)=>a.key?Math.max(m,fits(t,a,real)):m,0);
const signs=(t)=>(t.match(/[+<>=^*\/|~\u2192-]+/g)||[]).filter((x)=>x!=='-').join(' ');
const ops=(t)=>(t.toLowerCase().replace(/\bplus\b/g,'+').replace(/\bminus\b/g,' - ').replace(/\btimes\b|\bmultiplied by\b|\u00d7/g,'*').replace(/\bdivided by\b|\bover\b|\u00f7/g,'/').match(/[+*\/]|\s-\s/g)||[]).map((x)=>x.trim()).join('');
const flat=(t)=>plain(t).toLowerCase().replace(/(\d),(?=\d{3})/g,'$1').replace(/(^|\s)-(?=\.?\d)/g,'$1minus').replace(/[^\p{L}\p{N}.]+/gu,' ').replace(/\.(?!\d)/g,'').trim();
const same=(a,b)=>flat(a)!==''&&flat(a)===flat(b)&&signs(a)===signs(b);
const full0=(text,answer)=>{const A=flat(answer).split(' '),T=new Set(flat(text).split(' ').map(one));return A.filter((w)=>T.has(one(w))).length>=A.length/2};
const no=(got,near)=>({ok:false,near:Boolean(near),got});
// The part an answer has to cover. A closing example, reason or second sentence is dropped when enough is left.
const core=(answer,ask,count)=>{let t=answer.replace(/^\S+['\u2019]s?\s+(?=["\u201c])/,'');const cut=(re,least)=>{const c=t.split(re)[0].trim();if(c!==t&&count(c)>=least)t=c};
t=t.replace(/\s*\([^)]*\)/g,' ').trim()||t;t=t.replace(/^.{0,30}\bterm for\s+/,'');if(!/\b(when|date|year|day)\b/i.test(ask))t=t.replace(/,?\s+(?:on|in)\s+(?:(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+)(?:\d{1,2},?\s+)?\d{4}/,'');cut(/[.;]\s+(?=[A-Z])/,2);cut(/:\s/,1);if(ask.includes('?')&&!/,.*\b(?:and|or)\b/.test(t)&&!/^(?:yes|no|in|on|at|by|when|if|as)\b/i.test(t))cut(/,\s/,1);cut(/,\s+known\s/,1);cut(/,\s+(?:except|more than|rather than|not)\s/,1);cut(/\s+so\s(?:that\s)?/,3);if(!/,.*\b(?:and|or)\b/.test(t)&&!/^(?:in|on|at|by|when|if|as)\b/i.test(t))cut(/,["\u201d]?\s+(?:an?|the)\s/,1);cut(/,?\s+(?:such as|for example|including|as in)\s/,2);cut(/,\s+(?:like|as)\s/,2);cut(/,\s+(?:who|which|where|whose)\s/,1);cut(/,\s+(?:formed|made|found|caused|used|released|located|called)\s/,1);cut(/,\s+\w+(?:ing|ed)\s(?!and\b|or\b)/,2);if(!/,.*\b(?:and|or)\b/.test(t))cut(/,\s+(?!and\b|or\b|so\b|because\b|then\b)(?=[^,]*$)/,3);if(!/\bwhy\b/i.test(ask)){cut(/,\s+because\s/,1);cut(/,\s+so\s/,2)}return t};
// Where, how or from what, at the end: "builds proteins" is enough for "builds proteins from mRNA".
const head=(t,ask,count)=>{if(/\b(?:why|how|where|when|from|which|difference)\b/i.test(ask)||/[,;:]|\b(?:and|or|not|no|than|without)\b/.test(t))return t;const c=t.replace(/^(.*\S)\s+(?:from|using|with|in|inside|during|through|by|across)\s.*$/,'$1');return count(c)>1?c:t};
const LITTLE=[['up','down'],['in','out'],['on','off'],['over','under'],['one','both']];
const anti=(x,y)=>x.length>y.length&&y.length>4&&BEFORE.some((b)=>x===b+y);
const keys=(L)=>L.filter((x)=>x.key);
// Sets the typed words against one card: which word each settles on, and whether they say something else.
const settle=(typed,A,low,given,real,ask,list)=>{const T=typed.map((x,i)=>x.w==='outof'&&A.some((a,j)=>a.w==='from'&&(A.slice(j).find((y)=>y.key)||x).root===(typed.slice(i+1).find((y)=>y.key)||0).root)?{...x,w:'from',root:'from',key:false,stop:true,sides:none}:{...x}),K=keys(T),A1=keys(A),taken=new Map(),extra=[];let last=-1,back=false,against=false;
for(const t of K){let hit=-1,score=0;A.forEach((a,i)=>{if(!a.key)return;const f=fits(t,a,real);if(!f)return;const s=f+(taken.has(i)?0:4)+(i>last?2:0);if(s>score){score=s;hit=i}});
if(hit<0){if(!given(t))extra.push(t);
if(t.num&&!given(t)||t.letter||A.some((a)=>a.was&&clash(t.sides,a.was))||A1.some((a)=>clash(t.sides,a.sides)||anti(t.w,a.w)||anti(a.w,t.w)||twin(one(t.w),one(a.w))))against=true;continue}
if(hit<last)back=true;last=hit;t.to=hit;taken.set(hit,Math.max(taken.get(hit)||0,fits(t,A[hit],real)))}
if(T.some((t)=>t.was&&A.some((a)=>clash(t.was,a.sides)||a.was&&clash(t.was,a.was))))against=true;
if(/\bwith or without\b/.test(low)&&T.some((t)=>t.w==='without')!==T.some((t)=>t.w==='with'))against=true;
const ONE=/\b(one|single|sole)\b/,MANY=/\b(many|several|multiple|lots)\b/,said=T.map((x)=>x.w).join(' ');if(ONE.test(low)&&!MANY.test(low)&&MANY.test(said)||MANY.test(low)&&!ONE.test(low)&&/\b(single|sole|one)\b/.test(said))against=true;
const count=(L,w)=>L.filter((x)=>x.w===w).length,word=(L,w)=>L.some((x)=>x.w===w);
if(K.some((t)=>t.num&&t.to!==undefined&&!given(t)&&count(K,t.w)>count(A,t.w)))against=true;
for(const pair of LITTLE)for(const [x,y] of [pair,pair.slice().reverse()])if(word(T,x)&&!word(A,x)&&word(A,y)&&!word(T,y))against=true;
for(const t of K)if(t.to!==undefined&&(t.head&&!A[t.to].under||A[t.to].head&&!t.under))against=true;
// A card that sets one thing against another: the typed words keep its order, or at least its side of "than".
const versus=[];A1.forEach((a,i)=>A1.slice(i+1).forEach((b)=>{if(clash(a.sides,b.sides)&&!meet(a.sides,b.sides)||anti(a.w,b.w)||anti(b.w,a.w))versus.push([a,b])}));
if(!K.some((t)=>t.to!==undefined&&versus.some((v)=>v.includes(A[t.to]))))versus.length=0;
// Neighbours may trade places ("higher price" for "price rises"). Three words fully turned round are a swap of who did
// what to whom ("the lords worked the peasants' land").
const rank=new Map();A1.forEach((a,i)=>rank.set(A.indexOf(a),i));const run=K.filter((t)=>t.to!==undefined).map((t)=>rank.get(t.to)),sorted=(L)=>{const R=L.slice();for(let i=0;i+1<R.length;i++)if(R[i]===R[i+1]+1&&Boolean(A1[R[i]].sides.length)!==Boolean(A1[R[i+1]].sides.length)||R[i]===R[i+1]+1&&!clash(A1[R[i]].sides,A1[R[i+1]].sides)&&!versus.length){[R[i],R[i+1]]=[R[i+1],R[i]];i++}return R.every((x,i)=>!i||x>=R[i-1])};
if(versus.length||/[;=]|\bthen\b|\binstead\b/.test(low)||/\b(differs?|difference|compared?|versus|vs)\b/i.test(ask)){if(!sorted(run))against=true}
const after=(L,i)=>L.slice(i+1).find((x)=>x.key),fromT=T.findIndex((t)=>t.w==='from'),x1=fromT>=0&&after(T,fromT);if(x1&&x1.to!==undefined&&A.some((a)=>a.w==='from')&&x1.to<A.findIndex((a)=>a.w==='from'))against=true;
const goal=T.findIndex((t)=>/^(to|into)$/.test(t.w)),x2=goal>=0&&after(T,goal),src=A.findIndex((a)=>a.w==='from');if(x2&&x2.to!==undefined&&src>=0&&A[x2.to]===after(A,src)&&!A.some((a,i)=>/^(to|into)$/.test(a.w)&&after(A,i)===A[x2.to]))against=true;
const by=A.findIndex((a)=>/^(to|into)$/.test(a.w));if(by>0&&goal>0&&K.some((t,i)=>t.to>by&&t.sides===none&&T.indexOf(t)<goal&&!given(t))&&K.some((t)=>t.to!==undefined&&t.to<by&&T.indexOf(t)>goal&&!given(t)))against=true;
const from=A.findIndex((a)=>a.w==='from'),to=A.findIndex((a,i)=>i>from&&a.w==='to');if(from>=0&&to>0&&!sorted(K.filter((t)=>t.to>from).map((t)=>rank.get(t.to))))against=true;
if(!list&&run.some((x,i)=>run.some((y,j)=>j>i&&y<x&&run.some((z,k)=>k>j&&z<y))))against=true;
if(versus.length)for(const t of K)if(t.sides.length&&t.to!==undefined){const n=(L)=>L.filter((x)=>meet(x.sides,t.sides)).length;if(n(K)>n(A1))against=true}
const than=A.findIndex((a)=>a.w==='than'),mid=T.findIndex((t)=>t.w==='than');if(than>=0){if(mid<0?back:T.some((t,i)=>t.to!==undefined&&!given(t)&&(i<mid)!==(t.to<than)))against=true}
const so=A.findIndex((a)=>a.w==='therefore'),so1=T.findIndex((t)=>t.w==='therefore');if(so>=0&&so1>=0&&T.some((t,i)=>t.to!==undefined&&(i<so1)!==(t.to<so)))against=true;
for(let i=0;i+1<K.length;i++){const a=K[i],b=K[i+1];if(a.sides.length&&a.to<b.to&&A.slice(a.to+1,b.to).some((x)=>x.key&&clash(x.sides,a.sides)))against=true}
return{T,K,taken,extra,versus,against,neg:T.some((x)=>x.neg)!==A.some((x)=>x.neg)}};
const check=(text,answer,others,ask)=>{const slots=answer.trim().split(/\s+/),got=slots.map(()=>0),A=words(answer.trim()),Q=words(ask),T=words(text.trim()).map((x)=>({...x}));
if(!T.length)return no(got);
const all=()=>({ok:true,got:slots.map(()=>2)}),bare=answer.replace(/\s*\([^)]*\)/g,''),other=answer.match(/^(.*?)\S+\s*\(([\p{L}-]{4,})\)(.*)$/u);
// The same letters and numbers in the same order, with or without the part in brackets, or with it in place of the word
// before: "mitral (bicuspid) valve", "first in, first out (FIFO)".
if(same(text,answer)||same(text,bare)||other&&(same(text,other[2])||same(text,other[1]+other[2]+other[3])))return all();
const short=answer.match(/\(([A-Z][A-Za-z]*[A-Z])\)/);if(short&&same(text,short[1])&&!Q.some((x)=>x.w===T[0].w))return{ok:true,got};
const real=new Set(Q.map((x)=>x.w));for(const o of others)for(const x of words(o))real.add(x.w);for(const x of A)real.delete(x.w);
for(let i=0;i<T.length;i++){if(T[i].w==='1'&&A.some((x)=>x.w==='one'))Object.assign(T[i],{w:'one',root:'one',num:false,hard:false,stop:true,key:false});const t=T[i],a=(t.w==='a'||t.w==='i')&&!t.key&&A.find((x)=>x.letter&&x.w===t.w);if(a)Object.assign(t,{key:true,stop:false,letter:true});
// "semi lunar" for "semilunar".
const b=i+1<T.length&&!t.num&&A.find((x)=>x.key&&x.w===t.w+T[i+1].w);if(b){T[i+1]={...b,head:T[i+1].head};T.splice(i--,1)}}
for(const t of T)if(t.w==='into'&&A.some((x)=>x.w==='to')&&!A.some((x)=>meet(x.sides,t.sides)))Object.assign(t,{w:'to',root:'to',key:false,stop:true,sides:none});
if(!keys(T).length)return no(got);
const given=(x)=>Q.some((y)=>y.key&&(y.w===x.w||y.root===x.root||x.root.length>3&&y.root.startsWith(x.root)||y.root.length>4&&x.root.startsWith(y.root))),low=answer.toLowerCase();
const parts=answer.split(/,\s*(?:and\s+|or\s+)?|\s+and\s+|\s+or\s+/),list=/\b(what|which) (are|\w+ are|(two|three|four|five|six|seven|eight))\b|\b(name|list)\b|\bthe (two|three|four|five|six|seven|eight)\b/i.test(ask)&&parts.length>2||parts.length>2&&parts.every((x)=>x.split(' ').length<4)&&!/\b(order|steps?|stages?|sequence|phases?)\b/i.test(ask);
const S=settle(T,A,low,given,real,ask,list),{K,taken,extra,versus}=S;for(const [i,f] of taken)got[A[i].at]=Math.max(got[A[i].at],f>.8?2:1);
if(S.against||answer.includes('=')&&ops(answer)!==ops(text))return no(got);
// The question typed back.
const asked=keys(Q);if(asked.length>2&&asked.filter((q)=>K.some((t)=>t.root===q.root)).length>=asked.length*.8&&!K.some((t)=>t.to!==undefined&&!given(t)))return no(got);
// A question that offers a choice: its words count here, and naming the other choice is no answer.
const pick=new Set();if(ask.includes('?'))for(const m of ask.matchAll(/((?:[^\s,:?]+\s+){1,2})(?:or|versus|vs\.?)\s+([^\s,:?]+(?:\s+[^\s,:?]+)?)/gi))for(const x of keys(words(m[1]+' '+m[2])))if(Q.filter((y)=>y.root===x.root).length<2)pick.add(x.root);
if(K.some((t)=>t.to===undefined&&pick.has(t.root)))return no(got);
const told=(x)=>given(x)&&!pick.has(x.root)&&!versus.some((v)=>v.some((y)=>y.w===x.w)),dull=(x)=>WEAK.has(x.w)||x.num&&!x.hard?.5:1;
const count1=(s)=>keys(words(s)).filter((x)=>!told(x)&&dull(x)===1).length,whole=core(answer,ask,count1),main=extra.length?whole:head(whole,ask,count1),M=[],seen=new Set();for(const x of keys(words(main)))if(!seen.has(x.root)){seen.add(x.root);M.push(x)}
const lost=S.neg&&words(main).some((x)=>x.neg);if(S.neg&&S.T.some((x)=>x.neg))return no(got);
const has=(m)=>{let f=0;A.forEach((a,i)=>{if(a.key&&a.root===m.root)f=Math.max(f,taken.get(i)||0)});return f};
const shared=(m)=>others.filter((o)=>words(o).some((x)=>x.key&&x.root===m.root)).length,common=(m)=>shared(m)>Math.max(1,others.length*.06);
const tiny=main.length<=30;let need=M.filter((m)=>!told(m)&&(!tiny||dull(m)===1)),open=need.length>0;const chosen=need.length===1&&pick.has(need[0].root);
if(!open||!chosen&&need.length===1&&M.length>1&&(common(need[0])||slots.length>5&&!tiny)){need=M.slice();open=false}
if(!need.length)return no(got);
const c=need.length,hits=need.filter(has);if(lost&&(c<4||hits.length/c<.7))return no(got);const full=hits.length===c,more=extra.filter((x)=>!KIND.has(one(x.w)));
if(M.some((m)=>(m.hard||m.letter)&&!has(m)))return no(got);
const digits=words(main).filter((a)=>a.hard).map((a)=>a.w);if(digits.length>2&&digits.join()!==K.filter((t)=>t.hard).map((t)=>t.w).join())return no(got);
// "First in, first out" is made of little words, so all of them count.
if(c===1&&need[0].sides.length&&words(main).some((x)=>(x.key||/^(in|out|up|down|on|off|over|under)$/.test(x.w))&&!given(x)&&!S.T.some((t)=>t.w===x.w||t.root===x.root||meet(t.sides,x.sides))))return no(got);
// "Memory for how to do things" has one word that counts, so the little ones have to be there too.
if(c===1&&slots.length>4&&!full0(text,answer))return no(got);
const sumW=M.reduce((n,m)=>n+dull(m),0),half=M.reduce((n,m)=>n+(has(m)?dull(m):0),0)/sumW;
const loose=!list&&!lost&&!extra.length&&hits.length>1&&hits.some((m)=>!WEAK.has(m.w)&&!KIND.has(one(m.w)))&&half>=.5&&!A.some((a,i)=>a.num&&a.key&&!taken.has(i)&&!given(a))&&!versus.length;
let rate;
if(tiny){rate=hits.length/c;const real1=need.filter((m)=>!KIND.has(one(m.w))),named=c>2&&real1.length>0&&real1.every(has);
// One word of a two word name is enough when the other says what kind of thing it is, or only narrows it.
if(!full&&!named&&!(c>3&&rate>=.75)&&!(c===3&&hits.length===2&&!more.length&&!need.some((m)=>!has(m)&&(m.sides.length||m.num))&&slots.length>3&&!/,/.test(main)&&hits.some((m)=>!shared(m)))&&!(c===2&&hits.length===1&&!more.length&&!/,|\b(?:and|or|plus|versus|vs)\b/.test(main)&&hits[0].w.length>4&&!KIND.has(one(hits[0].w))&&has(hits[0])>.8&&!hits[0].alike.length&&taken.size<2&&!A.some((a,i)=>a.num&&!taken.has(i))&&!shared(hits[0])&&((x)=>KIND.has(one(x.w))||hits[0].w.length>5&&!/(?:i|is|us|um|ae|a)$/.test(hits[0].w)&&hits[0]===need[1]&&!x.sides.length)(need.find((m)=>!has(m)))))return no(got,loose);
if(c===1&&(extra.length>(has(need[0])>.8?1:0)||M.length>1&&has(need[0])<.9))return no(got,loose);
if(more.length>(full?1:0)||more.some((x)=>real.has(x.w)))return no(got,loose)}
else{const w=(m)=>dull(m)*(open&&told(m)?.5:1),sum=M.reduce((n,m)=>n+w(m),0);
rate=M.reduce((n,m)=>n+(has(m)?w(m):0),0)/(sum+more.length*.4);
if(more.length&&hits.length<c&&sum<4.6&&rate<.69)return no(got,loose);
// The tail end alone is not the answer.
const spots=A.map((a,i)=>a.key?i:-1).filter((i)=>i>=0);if(rate<.7&&!(hits.length>2&&!more.length&&/\bfrom\b.*\bto\b/.test(low))&&!spots.slice(0,Math.ceil(spots.length/2)).some((i)=>taken.has(i)))return no(got,loose);
// A new word right where one of the card's is missing: "a push of air" for "a push of water".
const swapped=K.some((t,i)=>{const l=K[i-1],n=K[i+1];return more.includes(t)&&!WEAK.has(t.w)&&l&&n&&l.to!==undefined&&n.to>l.to+1&&A.some((a,j)=>j>l.to&&j<n.to&&a.key&&!taken.has(j)&&!told(a))});
if(swapped&&rate<(sum<5?.82:.6))return no(got,loose);
if(rate<(list?.75:sum<1.6?1:main!==whole?.66:sum<5.6?.55:sum<8.6?.46:.42)-.01||more.length>K.length/2)return no(got,loose);
if(c>1&&(hits.length<Math.min(2,c-1)||hits.length===1&&common(hits[0])&&taken.size<2))return no(got,loose)}
const sharp=need.filter((m)=>m.sides.some(([a])=>must[a]));if(sharp.length&&!sharp.some((x)=>sharp.some((y)=>clash(x.sides,y.sides)))&&rate<.75&&!sharp.some(has))return no(got,loose);
const both=versus.filter(([a,b])=>words(main).includes(a)&&words(main).includes(b));if(rate<.75&&both.length&&!both.some(([a,b])=>has(a)&&has(b)))return no(got,loose);
// Another card it fits as well. The whole answer in the card's own words is safe from this.
if(!(full&&!extra.length&&need.every((m)=>has(m)===1))){const count=(L,t)=>given(t)&&!pick.has(t.root)?0:best(t,L,real),mine=K.reduce((n,t)=>n+count(A,t),0)+rate;
for(const o of others){const O=words(o),s=K.reduce((n,t)=>n+count(O,t),0);if(s+1<mine)continue;const P=settle(T,O,o.toLowerCase(),given,real,'',true);if(P.against||P.neg)continue;
const O1=keys(O).filter((x)=>!given(x)),cover=O1.length?O1.filter((x)=>[...P.taken.keys()].some((i)=>O[i].root===x.root)).length/O1.length:0;if(s+cover>=mine-.01)return no(got)}}
return{ok:true,got}};
const f=(text,answer,others,ask)=>check(String(text).slice(0,200),String(answer),others||[],ask||'');
f.can=(answer)=>flat(String(answer))!==''&&(!signs(String(answer))||keys(words(String(answer))).length>0);
return f})();`;

// Falling time in seconds: 12 letters a second to read and 2.2 a second to type, with a start on top. The card falls
// slower while someone is typing, and a card that comes back gets 1.4 times as long. The wait on an answer grows with
// the answer. A key or tap ends it, but only after a quiet moment, so someone still typing as the card lands or snaps
// does not skip the answer they needed to see.
export const FALL_JS = `GAMES.fall=(()=>{
${CLOSE_JS}
let end=null;
const stop=()=>{const f=end;end=null;if(f)f()};
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
const start=(root,g)=>{stop();
const queue=g.round().slice(),total=queue.length,missed=[],pile=[],PAD=8,QUIET=.6;
if(!total){g.end({first:0,total:0,missed:[]});return}
let n=-1,typing=false,state='',ok=false,p=0,dur=1,left=0,quiet=0,idle=0,checked=true,drop=false,drift=0,y=PAD,still=false,done=0,first=0,run=0,was=-1,owed=-1,raf=0,last=0,fresh=true,stageW=0,stageH=0,pileH=0,doneH=0,cardH=0,card,body,answer,words=[],picks=[];
const game=make('div','fa-game'),stage=make('div','fa-stage'),warm=make('div','fa-warm'),stack=make('div','fa-done'),heap=make('div','fa-pile'),bits=make('div'),time=make('div','fa-time'),form=make('form','fa-form'),input=make('input'),go=make('button','fa-quiet','show me'),mine=make('button','fa-quiet fa-mine','i was right'),opts=make('div','fa-opts');
for(const e of [warm,stack,heap,bits,time])e.setAttribute('aria-hidden','true');
input.type='text';input.autocomplete='off';input.spellcheck=false;input.maxLength=200;input.placeholder='type the answer';
for(const [k,v] of [['autocapitalize','off'],['autocorrect','off'],['enterkeyhint','go'],['aria-label','type the answer'],['aria-describedby','fa-q']])input.setAttribute(k,v);
go.type=mine.type='button';mine.hidden=true;opts.setAttribute('role','group');opts.setAttribute('aria-label','pick the answer');opts.tabIndex=-1;
stage.append(warm,stack,heap,bits,time);form.append(input,mine,go);game.append(stage,form,opts);root.textContent='';root.append(game);

// The edges of the missed cards at the bottom and of the finished ones at the top. The card stays between them, and
// they never take over a short stage.
const drawPile=()=>{const cap=Math.max(28,stageH*.14),step=Math.min(9,Math.max(6,cap/(pile.length||1))),k=Math.min(pile.length,Math.floor(cap/step));pileH=k*step;heap.textContent='';
for(let j=0;j<k;j++){const e=make('i');e.style.height=(j+1)*step+6+'px';e.style.zIndex=String(k-j);e.style.translate=(pile[j]*37%9-4)+'px';heap.append(e)}
const d=Math.min(stageH<260?1:4,done);doneH=d*4;stack.textContent='';for(let j=d;j-->0;){const e=make('i');e.style.translate=(j*5%7-3)+'px '+j*4+'px';stack.append(e)}};
const highest=()=>PAD+doneH,lowest=()=>Math.max(highest(),stageH-pileH-PAD-cardH);
const place=()=>{const top=highest(),low=lowest();if(still)y=top+(low-top)*.4;else if(state==='fall')y=top+(low-top)*p;else y=Math.max(top,Math.min(y,low));
// Some cards come straight down, some sway and some slide across, always inside the edges.
const far=still||low-top<48?0:1,sway=Math.sin(p*dur*.8)*far,x=drift===1?sway*11:drift>1?(p-.5)*(drift===2?20:-20)*far:0;
card.style.transform='translate('+x.toFixed(2)+'px,'+y.toFixed(2)+'px)'+(drift===1?' rotate('+(sway*.6).toFixed(3)+'deg)':'');time.style.transform='scaleX('+(1-p)+')'};
// The largest text that fits the height given, and the width when there is a wide formula.
const fit=(sizes,max)=>sizes.some((s)=>{card.style.fontSize=s+'rem';return card.offsetHeight<=max&&body.scrollWidth<=body.clientWidth+1});
const fitCard=()=>{const room=stageH-pileH-doneH-2*PAD,small=[.95,.875].concat(g.askH(n)||g.answerH(n)?[.75]:[]),sizes=[1.35,1.2,1.05].concat(small);
card.style.maxHeight='none';
if(typing||state==='fall')fit([1.35,1.2,1.05,.95],room*.66)||fit(sizes,room);
else{answer.hidden=false;if(!fit(sizes,room)){answer.hidden=true;fit(sizes,room)}}
card.style.maxHeight=Math.max(0,room)+'px';body.style.overflow=body.scrollHeight>body.clientHeight+6||body.scrollWidth>body.clientWidth+1?'auto':'hidden';cardH=card.offsetHeight;
time.hidden=state!=='fall'||!(still||lowest()-highest()<48)};
// Four long choices get smaller text, then scroll, so the stage keeps at least a third of the height.
const fitOpts=(high)=>{if(typing)return;const max=high-24-Math.max(136,high*.36);opts.style.maxHeight='none';
[1,.9375,.875,.8125].some((s)=>{opts.style.fontSize=s+'rem';return opts.offsetHeight<=max});opts.style.maxHeight=Math.max(96,max)+'px'};
const layout=()=>{const v=window.visualViewport,seen=v?v.height*v.scale:window.innerHeight,away=window.scrollY+game.getBoundingClientRect().top,high=seen-away,fits=high>=240;
game.classList.toggle('fa-kb',window.innerHeight-seen>120);document.documentElement.classList.toggle('fa-on',fits);
game.style.height=Math.max(240,high)+'px';
if(fits&&(window.scrollY||(v&&v.scale===1&&v.offsetTop)))window.scrollTo(0,0);
fitOpts(Math.min(game.offsetHeight,Math.max(240,high)));stageW=stage.clientWidth;stageH=stage.clientHeight;drawPile();fitCard();place()};

const focus=(e)=>{const a=document.activeElement;if(!a||a===document.body||a===e||a===root.parentElement||root.contains(a)||!a.getClientRects().length)e.focus({preventScroll:true})};
const label=(t)=>{if(go.textContent!==t)go.textContent=t;go.className=t==='show me'?'fa-quiet':''};
const calm=()=>{input.className='';input.removeAttribute('aria-invalid');form.classList.remove('fa-shake')};
const next=()=>{settle();if(state==='show'&&!ok&&!pile.includes(n))pile.push(n);
if(!queue.length){const r={first,total,missed:missed.slice()};stop();g.end(r);return}
n=queue.shift();const text=g.answer(n).trim();typing=!g.math(n)&&text.length<=90&&!text.endsWith('?')&&close.can(text);
still=Boolean(g.still);state='fall';ok=false;p=0;drop=false;checked=true;idle=9;drift=Math.floor(Math.random()*4);
if(card)card.remove();card=make('div','fa-card');body=make('div','fa-body');const ask=make('div','fa-q');ask.id='fa-q';answer=make('div','fa-a');words=[];
g.put(ask,g.ask(n),g.askH(n));
if(typing){answer.setAttribute('aria-hidden','true');text.split(/\\s+/).forEach((w,k)=>{const b=make('b','',w);if(k)answer.append(' ');answer.append(b);words.push(b)})}
else{answer.hidden=true;g.put(answer,g.answer(n),g.answerH(n))}
body.append(ask,answer);card.append(body);stage.append(card);
picks=[];opts.textContent='';let read=g.ask(n).length;
if(typing){input.value='';calm();label('show me')}
else g.choices(n).forEach((x,k)=>{const b=make('button'),t=make('span');b.type='button';b.append(make('i','',String(k+1)),t);b.firstChild.setAttribute('aria-hidden','true');g.put(t,g.answer(x),g.answerH(x));read+=g.answer(x).length;b.addEventListener('click',()=>pick(x));picks.push([x,b]);opts.append(b)});
form.hidden=!typing;opts.hidden=typing;opts.scrollTop=0;
dur=Math.min(120,typing?12+read/12+text.length/2.2:8+read/12)*(missed.includes(n)?1.4:1);
layout();focus(typing?input:opts);g.say(g.ask(n))};

// An answer that was typed and refused is not counted as a miss until the next card, so "i was right" can take it back.
const settle=()=>{if(owed<0)return;const x=owed;owed=-1;mine.hidden=true;g.miss(x)};
const claim=()=>{const x=owed;if(x<0)return;owed=-1;mine.hidden=true;queue.splice(queue.indexOf(x),1);const k=pile.indexOf(x);if(k>=0)pile.splice(k,1);
if(was>=0){missed.splice(missed.indexOf(x),1);first++;run=was+1;glow()}done++;ok=true;drawPile();g.right(x,'typed');g.say('counted.');next()};
const show=(good,secs)=>{state='show';ok=good;left=secs;quiet=0;card.classList.add(good?'fa-ok':'fa-no');answer.removeAttribute('aria-hidden');
if(typing){let k=0;for(const b of words)if(b.className!=='fa-got'){b.style.transitionDelay=(good&&!still?Math.min(k++*35,500):0)+'ms';b.className='fa-got'}label('next')}
const b=(picks.find(([x])=>x===n)||[])[1];if(b){b.className='fa-yes';const low=b.offsetTop+b.offsetHeight-opts.offsetTop;if(low>opts.scrollTop+opts.clientHeight||b.offsetTop-opts.offsetTop<opts.scrollTop)opts.scrollTop=Math.max(0,b.offsetTop-opts.offsetTop-3)}
fitCard();place()};
// A run of right first tries warms the stage to the page's peach. A miss lets it cool.
const glow=()=>{warm.style.opacity=Math.min(1,run/6)};
const burst=()=>{if(still||!stage.animate)return;for(let j=0;j<14;j++){const e=make('i','fa-bit'),a=(j-6.5)/6.5,x=a*stageW*.4,up=stageH*(.35+.3*Math.random());bits.append(e);
e.animate([{opacity:1,transform:'translate(0,0) rotate(0deg)'},{opacity:1,transform:'translate('+x*.7+'px,'+-up+'px) rotate('+a*200+'deg)',offset:.45,easing:'ease-in'},{opacity:0,transform:'translate('+x+'px,0) rotate('+a*420+'deg)'}],{duration:900+j%4*90,easing:'cubic-bezier(.2,.7,.4,1)'}).onfinish=()=>e.remove()}};
const right=(how,exact)=>{const k=pile.indexOf(n),text=g.answer(n).trim();let clear=false;if(k>=0){pile.splice(k,1);clear=!pile.length}
if(!missed.includes(n)){first++;run++}done++;calm();if(how==='typed'){input.value=text;input.className='fa-yes';input.setSelectionRange(0,0);input.scrollLeft=0}
drawPile();show(true,how==='typed'&&!exact?Math.min(3.2,1.1+text.length/30):.9);glow();if(clear)burst();
g.right(n,how);g.say('right. '+g.answer(n)+(clear?'. the missed pile is clear.':''))};
const miss=()=>{const tried=typing&&Boolean(input.value.trim());was=-1;if(!missed.includes(n)){missed.push(n);was=run}run=0;glow();queue.splice(Math.min(1+Math.floor(Math.random()*4),queue.length),0,n);calm();
if(tried)body.append(make('div','fa-you','you said: '+input.value.trim()));
show(false,Math.min(40,(tried?4:2.2)+g.answer(n).length/14+(g.answerH(n)?1.5:0)));owed=n;mine.hidden=!tried;if(!tried)settle();g.say('the answer: '+g.answer(n)+'. this one comes back.')};
const pick=(x)=>{if(state!=='fall')return;if(x===n)return right('tapped');picks.find(([k])=>k===x)[1].className='fa-bad';miss()};
// Reads the box against the card. Words already there show on the card. Close enough ends the card.
const check=(sent)=>{checked=true;const t=input.value.trim(),r=t?close(t,g.answer(n).trim(),g.others(n),g.ask(n)):{ok:false,got:[]};
if(r.ok||sent&&r.near){const flat=(s)=>s.toLowerCase().replace(/\\s+/g,' ').replace(/[.]$/,'');right('typed',flat(t)===flat(g.answer(n).trim()));return true}
words.forEach((b,k)=>{b.className=r.got[k]===2?'fa-got':r.got[k]?'fa-near':''});return false};
// The pause that counts as done typing. Longer when the next letter could change the answer: a short word or a number.
const pause=()=>{const t=input.value.trim();return t.length<5||/\\d$/.test(t)?.85:.45};
// A key or tap while an answer is showing.
const onward=()=>{if(state!=='show')return;if(quiet>=QUIET)next();else quiet=0};
const submit=()=>{if(state!=='fall'||!input.value.trim()||check(true))return;
form.classList.remove('fa-shake');void form.offsetWidth;form.classList.add('fa-shake');input.className='fa-bad';input.setAttribute('aria-invalid','true');
const some=words.some((b)=>b.className);if(!some)input.select();label('show me');g.say(some?'part of it. keep going.':input.value.trim()+' is not it. try again.')};

const over=()=>document.hidden||document.querySelector('dialog[open]');
const onKey=(e)=>{if(over()||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||['Tab','Escape','Shift','Unidentified','Process'].includes(e.key))return;
if(state==='show'){if(e.target!==document.body&&!root.contains(e.target))return;e.preventDefault();if(!e.repeat)onward();return}
if(!typing&&!e.repeat&&e.target.tagName!=='INPUT'){const o=picks[Number(e.key)-1];if(o){e.preventDefault();pick(o[0])}}};
form.addEventListener('submit',(e)=>{e.preventDefault();submit()});
// Show me, on an empty box or a refused answer: the card drops now instead of after a long wait.
go.addEventListener('click',()=>{if(state!=='fall')return;if(go.textContent==='go')submit();else drop=true});
mine.addEventListener('click',(e)=>{e.stopPropagation();claim()});
// Phone keyboards send no usable key names, so typing there is seen here.
input.addEventListener('input',()=>{if(state==='fall'){calm();idle=0;checked=false;label(input.value.trim()?'go':'show me')}else{if(ok&&typing)input.value=g.answer(n).trim();onward()}});
root.addEventListener('click',onward);
// Pressing anything but the input would close the phone keyboard between typed cards.
const hold=(e)=>{if(typing&&e.target!==input)e.preventDefault()};root.addEventListener('mousedown',hold);
const v=window.visualViewport;document.addEventListener('keydown',onKey);window.addEventListener('resize',layout);if(v){v.addEventListener('resize',layout);v.addEventListener('scroll',layout)}

const tick=(t)=>{raf=requestAnimationFrame(tick);const dt=Math.min(.1,Math.max(0,(t-(last||t))/1000));last=t;if(over())return;
if(fresh||stage.clientHeight!==stageH||stage.clientWidth!==stageW){fresh=false;layout()}
if(state==='fall'){idle+=dt;if(typing&&!checked&&idle>=pause()&&check())return;
p=drop?(still?1:Math.min(1,p+dt*3)):Math.min(1,p+dt/dur*(typing&&idle<1.2&&input.value?.4:1));place();if(p>=1){if(!(typing&&check(true)))miss()}return}
quiet+=dt;left-=dt;if(left<=.25){if(ok)card.style.setProperty('--fa-up',-(y+cardH*.6)+'px');card.classList.add(ok?'fa-gone':'fa-drop')}if(left<=0)next()};
end=()=>{settle();cancelAnimationFrame(raf);document.removeEventListener('keydown',onKey);window.removeEventListener('resize',layout);if(v){v.removeEventListener('resize',layout);v.removeEventListener('scroll',layout)}
root.removeEventListener('click',onward);root.removeEventListener('mousedown',hold);document.documentElement.classList.remove('fa-on');root.textContent=''};
raf=requestAnimationFrame(tick);next();
if(document.fonts)document.fonts.ready.then(()=>{fresh=true})};
return{close,name:'falling cards',line:'answer before it lands.',start,stop}})();`;
