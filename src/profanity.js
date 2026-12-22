// No swearing from Dimpy, and no profane name at sign-up (Ethan, 2026-11-18: "Make sure dimpy doesnt use any
// profantinies and doesnt accept any during the name onboarding proess"). Whole words only, so real names pass:
// Dick, Cummings, Hancock, Shital, Assefa, Coon, Van Dyke, Niggemann.

const SLURS = ['nigger', 'niggers', 'nigga', 'niggas', 'faggot', 'faggots', 'fag', 'fags', 'retard', 'retarded', 'tranny',
  'kike', 'spic', 'chink', 'wetback', 'beaner', 'gook', 'raghead', 'towelhead'];
const STRONG = ['fuck', 'fucks', 'fucked', 'fucking', 'fuckin', 'fucker', 'fuckers', 'motherfucker', 'motherfucking', 'fuk',
  'fck', 'shit', 'shits', 'shitty', 'shitting', 'shithead', 'bullshit', 'bitch', 'bitches', 'bitchy', 'cunt', 'cunts',
  'asshole', 'assholes', 'bastard', 'dickhead', 'cocksucker', 'pussy', 'slut', 'whore', 'twat', 'wanker', 'dildo',
  'goddamn', 'goddamnit', 'wtf', 'stfu'];
// Mild ones Dimpy doesn't say either, but that are not a reason to turn a name down by themselves.
const MILD = ['ass', 'damn', 'damned', 'dammit', 'hell', 'crap', 'crappy', 'piss', 'pissed', 'pissing', 'cock'];
// Names that are no one's name: one of these words on its own, or a joke name read out loud.
const NAME_ONLY = ['ass', 'penis', 'vagina', 'boobs', 'tits', 'cum', 'sex', 'hitler', 'nazi', 'kkk', 'rapist', 'rape',
  'pedo', 'pedophile', 'poop', 'butt', 'butthole'];
const JOKES = ['ben dover', 'mike hunt', 'hugh jass', 'mike oxlong', 'hugh g rection', 'phil mccracken', 'amanda hugginkiss', 'ivana tinkle'];

const BAD_NAME = new Set([...SLURS, ...STRONG, ...NAME_ONLY]);
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
const norm = (w) => w.toLowerCase().replace(/[013457@$!]/g, (c) => LEET[c]).replace(/[^a-z]/g, '');

// A name they gave (sign-up, the web form, the GroupMe page, "call me ..."). Spaced or dotted letters count as one
// word ("f.u.c.k", "s h i t"), and 1337 spelling is read as letters.
export function badName(name) {
  const words = String(name || '').split(/[\s,_-]+/).map(norm).filter(Boolean);
  const joined = words.join(' ');
  return words.some((w) => BAD_NAME.has(w)) || BAD_NAME.has(words.join('')) || JOKES.includes(joined)
    || JOKES.some((j) => joined.startsWith(`${j} `));
}

// Dimpy's own outgoing text. Whole words only: "class", "pass", "hello" and "shell" never match.
const WORDS = [...SLURS, ...STRONG, ...MILD].sort((a, b) => b.length - a.length).join('|');
export const SWEAR = new RegExp(`\\b(${WORDS})\\b`, 'i');
const SWEARS = new RegExp(`[ \\t]*\\b(${WORDS})\\b`, 'gi');
// The last line of defence (src/transport.js voice): the AI is sent back first (src/agent.js), so this rarely runs.
export const unswear = (text) => (SWEAR.test(text) ? String(text).replace(SWEARS, '').replace(/^[ \t]+/gm, '').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([,.!?])/g, '$1') : text);
