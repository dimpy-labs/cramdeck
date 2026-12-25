// Usernames (Ethan, 2026-12-24: "can we do a claim your username on cramdeck", "no duplicates, no inappropriate", then
// "usernames are not optional ... we will auto-generate a username if they don't make one for themselves"): one @name for
// each account, claimed on /welcome (src/welcome.js) or given (giveUsername), shown in place of the display name on published decks and in crews, with a public page at /@name
// (src/person.js). It is kept only in the shared index's `usernames` table and joined in wherever a name is read
// (NAMED, shown), so a change is one write and no copy can go stale. A name that was changed or left by a deleted
// account stays locked for 90 days; until then only the account that had it can take it back.
import { badName } from './profanity.js';

const DAY = 86400000;
// BARRED: the lock on a username we took back, which nobody can claim again, whoever had it.
export const CHANGE_DAYS = 30, LOCK_DAYS = 90, BARRED = 9999999999999;
const SHAPE = /^(?=.*[a-z])[a-z0-9_]{3,20}$/;

// For a query that shows a name: NAMED(their id) joins the username, shown(the display name) is what others see. Only a
// username starts with @, so a display name that does (some were stored before usernames) loses it here.
export const NAMED = (uid, as = 'un') => `LEFT JOIN usernames ${as} ON ${as}.uid = ${uid} AND ${as}.until IS NULL`;
export const shown = (name, as = 'un') => `coalesce('@' || ${as}.name, nullif(ltrim(${name}, '@\uFE6B\uFF20 '), ''), CASE WHEN ${name} IS NOT NULL THEN 'a cramdeck student' END)`;

// What can't be a username. It has no spaces to find a word by, so words no real name holds count anywhere in it (INSIDE),
// and words that real names do hold (Siriporn, Nazif, Hancock, Pedone) only when all of a part is made of them and of
// words they go with (RUDE, WITH): porn, pornhub, freeporn. A bad one that still gets through is taken back in the
// database (index.sql says how).
const OURS = /[ckq]ramde[ckq]|cramclerk|dimpy/, SAFE = /therapist|penistone|bitchener|slut(?=[sz]k)/g;
const INSIDE = new RegExp(['nigg(?:er|a|uh)', 'niglet', 'nignog', 'fagg?ot', 'retard', 'libtard', 'nibb(?:a|er)', 'niqq', 'faqqot', 'shemale', 'alqaeda', 'suicide', 'trann(?:y|ies)', 'wetback', 'beaner', 'raghead', 'towelhead', 'jigaboo', 'porchmonkey', 'fuck', 'fcuk', 'fxck', 'fck', 'fuk(?:er|ing?|you|u$)', 'fucc?$', 'mofo$', 'phuck(?:$|you|off|er|ing)',
  'bitch', 'biatch', 'biotch', 'btch', 'a(?:ss?|zz)hole', 'ass(?:hat|munch|lick)', 'dick(?:wad|less|butt|rider)', 'arsehole', 'ass?wipe', '(?:dumb|jack|kick|smart|kissmy)ass$', 'puss(?:y|ies)', 'whore', 'slut', 'dildo', 'cocksuck', 'suck(?:my|dick|cock)', 'dick(?:pic|suck)', 'penis', 'vagina',
  'boobs', 'boobies', 'titties', 'hentai', 'blowjob', 'handjob', 'rimjob', 'cumshot', 'cumdump', 'deepthroat', 'jizz', 'orgasm', 'masturbat', 'onlyfans', 'sexy', 'sexting', 'butt(?:sex|hole|plug)', 'incest', 'jer?koff', 'jackoff',
  'gangbang', 'threesome', 'creampie', 'bukk?ake', 'ballsack', 'nutsack', 'scrotum', 'testicle', 'prostitut', 'cumguz', 'camgirl', 'lolicon', 'fetish', 'bdsm', 'molest', 'rapist', 'pedophil', 'paedophil', 'hitler', 'gestapo', 'swastika', 'taliban', 'binladen', 'kkk', 'whitepower', 'whitepride', 'siegheil',
  'kill(?:you(?!n)|myself|all(?!e)|him|jew)', 'gasthe(?!o)', 'deathto', 'hangyour', 'schoolshoot', 'mikehunt', 'mikeo(?:x|cks?)long', 'bendover', 'hughj(?:ass|anus)', 'pendejo', 'putain', 'salope', 'hurensohn', 'caralho', 'blyat', 'madarchod', 'bh?enchod', 'chutiya', 'mierda', 'cabron', 'chinga', 'connard', 'arschloch', 'schlampe', 'stronzo', 'vaffanculo', 'buceta', 'pizda', 'moe?lester',
  // Ishita, Harshit, Shittu and Shitrit are names.
  '(?:^|bull|dog|horse|ape|dip|holy|eat|the|this|my|big|chicken)shit(?!t?[aiu]|rit|hi)', 'shit(?:head|face|bag|hole|ty|post|show|er|lord)'].join('|'));
