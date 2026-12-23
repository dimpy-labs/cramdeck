// Clear the board, one of the games on a study page (src/games.js joins them). A square board starts partly filled. A
// right answer earns one piece to place, and a full row or column clears. A miss shows the answer, earns nothing, and
// the card comes back 2 to 5 cards later. The round is over when every card has been answered right.
// The look is ours: cream and ink tiles, a peach piece in hand, still pieces of 1 to 5 tiles, and on purpose no shape of
// four joined tiles (research/games-2026-12-22/05-how-to-build.md, legal limits). It uses the study page's own answer
// buttons, input and verdict styles. No backslashes in BOARD_JS: it is printed into the page as text.
export const BOARD_CSS = `.bo{position:relative}
.bo-top{display:flex;justify-content:space-between;margin:0 0 .6rem;font-size:.875rem;line-height:1.25rem;color:var(--muted);font-variant-numeric:tabular-nums}
.bo-in{position:relative;display:grid;gap:.75rem;grid-template:"b q" auto "a a" auto/7.5rem minmax(0,1fr);align-items:start}
.bo-in.bo-long{grid-template-columns:5.5rem minmax(0,1fr)}
.bo-b{grid-area:b;position:relative;width:100%;aspect-ratio:1;display:grid;grid-template:repeat(6,minmax(0,1fr))/repeat(6,minmax(0,1fr));gap:2px;padding:4px;border-radius:.7rem;background:var(--soft);user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.bo-b:focus-visible{outline:2px solid var(--ink);outline-offset:3px}.bo-q:focus{outline:none}
.bo-b button{appearance:none;min-width:0;min-height:0;margin:0;padding:0;border:0;border-radius:18%;background:var(--paper);cursor:inherit}
.bo-b button:focus{outline:none}
.bo-b .bo-1,.bo-b .bo-2{background:color-mix(in srgb,var(--ink) 82%,var(--paper))}
@media (prefers-color-scheme:dark){.bo-b .bo-1,.bo-b .bo-2{background:color-mix(in srgb,var(--ink) 48%,var(--paper))}}
.bo-b .bo-h{background:var(--top);box-shadow:inset 0 0 0 1.5px #161616,0 .3rem .5rem -.15rem var(--shadow);transform:translateY(-3px)}
.bo-b .bo-n{background:var(--bad-bg);box-shadow:inset 0 0 0 2px var(--bad);transform:none}
.bo-b .bo-n.bo-1,.bo-b .bo-n.bo-2{background:var(--bad)}
.bo-b .bo-c{background:var(--top);box-shadow:none}
.bo-q{grid-area:q;display:flex;min-height:7.5rem;max-width:100%;overflow:auto;padding:.7rem .8rem;border:2px solid var(--ink);border-radius:1.1rem;background:var(--card);text-align:center;font-size:1.2rem;line-height:1.3;overflow-wrap:anywhere}
.bo-q>span{margin:auto;min-width:0;max-width:100%}.bo-q.bo-m{font-size:1rem}.bo-q.bo-s{font-size:.875rem;line-height:1.4}
.bo-a{grid-area:a;display:grid;gap:.55rem;min-width:0}.bo-a .opts{grid-template-columns:minmax(0,1fr)}.bo-a .opts button{min-width:0;overflow-wrap:anywhere}.bo-a .opts button>span{min-width:0;overflow:auto hidden}
.bo-a .verdict{overflow-wrap:anywhere}.bo-a .verdict>b{display:block;overflow:auto hidden}
.bo-a .row button{min-height:2.75rem;scroll-margin:.75rem;padding-top:.7rem;padding-bottom:.7rem}
.bo-got{display:flex;gap:.6rem;align-items:center}.bo-got .verdict{flex:1;min-width:0;max-height:5rem;overflow:auto;padding:.7rem 1rem}.bo-got .row{flex:none}
.bo-place .bo-in{grid-template:"b" auto "a" auto/minmax(0,1fr);justify-items:center}.bo-place .bo-a{width:100%}
.bo-place .bo-b{width:min(100%,calc(100vh - 13.5rem));width:min(100%,calc(100dvh - 13.5rem));max-width:26rem;gap:3px;border-radius:1rem;touch-action:none;cursor:pointer}
.bo-place .bo-q{display:none}
.bo-wait .bo-q,.bo-wait .bo-a{display:grid;position:absolute;left:0;right:0;bottom:0;opacity:0;pointer-events:none}
@media (max-width:759px){.bo-ask .bo-typed .bo-q{max-height:9rem}}
@media (max-width:759px) and (max-height:480px){.bo-place .bo-top{display:none}.bo-place .bo-in{grid-template:"b a" auto/auto minmax(0,1fr);align-items:center;gap:.5rem}.bo-place .bo-b{width:calc(100vh - 6.3rem);width:calc(100dvh - 6.3rem);max-width:calc(100vw - 7rem)}.bo-got{flex-direction:column;align-items:stretch}.bo-got .verdict{flex:none;padding:.5rem;font-size:.8125rem;text-align:center}.bo-got .row button{padding-left:0;padding-right:0;font-size:.9375rem}}
@media (min-width:760px){.bo-in,.bo-in.bo-long,.bo-place .bo-in{grid-template:"b q" auto "b a" 1fr/23rem minmax(0,1fr);gap:1rem 1.5rem;justify-items:stretch}.bo-b,.bo-place .bo-b{width:100%;max-width:min(23rem,calc(100vh - 9rem));gap:3px;border-radius:1rem}.bo-q{min-height:9rem;font-size:1.35rem}.bo-q.bo-m{font-size:1.08rem}.bo-q.bo-s{font-size:.95rem}.bo-place .bo-a{grid-row:1/-1;align-self:center}.bo-got{flex-direction:column;align-items:stretch}.bo-got .verdict{flex:none;max-height:12rem}}`;

