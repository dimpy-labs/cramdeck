// The games on a study page (Ethan, 2026-12-22: "Lets do it"). Each game is its own file. This one joins them and gives
// each a round of cards, a start screen, an end screen and one helper, g. Everything here is printed into the page's
// script (src/cards.js) and uses its functions: pool, grade, spaced, put, say, missedList and the rest.
// A game is GAMES.<mode>={name,line,start(root,g){},stop(){}}: start gets an empty element after the play press, and
// stop may be called twice. match is the older game and keeps its own code in src/cards.js.
import { FALL_CSS, FALL_JS } from './game-fall.js';
import { BOARD_CSS, BOARD_JS } from './game-board.js';

export const GAMES_CSS = `#games{gap:.4rem;margin:-.7rem 0 1.2rem}#games .chip{flex:1 1 auto;justify-content:center;min-height:2.75rem;padding:0 .7rem;white-space:nowrap}
#game{outline:none}.stm.playing .meta{display:none}
.gs{display:flex;flex-direction:column;justify-content:center;align-items:center;gap:.5rem;height:17rem;margin:0 0 1rem;padding:1.4rem;border-radius:1.4rem;border:2px solid var(--ink);background:var(--card);box-shadow:0 .5rem 1.2rem -.6rem var(--shadow);text-align:center}
.gs h2{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:1.9rem;line-height:1.1;letter-spacing:-.02em;margin:0}.gs p{text-wrap:balance;margin:0;color:var(--ink2);font-size:1.05rem;line-height:1.4}
#dh:focus{outline:none}
@media (min-width:760px){.gs{height:21rem}}@media (max-height:480px){.gs{height:9.5rem}}
@media (prefers-reduced-motion:no-preference){#st .gs{animation:rise-in .45s cubic-bezier(.16,1,.3,1) .04s backwards}}
${FALL_CSS}
${BOARD_CSS}`;