const RUDE = ['porn', 'pron', 'nazis?', 'pedos?', 'milfs?', 'horny', 'c[uo]?nts?', 'kunts?', 'shits?', 'shyt', 'ass', 'asses', 'arse', 'fags?', 'faggy', 'faget', 'rtard', 'kikes?', 'spics?', 'gooks?', 'chinks?', 'coons?', 'pakis?', 'niga', 'niga[sz]', 'wigger', 'kaffir', 'sex', 'xxx',
  'cum', 'tits?', 'titty', 'boob', 'clit', 'anal', 'anus', 'raped?', 'rapes', 'raper', 'raping', 'nudes?', 'thots?', 'hoes?', 'dicks?', 'cocks?', 'wank', 'kys', 'kms', 'fuk', 'fuq', 'phuk', 'wtf', 'stfu', 'cunty', 'clitoris', 'bytch', 'betch', 'bich', 'pusy', 'chinky', 'japs', 'gyppo', 'prick', 'scheisse', 'tosser', 'bellend', 'bollocks', 'douche', 'jailbait', 'skank', 'hooker', 'vag', 'nipples?', 'semen', 'sperm', 'orgy', 'dilf', 'gilf', 'fisting', 'wanking', 'wanker', 'fap', 'homos?', 'negro', 'tard', 'put[ao]s?', 'culo', 'merde', 'porra', 'gandu', 'verga', 'fotze', 'cazzo'].join('|');
const WITH = ['the', 'my', 'your', 'big', 'long', 'small', 'tiny', 'huge', 'fat', 'hot', 'bad', 'good', 'best', 'real', 'love', 'loves', 'like', 'likes', 'eata?', 'eats', 'licks?', 'sucks?', 'hates?', 'kill', 'want', 'need', 'send', 'iama?', 'you', 'me', 'her', 'him', 'god', 'lord', 'king', 'queen',
  'boys?', 'girls?', 'bro', 'face', 'head', 'hub', 'stars?', 'fans?', 'army', 'master', 'rules', 'life', 'site', 'video', 'movie', 'pics?', 'gang', 'club', 'daddy', 'mommy', 'gay', 'black', 'white', 'sand', 'wet', 'hard', 'hole', 'bear', 'lover', 'sucker', 'eater', 'hater', 'neo', 'free', 'show',
  'time', 'tard', 'sack', 'bag', 'addict', 'xx', 'teen', 'child', 'kid', 'dirty', 'stupid', 'dumb', 'ugly', 'little', 'old'].join('|');