export const BOARD_JS = `GAMES.board=(()=>{
const Z=6,CELLS=Z*Z,FILL=[4,4,3,3,2],HELP=.6;
// Each piece: how often it is dealt, how it is read out, and its rows.
const PIECES=[[2,'one tile','x'],[3,'two side by side','xx'],[3,'two, one above the other','x/x'],[2,'two in a row with a gap between','x.x'],[2,'two in a column with a gap between','x/./x'],
[3,'three in a row','xxx'],[3,'three in a column','x/x/x'],[1,'corner, bottom right missing','xx/x.'],[1,'corner, bottom left missing','xx/.x'],[1,'corner, top right missing','x./xx'],[1,'corner, top left missing','.x/xx'],
[1,'v of three','x.x/.x.'],[1,'upside down v of three','.x./x.x'],[1,'ring of four, open in the middle','.x./x.x/.x.'],[1,'plus of five','.x./xxx/.x.'],[1,'cup of five, open at the top','x.x/xxx'],[1,'cup of five, open at the bottom','xxx/x.x']]
.map(([w,name,s])=>{const rows=s.split('/'),c=[];rows.forEach((r,y)=>[...r].forEach((k,x)=>{if(k==='x')c.push([y,x])}));return{w,name,c,h:rows.length,k:rows[0].length}});
const mix=(a)=>{for(let x=a.length-1;x>0;x--){const y=Math.floor(Math.random()*(x+1));[a[x],a[y]]=[a[y],a[x]]}return a};
const upTo=(n)=>Array.from({length:n},(_,i)=>i),LINES=upTo(Z).flatMap((i)=>[upTo(Z).map((j)=>i*Z+j),upTo(Z).map((j)=>j*Z+i)]);
const at=(p,r,c)=>p.c.map(([y,x])=>(r+y)*Z+c+x),free=(b,p,r,c)=>at(p,r,c).every((i)=>!b[i]);
const every=(p)=>upTo(Z-p.h+1).flatMap((r)=>upTo(Z-p.k+1).map((c)=>[r,c])),spots=(b,p)=>every(p).filter(([r,c])=>free(b,p,r,c));
const lines=(b)=>LINES.filter((l)=>l.every((i)=>b[i])),after=(b,p,r,c,t)=>{const n=b.slice();at(p,r,c).forEach((i)=>{n[i]=t||1});return n};
const clears=(b,p,r,c)=>lines(after(b,p,r,c)).length;
// A new board: five rows with a few tiles each and one empty row, so the first lines are close.
function fresh(){const b=Array(CELLS).fill(0),rows=mix(upTo(Z));FILL.forEach((n,k)=>mix(upTo(Z)).slice(0,n).forEach((c)=>{b[rows[k]*Z+c]=1+Math.floor(Math.random()*2)}));return b}
const pick=(a)=>{let t=Math.random()*a.reduce((s,p)=>s+p.w,0);return a.find((p)=>(t-=p.w)<0)||a[0]};
// More often than not the piece dealt can finish a line somewhere.
function deal(b){if(Math.random()<HELP){const f=PIECES.filter((p)=>spots(b,p).some(([r,c])=>clears(b,p,r,c)));if(f.length)return pick(f)}return pick(PIECES)}
// No space for the piece: take away the fewest tiles that make one.
function room(b,p){let best=null;for(const [r,c] of mix(every(p))){const hit=at(p,r,c).filter((i)=>b[i]);if(!best||hit.length<best.length)best=hit}const n=b.slice();best.forEach((i)=>{n[i]=0});return n}
// Where the piece goes for a tap or the mouse at a cell: the space nearest to it that covers it, else right there, not fitting.
const hold=(v,n)=>Math.max(0,Math.min(Z-n,v));
function snap(b,p,r,c){const cost=([y,x])=>(at(p,y,x).includes(r*Z+c)?0:9)+Math.abs(y+(p.h-1)/2-r)+Math.abs(x+(p.k-1)/2-c);
const near=spots(b,p).filter(([y,x])=>r>=y&&r<y+p.h&&c>=x&&c<x+p.k).sort((m,n)=>cost(m)-cost(n))[0];return near||[hold(Math.round(r-(p.h-1)/2),p.h),hold(Math.round(c-(p.k-1)/2),p.k)]}
// Where a dragged piece goes: under the finger, or one step off when only that fits.
function pull(b,p,r,c){r=hold(r,p.h);c=hold(c,p.k);if(free(b,p,r,c))return[r,c];return spots(b,p).find(([y,x])=>Math.abs(y-r)+Math.abs(x-c)===1)||[r,c]}
// Where a new piece waits: a space near the middle, not one that finishes a line, since finding that is the game.
function rest(b,p){const far=([y,x])=>Math.abs(y+p.h/2-Z/2)+Math.abs(x+p.k/2-Z/2)+(clears(b,p,y,x)?99:0);return spots(b,p).sort((m,n)=>far(m)-far(n))[0]}

let stop=()=>{};
function start(root,g){stop();
let b=fresh(),q=g.round(),st='ask',n=-1,p=null,pos=[0,0],won=0,first=0,turn=0,timer=0,lock=0,done=()=>{},down=null,touch=false,live=true;
const total=q.length,missed=[],el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
const btn=(text,cls,on)=>{const e=el('button',cls,text);e.type='button';e.onclick=on;return e},focus=(e)=>e.focus({preventScroll:true});
const top=el('div','bo-top'),count=el('span'),score=el('span'),box=el('div','bo-in'),B=el('div','bo-b'),Q=el('div','bo-q'),A=el('div','bo-a');
top.append(count,score);B.setAttribute('role','application');B.setAttribute('aria-label','board');B.tabIndex=0;Q.id='bo-q';Q.tabIndex=-1;
const cells=upTo(CELLS).map(()=>{const c=el('button');c.type='button';c.tabIndex=-1;B.append(c);return c});box.append(B,Q,A);root.replaceChildren(top,box);
const fits=()=>free(b,p,pos[0],pos[1]),nLines=(k)=>k+(k===1?' line':' lines');
function draw(gone){const h=st==='place'?at(p,pos[0],pos[1]):[],ok=h.length&&fits();
cells.forEach((c,i)=>{const mine=h.includes(i);c.className=[b[i]?'bo-'+b[i]:'',mine?'bo-h':'',mine&&!ok?'bo-n':'',gone&&gone.has(i)?'bo-c':''].join(' ').trim();
c.setAttribute('aria-label','row '+(Math.floor(i/Z)+1)+', column '+(i%Z+1)+', '+(mine?'your piece':b[i]?'filled':'empty'))});
count.textContent=turn+' of '+total;score.textContent=nLines(won)}
// The board grows to be played on and shrinks while a question is up. It slides between the two, or jumps when motion is off.
function stage(s,extra){const a=B.getBoundingClientRect();st=s;root.className='bo bo-'+(s==='wait'?'place bo-wait':s);box.className='bo-in'+(extra||'');B.inert=s!=='place';if(s!=='wait')scrollTo(0,0);
const z=B.getBoundingClientRect();if(!g.still&&B.animate&&a.width&&z.width&&Math.abs(a.width-z.width)>2)B.animate([{transformOrigin:'0 0',transform:'translate('+(a.left-z.left)+'px,'+(a.top-z.top)+'px) scale('+a.width/z.width+')'},{transformOrigin:'0 0',transform:'none'}],{duration:240,easing:'cubic-bezier(.2,0,0,1)'})}

function ask(wait){n=q.shift();const t=g.ask(n),h=g.askH(n),typed=g.typed(n),look=(typed?' bo-typed':'')+(t.length>150&&!h?' bo-long':'');
Q.className='bo-q'+(t.length>90?' bo-s':t.length>40?' bo-m':'');const s=el('span');g.put(s,t,h);Q.replaceChildren(s);A.replaceChildren();let to=Q;
if(typed){const f=el('form','typed'),i=el('input'),row=el('div','row'),go=el('button','go','check');i.autocomplete='off';i.setAttribute('autocapitalize','off');i.spellcheck=false;i.placeholder='type the answer';i.setAttribute('aria-describedby','bo-q');i.setAttribute('aria-label','type the answer');go.type='submit';
row.append(btn("i don't know",'',()=>miss(null)),go);f.append(i,row);A.append(f);f.onsubmit=(e)=>{e.preventDefault();const v=i.value.trim();if(!v||!ready())return;const r=g.grade(v,n);if(r)right('typed',r);else miss(i)};to=i}
else{const o=el('div','opts');g.choices(n).forEach((x,k)=>{const c=btn('','',()=>{if(!ready())return;if(x===n)right('tapped',2);else miss(c)});c.append(el('i','',String(k+1)));const w=el('span');g.put(w,g.answer(x),g.answerH(x));c.append(w);c.dataset.n=x;o.append(c)});A.append(o)}
if(!wait)stage('ask',look);else{done=()=>{clearTimeout(timer);done=()=>{};stage('ask',look);draw()};stage('wait',look)}
Q.scrollTop=0;focus(to)}
// An answer is taken only while its question is up. One given while a line is still clearing ends that wait.
function ready(){if(st==='wait')done();return live&&st==='ask'}

function right(how,r){g.right(n,how);if(!missed.includes(n))first++;p=deal(b);let made=false;if(!spots(b,p).length){b=room(b,p);made=true}pos=rest(b,p);turn++;lock=performance.now()+250;
const got=el('div','bo-got'),v=el('div','verdict good'),row=el('div','row');v.append(el('div','',(r===1?'close enough. it is:':won?'got it':'move it to fill a line')));if(r===1){const a=el('b');g.put(a,g.answer(n),g.answerH(n));v.append(a)}
if(r===1&&!won)v.append(el('div','','move it to fill a line'));if(made)v.append(el('div','','made some room'));row.append(btn('place it','go',place));got.append(v,row);A.replaceChildren(got);stage('place');draw();focus(B);
g.say((r===1?'close enough. it is '+g.answer(n):'right')+'. '+(made?'made some room. ':'')+'your piece: '+p.name+'. '+where())}
function miss(from){if(!ready())return;if(!missed.includes(n))missed.push(n);g.miss(n);q.splice(Math.min(1+Math.floor(Math.random()*4),q.length),0,n);st='miss';lock=performance.now()+300;
const row=el('div','row'),go=btn('continue','go',()=>{if(st==='miss'&&performance.now()>=lock){ask();draw()}});row.append(go);
const o=A.querySelector('.opts');if(o){[...o.children].forEach((c)=>{const yes=Number(c.dataset.n)===n;if(!yes&&c!==from)return c.remove();c.className=yes?'right':'wrong';c.disabled=true;c.style.opacity=1;c.firstChild.textContent=yes?'✓':'×';c.setAttribute('aria-label',(yes?'the answer: ':'not this: ')+g.answer(Number(c.dataset.n)))});A.append(row)}
else{const v=el('div','verdict bad'),a=el('b');g.put(a,g.answer(n),g.answerH(n));v.append(el('div','',from?'not quite. the answer:':'the answer:'),a);if(from){from.disabled=true;from.className='no';from.parentNode.className='typed';from.nextSibling.remove();A.append(v,row)}else A.replaceChildren(v,row)}
focus(go);if(go.scrollIntoView)go.scrollIntoView({block:'nearest'});g.say((from?'not quite. ':'')+'the answer: '+g.answer(n))}

const where=()=>{const k=fits()?clears(b,p,pos[0],pos[1]):0;return'row '+(pos[0]+1)+', column '+(pos[1]+1)+', '+(fits()?'fits'+(k?', clears '+nLines(k):''):'does not fit')};
function move(to){if(to[0]===pos[0]&&to[1]===pos[1])return false;pos=to;draw();return true}
function place(){if(st!=='place'||performance.now()<lock)return;
if(!fits()){g.say('does not fit. '+where());if(!g.still&&B.animate)B.animate([{transform:'none'},{transform:'translateX(-5px)'},{transform:'translateX(5px)'},{transform:'none'}],{duration:220});return}
b=after(b,p,pos[0],pos[1],1+turn%2);const l=lines(b),gone=new Set(l.flat()),over=!q.length;won+=l.length;st='wait';draw(gone);gone.forEach((i)=>{b[i]=0});
const bare=!b.some(Boolean);if(bare&&!over)b=fresh();g.say('placed. '+(l.length?nLines(l.length)+' cleared. ':'')+(bare?'the board is clear. ':''));
if(gone.size&&!g.still&&cells[0].animate)[...gone].forEach((i,k)=>cells[i].animate([{transform:'none',opacity:1},{transform:'scale(1.08)',opacity:1,offset:.35},{transform:'scale(.3)',opacity:0}],{duration:360,delay:(k%Z)*20,fill:'forwards'}));
const settle=()=>{cells.forEach((c)=>c.getAnimations&&c.getAnimations().forEach((x)=>x.cancel()))};
if(over){B.inert=true;timer=setTimeout(()=>{if(live)g.end({first,total,missed:missed.slice(),lines:won,note:'you cleared '+nLines(won)+'.'})},l.length?700:450);return}
if(!l.length){ask();draw();return}
ask(true);const next=done;done=()=>{settle();next()};timer=setTimeout(()=>done(),500)}

const cellAt=(e)=>{const r=B.getBoundingClientRect(),f=(v,s)=>Math.max(0,Math.min(Z-1,Math.floor(v/s*Z)));return[f(e.clientY-r.top,r.height),f(e.clientX-r.left,r.width)]};
B.onpointerdown=(e)=>{touch=e.pointerType!=='mouse';if(st!=='place'||!touch||!e.isPrimary)return;const [r,c]=cellAt(e),mine=at(p,pos[0],pos[1]).includes(r*Z+c);if(!mine)down={x:e.clientX,y:e.clientY,r:Math.floor((p.h-1)/2),c:Math.floor((p.k-1)/2),drag:false};else down={x:e.clientX,y:e.clientY,r:r-pos[0],c:c-pos[1],drag:false}};
B.onpointermove=(e)=>{if(st!=='place')return;const [r,c]=cellAt(e);if(e.pointerType==='mouse'){move(snap(b,p,r,c));return}
if(!down||!e.isPrimary)return;if(!down.drag&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>16)down.drag=true;if(down.drag)move(pull(b,p,r-down.r,c-down.c))};
B.onpointerup=(e)=>{const d=down;down=null;if(!d||!d.drag||st!=='place')return;const r=B.getBoundingClientRect();if(e.clientX>r.left-20&&e.clientX<r.right+20&&e.clientY>r.top-20&&e.clientY<r.bottom+20&&fits())place()};
B.onpointercancel=()=>{down=null};
// A click places at once with a mouse, which already showed where. A tap or a screen reader's press moves the piece first; the same place again puts it down.
B.onclick=(e)=>{if(st!=='place')return;let k=cells.indexOf(e.target);const key=!e.detail;if(!key||k<0){const [r,c]=cellAt(e);k=r*Z+c}
if((touch||key)&&fits()&&at(p,pos[0],pos[1]).includes(k))return place();const moved=move(snap(b,p,Math.floor(k/Z),k%Z));if(!touch&&!key)return place();if(moved)g.say(where());else place()};
const STEP={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
function keys(e){if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||document.querySelector('dialog[open]')||!root.isConnected)return;const d=STEP[e.key],on=e.target.closest?e.target.closest('button,a,input'):null,mine=!on||B.contains(on);
if(st==='place'){if(d){e.preventDefault();move([hold(pos[0]+d[0],p.h),hold(pos[1]+d[1],p.k)]);g.say(where())}else if((e.key==='Enter'||e.key===' ')&&mine){e.preventDefault();if(!e.repeat)place()}return}
if((st==='ask'||st==='wait')&&!e.repeat&&e.key>='1'&&e.key<='4'&&e.key.length===1){const o=A.querySelector('.opts'),c=o&&o.children[Number(e.key)-1];if(c){e.preventDefault();c.click()}}}
document.addEventListener('keydown',keys);
stop=()=>{live=false;clearTimeout(timer);document.removeEventListener('keydown',keys);stop=()=>{}};
if(!total)return g.end({first:0,total:0,missed:[],lines:0});ask();draw()}
return{name:'clear the board',line:'a right answer earns a piece. fill a line to clear it.',start,stop(){stop()},rules:{Z,PIECES,LINES,at,free,spots,lines,after,fresh,deal,room,snap,pull,rest}}})();`;
