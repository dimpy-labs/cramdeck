// FSRS-6 (open-spaced-repetition; the formulas of fsrs 6.3.4 and ts-fsrs), default weights, 90% retention, no fuzz.
// g: 1 again, 2 hard, 3 good, 4 easy. A new card takes two learning steps (1 and 10 minutes); a forgotten one takes one
// (10 minutes). The set page gets these printed into it (FSRS_JS), and the server uses them to replay a card's review
// log when two devices graded it (src/studysync.js), so both schedule the same way. The page gets makeFsrs's own text,
// so everything it uses stays inside it: the build renames names that two files share.
export function makeFsrs() {
  const DAY = 864e5, W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
  const F = 0.9 ** (-1 / W[20]) - 1, MIN = 6e4, LEARN = [1, 10], RELEARN = [10], LOGN = 12;
  const clamp=(x,a,b)=>Math.min(Math.max(x,a),b),d0=(g)=>W[4]-Math.exp(W[5]*(g-1))+1,days=(s)=>clamp(Math.round(s),1,36500);
  function mem(c,g,now){let s,d;if(!c||!c.s){s=Math.max(W[g-1],0.1);d=clamp(d0(g),1,10)}else{const t=Math.max(0,Math.floor((now-c.last)/DAY)),r=(1+F*t/c.s)**-W[20];
  d=clamp(W[7]*d0(4)+(1-W[7])*(c.d-W[6]*(g-3)*(10-c.d)/9),1,10);
  if(t<1)s=c.s*Math.max(c.s**-W[19]*Math.exp(W[17]*(g-3+W[18])),g>=3?1:0);
  else if(g===1)s=Math.min(c.s/Math.exp(W[17]*W[18]),W[11]*c.d**-W[12]*((c.s+1)**W[13]-1)*Math.exp((1-r)*W[14]));
  else s=c.s*(1+Math.exp(W[8])*(11-c.d)*c.s**-W[9]*(Math.exp((1-r)*W[10])-1)*(g===2?W[15]:1)*(g===4?W[16]:1));s=clamp(s,0.001,36500)}return{s,d}}
  // The two-grade paths (know it, a miss, learn, test): no steps, as before.
  function review(c,g,now){const m=mem(c,g,now),ivl=g===1?0:days(m.s);return{s:m.s,d:m.d,last:now,ivl,due:now+ivl*DAY}}
  // Review's four grades, with the steps. Returns the next state and writes nothing, so it is also the preview.
  function sched(c,g,now){const was=c||{},m=mem(was.s?was:null,g,now),st=was.s?(was.st||2):1,steps=st===3?RELEARN:LEARN,k=Math.min(was.step||0,steps.length-1),n={s:m.s,d:m.d,last:now};let wait=0;
  if(st===2){if(g===1){n.st=3;n.step=0;n.lapses=(was.lapses||0)+1;wait=RELEARN[0]}}
  else if(g===1){n.st=st;n.step=0;wait=steps[0]}
  else if(g===2){n.st=st;n.step=k;wait=k?steps[k]:steps.length===1?steps[0]*1.5:(steps[0]+steps[1])/2}
  else if(g===3&&k+1<steps.length){n.st=st;n.step=k+1;wait=steps[k+1]}
  if(was.lapses&&!n.lapses)n.lapses=was.lapses;n.ivl=wait?0:days(m.s);n.due=now+(wait?wait*MIN:n.ivl*DAY);return n}
  return { DAY, W, F, MIN, LEARN, RELEARN, LOGN, clamp, d0, days, mem, review, sched };
}
export const { DAY, W, F, MIN, LEARN, RELEARN, LOGN, clamp, d0, days, mem, review, sched } = makeFsrs();
// One logged review [time, rating, k, cap] applied to a card, as the page did it: k 1 is Review's four grades, k 0 the
// two-grade paths; cap is the exam date's limit in days when one applied.
export function replay(c, [t, g, k, cap]) {
  const r = k ? sched(c, g, t) : review(c && c.s ? c : null, g, t);
  if (cap && r.ivl > 0) { r.ivl = Math.min(r.ivl, cap); r.due = r.last + r.ivl * DAY; }
  if (!r.lapses && c && c.lapses) r.lapses = c.lapses;
  return { ...r, g };
}
// DAY is left out because the set page has its own. __name is the build's helper for keeping function names.
export const FSRS_JS = `const __name=(f)=>f;
var {W,F,MIN,LEARN,RELEARN,LOGN,clamp,d0,days,mem,review,sched}=(${makeFsrs})();`;