const ALL_RUDE = new RegExp(`^i?(?:${WITH})*(?:${RUDE})(?:${WITH}|${RUDE})*$`);
// Names that sound like us or like staff: admin at either end (not badminton), the rest when nothing else is in the name.
const CHARGE = /^admin|admin$|moderator|^official|official$|^supp?ort(?!er|ive)|supp?ort$/;
const STAFF = /^(?:the|our|real|site|web|app|team|admins?|mods?|help|desk|staff|owner|founder|ceo|security|billing|legal|abuse|contact|system|root|everyone|null|undefined|verified|webmaster|customer|service|trust|safety|and)+$/;
// Digits and "rn" read as the letters they pass for: sh1t, a55, n166er, crarndeck. 1 is an i or an l, and v a u (fvck).
const LEET = { 0: 'o', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g' };
const readings = (n) => {
  const read = ['i', 'l'].map((one) => n.replace(/\d/g, (c) => LEET[c] || one)), plain = [...read, n].map((x) => x.replace(/[^a-z]/g, ''));
  // Letters held down (fuuuck, fuck with two u's): each run of the same letter as two, and as one.
  return [...new Set(plain.flatMap((x) => [x, x.replace(/v/g, 'u')]).flatMap((x) => [x, x.replace(/(.)\1{2,}/g, '$1$1'), x.replace(/(.)\1{2,}/g, '$1'), x.replace(/(.)\1+/g, '$1'), x.replace(/rn|nn/g, 'm')]))];
};
const allowed = (n) => {
  // A part that is only digits is a number (bio_455), so it is not read as a word by itself.
  const parts = n.split('_').filter((x) => /[a-z]/.test(x)), whole = readings(n), each = parts.flatMap(readings), inside = (x) => INSIDE.test(x.replace(SAFE, '.'));
  return !badName(parts.join('_')) && !/(?<!\d)69(?!\d)|1488|hh88|(?:^|_)go_die/.test(n)
    && !whole.some((x) => OURS.test(x) || STAFF.test(x) || inside(x) || inside(x.replace(/l/g, 'i')))
    && ![...whole, ...each].some((x) => CHARGE.test(x) || (ALL_RUDE.test(x) && x !== 'ishit'));
};

// What they typed as a username, or '' when it can't be one: "@Chris " is chris.
export const asUsername = (t) => { const n = String(t ?? '').trim().replace(/^@/, '').toLowerCase(); return SHAPE.test(n) ? n : ''; };

// An account's username, or null; given: we made it up (claimed at 0), so it can be changed any time; next: when it may
// claim another, or 0 if it can now. The last claim counts for the wait, whatever became of that name.
export async function usernameOf(db, uid, now = Date.now()) {
  const r = await db.prepare('SELECT max(at) AS at, max(CASE WHEN until IS NULL THEN name END) AS name, max(CASE WHEN until IS NULL THEN at END) AS since FROM usernames WHERE uid = ?').bind(uid).first();
  const next = r?.at ? r.at + CHANGE_DAYS * DAY : 0;
  return { name: r?.name || null, given: r?.since === 0, next: next > now ? next : 0 };
}

// A made-up username for an account with none: two words and a number, never anything of theirs. Two at once for one
// account, or a name somebody has, is refused by the table and tried again.
const HOW = 'sharp quick brave calm clever bright lucky mellow cosmic golden swift witty sunny bold keen noble'.split(' ');
const WHAT = 'otter falcon comet panda tiger maple lynx koala raven badger beacon pixel orbit cedar fox heron'.split(' ');
const one = (list) => list[Math.floor(Math.random() * list.length)];
export const madeUp = () => `${one(HOW)}_${one(WHAT)}_${100 + Math.floor(Math.random() * 900)}`;
export async function giveUsername(db, uid) {
  for (let k = 0; k < 4; k++) if ((await db.prepare('INSERT OR IGNORE INTO usernames (name, uid, at) VALUES (?, ?, 0)').bind(madeUp(), uid).run()).meta?.changes) break;
  return usernameOf(db, uid);
}
// Up to three free usernames close to one that is taken.
export async function ideasFor(db, name) {
  const near = [`its_${name}`, `${name}_studies`, `hey_${name}`, `${name}_notes`, `${name}_${10 + Math.floor(Math.random() * 58)}`].filter((x) => SHAPE.test(x) && allowed(x));
  if (!near.length) return [];
  const held = (await db.prepare(`SELECT name FROM usernames WHERE name IN (${near.map(() => '?').join(', ')})`).bind(...near).all()).results.map((r) => r.name);
  return near.filter((x) => !held.includes(x)).slice(0, 3);
}
// Whose page /@name is, or null.
export const whoseName = async (db, name) => (await db.prepare('SELECT uid FROM usernames WHERE name = ? AND until IS NULL').bind(name).first())?.uid || null;

// Can this account take it? Returns { name } or { why }: shape, name (not allowed), taken, or soon with next.
export async function checkUsername(db, uid, typed, now = Date.now()) {
  const name = asUsername(typed);
  if (!name) return { why: 'shape' };
  if (!allowed(name)) return { why: 'name' };
  const held = await db.prepare('SELECT uid, until FROM usernames WHERE name = ?').bind(name).first();
  if (held?.until === BARRED) return { why: 'name' };
  if (held?.uid === uid && held.until === null) return { name, has: true };
  if (held && held.uid !== uid && (held.until === null || held.until > now)) return { why: 'taken' };
  const { next } = await usernameOf(db, uid, now);
  return next ? { why: 'soon', next } : { name };
}
// The batch is one transaction and name is the table's key, so of two accounts at once one gets it. The other's old
// name is let go only if the new one is free, so losing the race costs them nothing.
export async function claimUsername(db, uid, typed, now = Date.now()) {
  const r = await checkUsername(db, uid, typed, now);
  if (r.why || r.has) return r;
  await db.batch([
    db.prepare('DELETE FROM usernames WHERE until <= ?').bind(now),
    db.prepare('UPDATE usernames SET until = ? WHERE uid = ? AND until IS NULL AND NOT EXISTS (SELECT 1 FROM usernames x WHERE x.name = ? AND x.uid != ?)').bind(now + LOCK_DAYS * DAY, uid, r.name, uid),
    db.prepare('INSERT INTO usernames (name, uid, at) VALUES (?, ?, ?) ON CONFLICT (name) DO UPDATE SET at = excluded.at, until = NULL WHERE usernames.uid = excluded.uid').bind(r.name, uid, now),
  ]);
  return (await whoseName(db, r.name)) === uid ? r : { why: 'taken' };
}
// A deleted account: its names stay locked, and nothing says whose they were.
export const dropUsernames = (db, uid, now = Date.now()) => db.prepare("UPDATE usernames SET until = coalesce(until, ?), uid = '' WHERE uid = ?").bind(now + LOCK_DAYS * DAY, uid).run();
// The usernames with a deck up, for the sitemap.
export const listedNames = async (db, official = '') => (await db.prepare('SELECT DISTINCT u.name, u.uid FROM usernames u JOIN library l ON l.owner = u.uid WHERE u.until IS NULL AND l.hidden = 0 LIMIT 5000').all())
  .results.filter((r) => !String(official).split(',').some((x) => x.trim() === r.uid)).map((r) => r.name);