export const GAMES_JS = `const GAMES={};
${FALL_JS}
${BOARD_JS}
// The modes behind play, and the fewest cards a set needs for each. markMode() shows a mode as picked in the mode bar and,
// for a game, in the row of games under it.
const GMIN={match:3,fall:3,board:3},isGame=(m)=>m in GMIN,playable=(m)=>!isGame(m)||N>=GMIN[m];
function markMode(m){const g=isGame(m),on=(b,y,c)=>{b.className=(c+(y?' on':'')).trim();b.setAttribute('aria-pressed',String(y))};
[...$('modes').children].forEach((b)=>on(b,b.dataset.m===(g?'play':m),''));$('playBtn').setAttribute('aria-expanded',String(g));
$('games').hidden=!g;[...$('games').children].forEach((b)=>on(b,b.dataset.m===m,'chip'))}
[...$('games').children].forEach((b)=>{b.hidden=!playable(b.dataset.m)});if(![...$('games').children].some((b)=>!b.hidden))$('playBtn').hidden=true;
// The game picked on the set page, which the main button then studies. In the options sheet a pick switches at once.
let sel=null;const lastGame=()=>[mode,lastMode(),...Object.keys(GMIN)].find((m)=>isGame(m)&&playable(m));
function pickGame(m){if(!isGame(m)||!playable(m))return;if($('st').hidden){sel=m;return overview()}$('gearDlg').close();if(m!==mode)setMode(m)}
$('games').onclick=(e)=>{const b=e.target.closest('button');if(b)pickGame(b.dataset.m)};
// playing: the round on screen. gdone: cards answered right this visit, which wait behind the others in the next round,
// because a tapped answer leaves a card's schedule as it was and the same twelve would come up every time.
let playing=null;const gdone=new Set();
const askKey=(n)=>askH(n)||norm(ask(n))||ask(n).trim(),answerKey=(n)=>answerH(n)||norm(answer(n))||answer(n).trim();
// A formula, drawn or (while a browser-kept set waits for its math) still as typed.
const gameMath=(n)=>Boolean(answerH(n))||/[$][^$]+[$]|[\\\\][(]/.test(answer(n));
function gameTyped(n){const a=answer(n).trim();return a.length<=30&&Boolean(norm(a))&&!gameMath(n)&&!a.endsWith('?')}
// The other cards' answers, for a game with its own matcher. One that is the same as this card's is left out: it is not a rival.
const gameOthers=(n)=>order.filter((x)=>x!==n&&answerKey(x)!==answerKey(n)).map(answer);
// Wrong answers as learn picks them, but never one that belongs to a card with the same question. When a set has none
// that far apart, any other answer does.
function gameChoices(n){const other=(x)=>askKey(x)!==askKey(n);let w=wrongs(n,other);
if(!w.length){const used=new Set([answerKey(n)]);w=shuffle(order.slice()).filter((x)=>{const k=answerKey(x);return other(x)&&!used.has(k)&&Boolean(used.add(k))}).slice(0,3)}
return shuffle(w.concat(n))}
// Up to 12 cards from the chapters and stars picked: due ones first (a miss is due at once), then new, then the rest.
function gameRound(){const rank=(n)=>gdone.has(n)?3:isNew(n)?1:dueNow(n)?0:2,at=(n)=>crunch()||isNew(n)?0:S[n].due,out=[];
for(const n of pool().sort((a,b)=>rank(a)-rank(b)||at(a)-at(b))){if(out.length===12)break;if(gameTyped(n)||gameChoices(n).length>1)out.push(n)}return out}
// What a game gets. A miss rates the card again, once a round. A typed right answer on a card not missed this round
// rates it good. A tapped one rates nothing. After the round is over an answer changes nothing.
function gameHelp(m,cards){const missed=new Set(),good=new Set(),right=new Set(),rateIt=(n,ok)=>{try{spaced(n,ok)}catch(e){toast("couldn't save that grade.",4000)}};
const g={live:true,round:()=>cards.slice(),ask,answer,askH:(n)=>askH(n)||'',answerH:(n)=>answerH(n)||'',put,math:gameMath,others:gameOthers,typed:gameTyped,choices:gameChoices,grade:(text,n)=>{const r=grade(text,n)||GAMES.fall.close(text,answer(n).trim(),gameOthers(n),ask(n));return typeof r==='number'?r:r.ok||r.near?1:0},say,
get still(){return calm.matches},
right(n,how){if(!g.live)return;right.add(n);if(!missed.has(n)){gdone.add(n);crewCount(n)}$('bar').style.width=Math.round(100*right.size/cards.length)+'%';if(how==='typed'&&!missed.has(n)&&!good.has(n)){good.add(n);rateIt(n,true)}},
miss(n){if(!g.live||missed.has(n))return;missed.add(n);gdone.delete(n);rateIt(n,false)},
end(r){if(g.live)gameOver(m,r)}};return g}
const gameBest=(m)=>{const b=(localStorage.getItem(K+'-best-'+m)||'').split('/').map(Number);return b.length===2&&b[0]>0&&b[1]>=b[0]?b:null};
// Stops the game and clears its screen. Runs before every mode, on close and when the page goes away.
function gameStop(){const p=playing;playing=null;$('game').hidden=true;$('st').querySelector('.stm').classList.remove('playing');
if(p){try{GAMES[p.m].stop()}catch(e){console.error(e)}p.g.live=false;sub()}$('game').innerHTML=''}
function gameScreen(){['study','done'].forEach((x)=>{$(x).style.display='none'});const box=$('game'),m=mode,s=document.createElement('div'),h=document.createElement('h2'),l=document.createElement('p'),row=document.createElement('div'),b=document.createElement('button'),best=gameBest(m);
s.className='gs';h.textContent=GAMES[m].name;l.textContent=GAMES[m].line;s.append(h,l);row.className='row';b.type='button';b.className='go';b.id='gamePlay';b.textContent='play';b.onclick=()=>gamePlay(m);row.append(b);box.append(s,row);box.hidden=false;
$('cl').className='pill off';$('cl').textContent=best?'best '+best.join(' of '):'';$('ck').textContent=$('pos').textContent='';$('bar').style.width='0%';gameFocus()}
const gameFocus=()=>{const b=$('gamePlay');if(b&&!$('st').hidden)b.focus({preventScroll:true})};
// Runs inside the press on play, so a game that takes typing can open a phone's keyboard.
function gamePlay(m){build();const cards=gameRound(),box=$('game');if(!cards.length)return gameEnd(onlyStar?'no starred cards to play':'nothing to play here','',[]);
box.innerHTML='';$('st').querySelector('.stm').classList.add('playing');const root=document.createElement('div');box.append(root);const g=gameHelp(m,cards);playing={m,g};box.focus({preventScroll:true});GAMES[m].start(root,g)}
function gameEnd(title,text,missed){gameStop();$('more').style.display='none';$('done').style.display='block';$('cl').textContent=$('ck').textContent=$('pos').textContent='';$('dh').textContent=title;$('dp').textContent=text;$('all').style.display='none';missedList(missed);ladder(Boolean(text));
$('dh').tabIndex=-1;$('dh').focus({preventScroll:true});scrollTo(0,0);say(title+'. '+$('dp').textContent)}
// The end of a round: cards right on the first try, kept as the best on this set when it beats the last one.
// note: a line of the game's own, said first.
function gameOver(m,{first,total,missed,note}){if(!total){gameStop();return gameScreen()}
const was=gameBest(m),top=first>0&&(!was||first>was[0]||(first===was[0]&&total<was[1]));if(top)try{localStorage.setItem(K+'-best-'+m,first+'/'+total)}catch(e){}
gameEnd(first+' of '+total+' on the first try',(note?note+' ':'')+(top?'new best on this set.':was?'your best is '+was.join(' of ')+'.':'the ones you missed come back sooner.'),missed||[]);
$('bar').style.width='100%';$('more').textContent='play again';$('more').style.display='';$('more').onclick=()=>gamePlay(m);cheer(first/total>=0.8)}
// Leaving the page stops the game. A page brought back whole by the back button shows the start screen again.
addEventListener('pagehide',gameStop);addEventListener('pageshow',(e)=>{if(e.persisted&&mode in GAMES)build()});`;
