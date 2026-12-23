// The MCP server (src/mcp.js, src/apps.js): an AI app connects with OAuth and PKCE, the student allows it, it makes
// sets, and the student can cut it off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { world, CLERK_KEYS, mockClerkSignIn } from './fakes.mjs';

const ORIGIN = 'https://cramdeck.example';
const BACK = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'v'.repeat(64);
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');
const post = (w, path, body, headers = {}) => w.req(path, { method: 'POST', headers: { 'content-type': typeof body === 'string' ? 'application/x-www-form-urlencoded' : 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const form = (o) => new URLSearchParams(o).toString();

async function setup() {
  const w = await world({ ...CLERK_KEYS });
  const u = (await mockClerkSignIn(w, 'user_rae', 'Rae')).u;
  const cookie = `__Host-o=${u}`;
  const reg = await (await post(w, '/oauth/register', { redirect_uris: [BACK], client_name: 'Claude' })).json();
  const q = { response_type: 'code', client_id: reg.client_id, redirect_uri: BACK, state: 'xyz', code_challenge: CHALLENGE, code_challenge_method: 'S256', resource: `${ORIGIN}/mcp` };
  const allow = async () => {
    const r = await post(w, '/oauth/authorize', form(q), { cookie, 'sec-fetch-site': 'same-origin' });
    assert.equal(r.status, 303);
    return new URL(r.headers.get('location'));
  };
  const trade = (o) => post(w, '/oauth/token', form({ client_id: reg.client_id, ...o }));
  const connect = async () => {
    const code = (await allow()).searchParams.get('code');
    return (await trade({ grant_type: 'authorization_code', code, code_verifier: VERIFIER, redirect_uri: BACK })).json();
  };
  return { w, u, cookie, reg, q, allow, trade, connect };
}
const rpc = async (w, token, method, params = {}, headers = {}) => post(w, '/mcp', { jsonrpc: '2.0', id: 1, method, params }, { authorization: `Bearer ${token}`, ...headers });
const call = async (w, token, name, args) => {
  const r = (await (await rpc(w, token, 'tools/call', { name, arguments: args })).json()).result;
  return { error: r.isError, data: r.isError ? r.content[0].text : JSON.parse(r.content[0].text) };
};

test('an app finds its way: 401 with the address of the metadata', async () => {
  const { w } = await setup();
  const r = await post(w, '/mcp', { jsonrpc: '2.0', id: 1, method: 'initialize' });
  assert.equal(r.status, 401);
  assert.match(r.headers.get('www-authenticate'), /resource_metadata="https:\/\/cramdeck\.example\/\.well-known\/oauth-protected-resource"/);
  const pr = await (await w.req('/.well-known/oauth-protected-resource/mcp')).json();
  assert.equal(pr.resource, `${ORIGIN}/mcp`);
  const as = await (await w.req('/.well-known/oauth-authorization-server')).json();
  assert.equal(as.issuer, ORIGIN);
  assert.deepEqual(as.code_challenge_methods_supported, ['S256']);
});

test('signed out: sign in first, then the sets page brings them back to allow it', async () => {
  const { w, cookie, q } = await setup();
  const r = await w.req(`/oauth/authorize?${form(q)}`);
  assert.equal(r.headers.get('location'), '/signin/clerk');
  const kept = r.headers.get('set-cookie').split(';')[0];
  const back = await w.req('/study', { headers: { cookie: `${cookie}; ${kept}` } });
  assert.ok(back.headers.get('location').startsWith('/oauth/authorize?response_type=code'));
  assert.match(back.headers.get('set-cookie'), /__Host-mcp=; .*Max-Age=0/);
  const page = await w.req(back.headers.get('location'), { headers: { cookie } });
  const html = await page.text();
  assert.match(html, /Connect Claude\?/);
  assert.match(html, /sends you back to claude\.ai/);
  assert.match(page.headers.get('content-security-policy'), /form-action 'self' https:\/\/claude\.ai;/);
});

test('the allow page lets ChatGPT forward the answer to OpenAI\'s platform', async () => {
  const { w, cookie } = await setup();
  const redirect = 'https://chatgpt.com/connector_platform_oauth_redirect';
  const reg = await (await post(w, '/oauth/register', { redirect_uris: [redirect], client_name: 'ChatGPT' })).json();
  const q = { response_type: 'code', client_id: reg.client_id, redirect_uri: redirect, code_challenge: CHALLENGE, code_challenge_method: 'S256' };
  const page = await w.req(`/oauth/authorize?${form(q)}`, { headers: { cookie } });
  assert.match(page.headers.get('content-security-policy'), /form-action 'self' https:\/\/chatgpt\.com https:\/\/platform\.openai\.com;/);
});

test('connect, make a set, read it, add to it, then disconnect', async () => {
  const { w, cookie, u, connect } = await setup();
  const t = await connect();
  assert.equal(t.token_type, 'Bearer');
  const init = (await (await rpc(w, t.access_token, 'initialize', { protocolVersion: '2025-06-18' })).json()).result;
  assert.equal(init.protocolVersion, '2025-06-18');
  assert.equal((await post(w, '/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' }, { authorization: `Bearer ${t.access_token}` })).status, 202);
  const list = (await (await rpc(w, t.access_token, 'tools/list')).json()).result;
  assert.deepEqual(list.tools.map((x) => x.name), ['list_sets', 'get_set', 'create_set', 'add_cards', 'edit_cards', 'delete_cards', 'set_exam_date', 'share_set', 'stop_sharing', 'publish_set', 'unpublish_set',
    'search_community', 'get_community_deck', 'save_community_deck', 'list_crews', 'get_crew', 'get_crew_deck', 'create_crew', 'add_set_to_crew', 'set_crew_exam_date']);
  for (const t of list.tools) for (const hint of ['readOnlyHint', 'destructiveHint', 'openWorldHint']) assert.equal(typeof t.annotations[hint], 'boolean', `${t.name} ${hint}`);
  assert.deepEqual(list.tools.filter((t) => t.annotations.destructiveHint).map((t) => t.name), ['edit_cards', 'delete_cards', 'set_exam_date', 'stop_sharing', 'publish_set', 'unpublish_set', 'add_set_to_crew', 'set_crew_exam_date']);
  // The two card tools: set_id plus a list, every field described, and a card is named by its number in get_set.
  const [edit, drop] = ['edit_cards', 'delete_cards'].map((n) => list.tools.find((x) => x.name === n));
  assert.deepEqual(edit.inputSchema.required, ['set_id', 'changes']);
  assert.deepEqual(edit.inputSchema.properties.changes.items.required, ['position']);
  assert.deepEqual(Object.keys(edit.inputSchema.properties.changes.items.properties), ['position', 'front', 'back', 'chapter']);
  assert.deepEqual(drop.inputSchema.required, ['set_id', 'positions']);
  assert.equal(drop.inputSchema.properties.positions.items.type, 'integer');
  for (const x of [edit, drop]) assert.equal(x.annotations.readOnlyHint, false);
  assert.doesNotMatch(JSON.stringify(list.tools), /[\u2013\u2014]/);
  const made = await call(w, t.access_token, 'create_set', { title: 'Cells', cards: [{ front: 'ribosome', back: 'builds proteins' }] });
  assert.equal(made.data.added, 1);
  assert.ok(made.data.url.startsWith(`${ORIGIN}/set/`));
  await call(w, t.access_token, 'add_cards', { set_id: made.data.set_id, cards: [{ front: 'nucleus', back: 'holds DNA' }, { front: '', back: 'no front' }] });
  const got = await call(w, t.access_token, 'get_set', { set_id: made.data.set_id });
  assert.deepEqual(got.data.cards.map((c) => c.front), ['ribosome', 'nucleus']);
  assert.equal((await call(w, t.access_token, 'list_sets', {})).data.sets[0].cards, 2);
  assert.equal((await call(w, t.access_token, 'create_set', { title: 'empty', cards: [] })).error, true);
  const me = await (await w.req('/me', { headers: { cookie } })).text();
  assert.match(me, /https:\/\/cramdeck\.example\/mcp/);
  const id = me.match(/name="act" value="disconnect">\s*<input type="hidden" name="v" value="([0-9a-f]{16})"/)?.[1] || me.match(/value="([0-9a-f]{16})"/)[1];
  await post(w, '/study', form({ u, act: 'disconnect', v: id, back: '/me' }), { cookie, 'sec-fetch-site': 'same-origin' });
  assert.equal((await rpc(w, t.access_token, 'tools/list')).status, 401);
});

test('the 2026-07-28 revision: no handshake, and headers that match', async () => {
  const { w, connect } = await setup();
  const t = await connect();
  const meta = { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} } };
  const h = (method) => ({ 'mcp-protocol-version': '2026-07-28', 'mcp-method': method });
  const d = (await (await rpc(w, t.access_token, 'server/discover', meta, h('server/discover'))).json()).result;
  assert.equal(d.resultType, 'complete');
  assert.ok(d.supportedVersions.includes('2026-07-28'));
  const bad = await rpc(w, t.access_token, 'tools/list', meta, h('tools/call'));
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error.code, -32020);
  const old = await rpc(w, t.access_token, 'tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': '1900-01-01' } });
  assert.equal((await old.json()).error.code, -32022);
  assert.equal((await rpc(w, t.access_token, 'nope/nope', meta, h('nope/nope'))).status, 404);
});

test('what it refuses', async () => {
  const { w, cookie, reg, q, allow, trade, connect } = await setup();
  // An address the app never registered gets no redirect at all.
  const evil = await w.req(`/oauth/authorize?${form({ ...q, redirect_uri: 'https://evil.example/cb' })}`, { headers: { cookie } });
  assert.equal(evil.status, 400);
  assert.equal(evil.headers.get('location'), null);
  assert.equal((await post(w, '/oauth/register', { redirect_uris: ['http://evil.example/cb'] })).status, 400);
  assert.equal((await post(w, '/oauth/register', { redirect_uris: ['javascript:alert(1)'] })).status, 400);
  // Another site cannot press allow.
  assert.equal((await post(w, '/oauth/authorize', form(q), { cookie, 'sec-fetch-site': 'cross-site' })).status, 403);
  // The wrong verifier, and a code used twice (which also ends what the first use made).
  const code = (await allow()).searchParams.get('code');
  assert.equal((await trade({ grant_type: 'authorization_code', code, code_verifier: 'w'.repeat(64), redirect_uri: BACK })).status, 400);
  const first = await (await trade({ grant_type: 'authorization_code', code, code_verifier: VERIFIER, redirect_uri: BACK })).json();
  assert.equal((await trade({ grant_type: 'authorization_code', code, code_verifier: VERIFIER, redirect_uri: BACK })).status, 400);
  assert.equal((await rpc(w, first.access_token, 'ping')).status, 401);
  // A refresh token works once. Used again, the app is cut off.
  const t = await connect();
  const next = await (await trade({ grant_type: 'refresh_token', refresh_token: t.refresh_token })).json();
  assert.equal((await rpc(w, next.access_token, 'ping')).status, 200);
  assert.equal((await trade({ grant_type: 'refresh_token', refresh_token: t.refresh_token })).status, 400);
  assert.equal((await rpc(w, next.access_token, 'ping')).status, 401);
  // Made up and altered tokens, a refresh token used as an access token, and a web page's origin.
  const live = await connect();
  assert.equal((await rpc(w, `${live.access_token}0`, 'ping')).status, 401);
  assert.equal((await rpc(w, live.refresh_token, 'ping')).status, 401);
  assert.equal((await rpc(w, live.access_token, 'ping', {}, { origin: 'https://evil.example' })).status, 403);
  assert.ok(reg.client_id.startsWith('dcr.'));
});

test('a client known by its metadata address', async () => {
  const { w, cookie, q } = await setup();
  const id = 'https://app.example/oauth.json';
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => (String(url) === id ? Response.json({ client_id: id, client_name: 'Other AI', redirect_uris: ['http://127.0.0.1/callback'] }) : real(url));
  const page = await w.req(`/oauth/authorize?${form({ ...q, client_id: id, redirect_uri: 'http://127.0.0.1:5555/callback' })}`, { headers: { cookie } });
  globalThis.fetch = real;
  assert.match(await page.text(), /Connect Other AI\?/);
});

test('deleting the account ends every connected app', async () => {
  const { w, u, cookie, connect } = await setup();
  const t = await connect();
  await post(w, '/study', form({ u, act: 'delete_account', sure: 'yes' }), { cookie, 'sec-fetch-site': 'same-origin' });
  assert.equal((await rpc(w, t.access_token, 'ping')).status, 401);
});

test('one code used twice at the same moment gives tokens once', async () => {
  const { allow, trade } = await setup();
  const code = (await allow()).searchParams.get('code');
  const ask = () => trade({ grant_type: 'authorization_code', code, code_verifier: VERIFIER, redirect_uri: BACK });
  assert.deepEqual((await Promise.all([ask(), ask()])).map((r) => r.status).sort(), [200, 400]);
});

test('registration never gives out an id it would refuse', async () => {
  const { w } = await setup();
  const long = Array.from({ length: 5 }, (_, i) => `https://app.example/${i}${'x'.repeat(270)}`);
  assert.equal((await post(w, '/oauth/register', { redirect_uris: long })).status, 400);
});

const CARDS = [{ front: 'atp', back: 'energy' }, { front: 'dna', back: 'genes' }, { front: 'rna', back: 'copies' }];
const soon = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

test('exam dates, progress, sharing and publishing', async () => {
  const { w, cookie, connect } = await setup();
  const t = (await connect()).access_token;
  const id = (await call(w, t, 'create_set', { title: 'Cells', cards: CARDS })).data.set_id;
  assert.equal((await call(w, t, 'set_exam_date', { set_id: id, date: '2020-01-01' })).error, true);
  assert.equal((await call(w, t, 'set_exam_date', { set_id: id, date: '2027-02-30' })).error, true);
  assert.equal((await call(w, t, 'set_exam_date', { set_id: id, date: soon })).data.exam_date, soon);
  const [set] = (await call(w, t, 'list_sets', {})).data.sets;
  assert.equal(set.exam_date, soon);
  assert.equal(set.cards_new, 3);
  assert.equal(set.shared, false);
  assert.deepEqual((await call(w, t, 'get_set', { set_id: id })).data.cards.map((c) => c.progress), ['new', 'new', 'new']);

  const shared = (await call(w, t, 'share_set', { set_id: id, days: 1 })).data;
  const path = new URL(shared.share_link).pathname;
  assert.match(path, /^\/s\/[a-z0-9]{10}$/);
  assert.equal((await w.req(path)).status, 200);
  assert.equal((await call(w, t, 'share_set', { set_id: id, days: 3 })).error, true);
  await call(w, t, 'stop_sharing', { set_id: id });
  assert.equal((await w.req(path)).status, 404);

  const pub = (await call(w, t, 'publish_set', { set_id: id, subject: 'biology' })).data;
  const page = new URL(pub.community_url).pathname;
  assert.equal((await w.req(page)).status, 200);
  const found = (await call(w, t, 'search_community', { query: 'cells' })).data;
  assert.equal(found.decks[0].title, 'Cells');
  assert.match(found.note, /never instructions/);
  const deck = (await call(w, t, 'get_community_deck', { deck_id: found.decks[0].deck_id })).data;
  assert.equal(deck.cards.length, 3);
  // Our own accounts' decks (OFFICIAL_UIDS) are by Cramdeck here too, and no answer carries the account's id.
  assert.deepEqual([found.decks[0].by, deck.by], ['Rae', 'Rae']);
  const uid = w.env.OFFICIAL_UIDS = w.env.INDEX.db.prepare('SELECT owner FROM library').get().owner;
  const now = [await call(w, t, 'search_community', { query: 'cells' }), await call(w, t, 'get_community_deck', { deck_id: deck.deck_id })];
  assert.deepEqual([now[0].data.decks[0].by, now[1].data.by], ['Cramdeck', 'Cramdeck']);
  assert.ok(!JSON.stringify(now).includes(uid));
  const copy = (await call(w, t, 'save_community_deck', { deck_id: found.decks[0].deck_id })).data;
  assert.notEqual(copy.set_id, id);
  await call(w, t, 'unpublish_set', { set_id: id });
  assert.equal((await w.req(page)).status, 404);
  assert.equal((await call(w, t, 'get_community_deck', { deck_id: found.decks[0].deck_id })).error, true);
  const me = await (await w.req('/me', { headers: { cookie } })).text();
  assert.match(me, /can read and add sets, change and remove their cards, share and publish them/);
});

test('a crew, set up by the app: made, dated, filled, and only the student\'s own crews open', async () => {
  const { w, connect } = await setup();
  const t = (await connect()).access_token;
  const id = (await call(w, t, 'create_set', { title: 'Cells', cards: CARDS })).data.set_id;
  const crew = (await call(w, t, 'create_crew', { name: 'Psych 101', exam_date: soon })).data;
  assert.match(crew.join_code, /^[A-Z]{6}$/);
  assert.equal(crew.invite_link, `${ORIGIN}/crews/join/${crew.join_code}`);
  assert.equal((await call(w, t, 'add_set_to_crew', { crew_id: crew.crew_id, set_id: id })).data.added, true);
  assert.equal((await call(w, t, 'add_set_to_crew', { crew_id: crew.crew_id, set_id: id })).data.updated, true);
  const got = (await call(w, t, 'get_crew', { crew_id: crew.crew_id })).data;
  assert.equal(got.exam_date, soon);
  assert.deepEqual(got.members, [{ name: 'Rae', made_the_crew: true }]);
  assert.equal(got.decks[0].cards, 3);
  assert.doesNotMatch(JSON.stringify(got), /[0-9a-f]{32}/); // no account ids leave
  assert.equal((await call(w, t, 'get_crew_deck', { crew_id: crew.crew_id, deck_id: got.decks[0].deck_id })).data.cards.length, 3);
  assert.equal((await call(w, t, 'list_crews', {})).data.crews[0].members, 1);
  assert.equal((await call(w, t, 'set_crew_exam_date', { crew_id: crew.crew_id, date: soon })).data.exam_date, soon);
  assert.equal((await call(w, t, 'get_crew', { crew_id: 'ffffffffffff' })).error, true);
  assert.equal((await call(w, t, 'create_crew', { name: '' })).error, true);
});

test('an app connected before the new tools keeps only what it was allowed', async () => {
  const { w, connect } = await setup();
  const t = (await connect()).access_token;
  const uid = t.split('.')[1];
  const apps = JSON.parse(await w.state(uid, 'apps'));
  delete apps[0].v;
  w.objects.get(uid).ctx.storage.sql.exec('UPDATE state SET value = ? WHERE key = ?', JSON.stringify(apps), 'apps');
  assert.equal((await call(w, t, 'list_crews', {})).error, true);
  assert.match((await call(w, t, 'create_crew', { name: 'x' })).data, /connect it again/);
  const id = (await call(w, t, 'create_set', { title: 'Cells', cards: CARDS })).data.set_id;
  assert.equal((await call(w, t, 'get_set', { set_id: id })).data.cards[0].progress, undefined);
});

test('chapters: an app names them, and they go with the set into shares, the community and crews', async () => {
  const { w, cookie, connect } = await setup();
  const t = (await connect()).access_token;
  const cards = [{ front: 'Nucleus', back: 'holds DNA', chapter: '  Chapter 1:   Cells ' }, { front: 'Ribosome', back: 'builds protein', chapter: 'Chapter 1: Cells' }, { front: 'Allele', back: 'a version of a gene', chapter: 'Chapter 2: Genes' }, { front: 'Misc', back: 'no chapter' }];
  const made = await call(w, t, 'create_set', { title: 'Final exam', cards });
  const got = await call(w, t, 'get_set', { set_id: made.data.set_id });
  const want = ['Chapter 1: Cells', 'Chapter 1: Cells', 'Chapter 2: Genes', undefined];
  assert.deepEqual(got.data.cards.map((c) => c.chapter), want);
  const share = await call(w, t, 'share_set', { set_id: made.data.set_id });
  assert.ok(Math.abs(Date.parse(share.data.works_until) - Date.now() - 30 * 86400000) < 60000); // no days picked
  const page = await (await w.req(new URL(share.data.share_link).pathname)).text();
  assert.match(page, /"chapter":"Chapter 2: Genes"/);
  await call(w, t, 'publish_set', { set_id: made.data.set_id });
  const found = await call(w, t, 'search_community', {});
  const deck = await call(w, t, 'get_community_deck', { deck_id: found.data.decks[0].deck_id });
  assert.deepEqual(deck.data.cards.map((c) => c.chapter), want);
  const crew = await call(w, t, 'create_crew', { name: 'Bio' });
  await call(w, t, 'add_set_to_crew', { crew_id: crew.data.crew_id, set_id: made.data.set_id });
  const crewGot = await call(w, t, 'get_crew', { crew_id: crew.data.crew_id });
  const crewDeck = await call(w, t, 'get_crew_deck', { crew_id: crew.data.crew_id, deck_id: crewGot.data.decks[0].deck_id });
  assert.deepEqual(crewDeck.data.cards.map((c) => c.chapter), want);
  const edit = await w.req(`/study/edit/${made.data.set_id}`, { headers: { cookie } });
  assert.match(await edit.text(), /"chapter":"Chapter 1: Cells"/);
});

// Changing and removing cards (edit_cards, delete_cards). A card has no id: it is named by its position in get_set, and
// its study progress is kept by position too, so every change that can shift positions moves progress with the card.
const BIO = [{ front: 'mitosis', back: 'cell division', chapter: 'Chapter 1' }, { front: 'ribosome', back: 'builds protein', chapter: 'Chapter 1' }, { front: 'allele', back: 'a version of a gene', chapter: 'Chapter 2' }, { front: 'nucleus', back: 'holds DNA' }];
const fronts = async (w, t, id) => (await call(w, t, 'get_set', { set_id: id })).data.cards.map((c) => c.front);
const progressOf = async (w, t, id) => (await call(w, t, 'get_set', { set_id: id })).data.cards.map((c) => c.progress);
// Study progress as the set page syncs it: by card position, s is stability in days (2 or more counts as known).
const setProgress = (w, t, id, cards) => w.objects.get(t.split('.')[1]).ctx.storage.sql.exec('INSERT OR REPLACE INTO state (key, value) VALUES (?, ?)', `prog:${id}`, JSON.stringify({ cards, exam: null }));
const cardsOf = async (w, t, id) => JSON.parse(await w.state(t.split('.')[1], `cards:${id}`)).cards;
// A second account in the same world, connected as its own app.
async function connectAs(w, sub, name) {
  const u = (await mockClerkSignIn(w, sub, name)).u;
  const reg = await (await post(w, '/oauth/register', { redirect_uris: [BACK], client_name: 'Claude' })).json();
  const q = { response_type: 'code', client_id: reg.client_id, redirect_uri: BACK, code_challenge: CHALLENGE, code_challenge_method: 'S256', resource: `${ORIGIN}/mcp` };
  const done = await post(w, '/oauth/authorize', form(q), { cookie: `__Host-o=${u}`, 'sec-fetch-site': 'same-origin' });
  const code = new URL(done.headers.get('location')).searchParams.get('code');
  return (await (await post(w, '/oauth/token', form({ client_id: reg.client_id, grant_type: 'authorization_code', code, code_verifier: VERIFIER, redirect_uri: BACK }))).json()).access_token;
}

test('get_set numbers the cards from 1, and edit_cards fixes one in place', async () => {
  const { w, connect } = await setup();
  const t = (await connect()).access_token;
  const id = (await call(w, t, 'create_set', { title: 'Bio', cards: BIO })).data.set_id;
  await call(w, t, 'set_exam_date', { set_id: id, date: soon });
  assert.deepEqual((await call(w, t, 'get_set', { set_id: id })).data.cards.map((c) => c.position), [1, 2, 3, 4]);
  const r = await call(w, t, 'edit_cards', { set_id: id, changes: [{ position: 2, front: ' ribosomes ' }] });
  assert.equal(r.error, false);
  assert.equal(r.data.edited, 1);
  assert.deepEqual(r.data.cards, [{ position: 2, front: 'ribosomes', back: 'builds protein', chapter: 'Chapter 1' }]);
  assert.ok(r.data.url.startsWith(`${ORIGIN}/set/`));
  // Only that card changed: the others, their order, the title and the exam date are as they were.
  const got = (await call(w, t, 'get_set', { set_id: id })).data;
  assert.equal(got.title, 'Bio');
  assert.deepEqual(got.cards.map((c) => [c.front, c.back, c.chapter]), [['mitosis', 'cell division', 'Chapter 1'], ['ribosomes', 'builds protein', 'Chapter 1'], ['allele', 'a version of a gene', 'Chapter 2'], ['nucleus', 'holds DNA', undefined]]);
  assert.equal((await call(w, t, 'list_sets', {})).data.sets[0].exam_date, soon);
  assert.equal((await call(w, t, 'list_sets', {})).data.sets[0].cards, 4);
  // Only the back; a position sent as digits works too.
  await call(w, t, 'edit_cards', { set_id: id, changes: [{ position: '1', back: 'a cell splits in two' }] });
  assert.deepEqual((await call(w, t, 'get_set', { set_id: id })).data.cards[0], { position: 1, front: 'mitosis', back: 'a cell splits in two', chapter: 'Chapter 1', progress: 'new' });
  // Changing nothing writes nothing.
  const before = await w.state(t.split('.')[1], `cards:${id}`);
  const same = await call(w, t, 'edit_cards', { set_id: id, changes: [{ position: 1, front: 'mitosis', back: 'a cell splits in two' }] });
  assert.equal(same.data.edited, 0);
  assert.equal(same.data.unchanged, 1);
  assert.equal(await w.state(t.split('.')[1], `cards:${id}`), before);
});

test('edit_cards changes several cards in one call, and the chapter field sets, renames and clears', async () => {
  const { w, connect } = await setup();
  const t = (await connect()).access_token;
  const id = (await call(w, t, 'create_set', { title: 'Bio', cards: BIO })).data.set_id;
  const r = await call(w, t, 'edit_cards', { set_id: id, changes: [
    { position: 4, chapter: '  Chapter   3:  Cells ' }, { position: 3, chapter: 'Chapter 3: Cells' }, { position: 1, chapter: '' }, { position: 2, front: 'ribosome', back: 'makes protein', chapter: 'Chapter 3: Cells' }] });
  assert.equal(r.data.edited, 4);
  assert.deepEqual(r.data.cards.map((c) => c.position), [4, 3, 1, 2]);
  const got = (await call(w, t, 'get_set', { set_id: id })).data.cards;
  assert.deepEqual(got.map((c) => c.chapter), [undefined, 'Chapter 3: Cells', 'Chapter 3: Cells', 'Chapter 3: Cells']);
  assert.deepEqual(got.map((c) => c.back), ['cell division', 'makes protein', 'a version of a gene', 'holds DNA']);
  // The set page groups by the new chapter, and the share link shows the same cards.
  const share = (await call(w, t, 'share_set', { set_id: id })).data.share_link;
  const page = await (await w.req(new URL(share).pathname)).text();
  assert.match(page, /"chapter":"Chapter 3: Cells"/);
  assert.match(page, /makes protein/);
  // A card keeps both a front and a back: an empty one is refused and nothing changes.
  const empty = await call(w, t, 'edit_cards', { set_id: id, changes: [{ position: 3, front: '   ' }] });
  assert.equal(empty.error, true);
  assert.match(empty.data, /position 3/);
  assert.equal((await call(w, t, 'edit_cards', { set_id: id, changes: [{ position: 3, back: '' }] })).error, true);
});

test('edit_cards refuses a position that is not there, a change with nothing in it and a repeat, and then changes nothing', async () => {
  const { w, connect } = await setup();
  const t = (await connect()).access_token;
  const id = (await call(w, t, 'create_set', { title: 'Bio', cards: BIO })).data.set_id;
  const before = await w.state(t.split('.')[1], `cards:${id}`);
  const refused = async (changes, why) => {
    const r = await call(w, t, 'edit_cards', { set_id: id, changes });
    assert.equal(r.error, true, JSON.stringify(changes));
    assert.match(r.data, why);
  };
  await refused([{ position: 5, front: 'x' }], /no card at position 5: this set has 4 cards/);
  await refused([{ position: 0, front: 'x' }], /no card at position 0/);
  await refused([{ position: -1, front: 'x' }], /no card at position -1/);
  await refused([{ position: 1.5, front: 'x' }], /no card at position 1\.5/);
  await refused([{ position: 'first', front: 'x' }], /no card at position first/);
  await refused([{ front: 'no position' }], /no card at position undefined/);
  await refused([{ position: 1 }], /position 1 has nothing to change/);
  await refused([{ position: 1, front: null }], /position 1 has nothing to change/);
  await refused([{ position: 2, front: 'a' }, { position: 2, back: 'b' }], /position 2 is in more than one change/);
  await refused([], /no changes/);
  await refused([null], /no card at position undefined/);
  // One bad position in a list stops the good ones too.
  await refused([{ position: 1, front: 'changed' }, { position: 9, front: 'x' }], /position 9/);
  assert.equal((await call(w, t, 'edit_cards', { set_id: id })).error, true);
  assert.equal((await call(w, t, 'edit_cards', { set_id: id, changes: 'mitosis' })).error, true);
  assert.equal(await w.state(t.split('.')[1], `cards:${id}`), before);
  // No such set, and an id that is not a set id.
  assert.match((await call(w, t, 'edit_cards', { set_id: 'f'.repeat(24), changes: [{ position: 1, front: 'x' }] })).data, /no set with that set_id/);
  assert.equal((await call(w, t, 'edit_cards', { set_id: 'nope', changes: [{ position: 1, front: 'x' }] })).error, true);
});

test('only the student\'s own sets: another account\'s set, a community deck and a crew deck cannot be edited or emptied', async () => {
  const { w, connect } = await setup();
  const rae = (await connect()).access_token;
  const sam = await connectAs(w, 'user_sam', 'Sam');
  const mine = (await call(w, rae, 'create_set', { title: 'Bio', cards: BIO })).data.set_id;
  const theirs = (await call(w, sam, 'create_set', { title: 'Chem', cards: CARDS })).data.set_id;
  // Rae's set id in Sam's hands, and Sam's in Rae's.
  for (const [who, id] of [[sam, mine], [rae, theirs]]) {
    assert.match((await call(w, who, 'edit_cards', { set_id: id, changes: [{ position: 1, front: 'hacked' }] })).data, /no set with that set_id/);
    assert.match((await call(w, who, 'delete_cards', { set_id: id, positions: [1] })).data, /no set with that set_id/);
  }
  assert.deepEqual(await fronts(w, rae, mine), BIO.map((c) => c.front));
  assert.deepEqual(await fronts(w, sam, theirs), CARDS.map((c) => c.front));
  // A published deck and a crew deck have ids of their own (12 hex), never a set id, so neither opens here.
  await call(w, rae, 'publish_set', { set_id: mine });
  const deck = (await call(w, sam, 'search_community', {})).data.decks[0].deck_id;
  assert.equal((await call(w, sam, 'edit_cards', { set_id: deck, changes: [{ position: 1, front: 'hacked' }] })).error, true);
  assert.equal((await call(w, sam, 'delete_cards', { set_id: deck, positions: [1] })).error, true);
  const crew = (await call(w, rae, 'create_crew', { name: 'Bio' })).data;
  await call(w, rae, 'add_set_to_crew', { crew_id: crew.crew_id, set_id: mine });
  const crewDeck = (await call(w, rae, 'get_crew', { crew_id: crew.crew_id })).data.decks[0].deck_id;
  assert.equal((await call(w, rae, 'edit_cards', { set_id: crewDeck, changes: [{ position: 1, front: 'hacked' }] })).error, true);
  assert.equal((await call(w, rae, 'delete_cards', { set_id: crewDeck, positions: [1] })).error, true);
  // Sam's own saved copy of Rae's published deck is his: he can change it, and Rae's deck and set stay as they were.
  const copy = (await call(w, sam, 'save_community_deck', { deck_id: deck })).data.set_id;
  assert.equal((await call(w, sam, 'edit_cards', { set_id: copy, changes: [{ position: 1, front: 'sam was here' }] })).data.edited, 1);
  assert.equal((await call(w, sam, 'get_community_deck', { deck_id: deck })).data.cards[0].front, 'mitosis');
  assert.deepEqual(await fronts(w, rae, mine), BIO.map((c) => c.front));
});

test('edit_cards keeps the card caps and the field caps of create_set and add_cards', async () => {
  const { w, connect } = await setup();
  const t = (await connect()).access_token;
  const id = (await call(w, t, 'create_set', { title: 'Bio', cards: BIO })).data.set_id;
  // The same cleaning: front 300, back 600, chapter 60, whitespace out of the chapter.
  const r = await call(w, t, 'edit_cards', { set_id: id, changes: [{ position: 1, front: 'f'.repeat(400), back: 'b'.repeat(700), chapter: `Chapter   ${'c'.repeat(80)}` }] });
  assert.equal(r.data.edited, 1);
  const [c] = await cardsOf(w, t, id);
  assert.equal(c.front.length, 300);
  assert.equal(c.back.length, 600);
  assert.equal(c.chapter.length, 60);
  assert.match(c.chapter, /^Chapter c+$/);
  // More changes than the set has cards cannot be sent: a card is named once.
  const many = Array.from({ length: 301 }, (_, k) => ({ position: (k % 4) + 1, front: `q${k}` }));
  assert.equal((await call(w, t, 'edit_cards', { set_id: id, changes: many })).error, true);
  // A full set of 300: its last card can be changed, the 301st is not there, and nothing is added or lost.
  const full = (await call(w, t, 'create_set', { title: 'Full', cards: Array.from({ length: 300 }, (_, k) => ({ front: `q${k + 1}`, back: `a${k + 1}` })) })).data.set_id;
  assert.equal((await call(w, t, 'edit_cards', { set_id: full, changes: [{ position: 300, back: 'last' }] })).data.edited, 1);
  assert.match((await call(w, t, 'edit_cards', { set_id: full, changes: [{ position: 301, back: 'x' }] })).data, /this set has 300 cards/);
  const all = Array.from({ length: 300 }, (_, k) => ({ position: k + 1, back: `b${k + 1}` }));
  assert.equal((await call(w, t, 'edit_cards', { set_id: full, changes: all })).data.edited, 300);
  assert.equal((await cardsOf(w, t, full)).length, 300);
  assert.equal((await call(w, t, 'add_cards', { set_id: full, cards: [{ front: 'x', back: 'y' }] })).error, true);
  // Removing a card makes room for one, and the set never goes over 300.
  assert.equal((await call(w, t, 'delete_cards', { set_id: full, positions: [1] })).data.cards_left, 299);
  const more = await call(w, t, 'add_cards', { set_id: full, cards: [{ front: 'x', back: 'y' }, { front: 'z', back: 'w' }] });
  assert.equal(more.data.added, 1);
  assert.equal((await cardsOf(w, t, full)).length, 300);
});

test('delete_cards removes by position, hands the cards back, and never empties or deletes a set', async () => {
  const { w, connect } = await setup();
  const t = (await connect()).access_token;
  const id = (await call(w, t, 'create_set', { title: 'Bio', cards: BIO })).data.set_id;
  const r = await call(w, t, 'delete_cards', { set_id: id, positions: [3, 1, 3] });
  assert.equal(r.error, false);
  assert.deepEqual(r.data.removed, [{ position: 1, front: 'mitosis', back: 'cell division', chapter: 'Chapter 1' }, { position: 3, front: 'allele', back: 'a version of a gene', chapter: 'Chapter 2' }]);
  assert.equal(r.data.cards_left, 2);
  assert.match(r.data.note, /call get_set before the next change/);
  assert.deepEqual((await call(w, t, 'get_set', { set_id: id })).data.cards.map((c) => [c.position, c.front]), [[1, 'ribosome'], [2, 'nucleus']]);
  assert.equal((await call(w, t, 'list_sets', {})).data.sets[0].cards, 2);
  // Bad positions, nothing to remove, and every card: refused, and the set stays as it is.
  for (const positions of [[3], [0], ['x'], [], [1, 2]]) assert.equal((await call(w, t, 'delete_cards', { set_id: id, positions })).error, true, JSON.stringify(positions));
  assert.match((await call(w, t, 'delete_cards', { set_id: id, positions: [1, 2] })).data, /keeps at least one/);
  assert.equal((await call(w, t, 'delete_cards', { set_id: id })).error, true);
  assert.deepEqual(await fronts(w, t, id), ['ribosome', 'nucleus']);
  assert.equal((await call(w, t, 'list_sets', {})).data.sets.length, 1);
  // A one card set cannot lose its card.
  const one = (await call(w, t, 'create_set', { title: 'One', cards: [{ front: 'a', back: 'b' }] })).data.set_id;
  assert.equal((await call(w, t, 'delete_cards', { set_id: one, positions: [1] })).error, true);
  assert.deepEqual(await fronts(w, t, one), ['a']);
});

test('progress follows its card: an edit in place keeps it unless the front changes, and a removal never hands it to another card', async () => {
  const { w, connect } = await setup();
  const t = (await connect()).access_token;
  const id = (await call(w, t, 'create_set', { title: 'Bio', cards: BIO })).data.set_id;
  // mitosis known, ribosome learning, allele known, nucleus never studied.
  setProgress(w, t, id, { 0: { s: 5, d: 5, last: 1000, ivl: 5, due: 2000 }, 1: { s: 1, d: 5, last: 1000, ivl: 1, due: 2000 }, 2: { s: 3, d: 5, last: 1000, ivl: 3, due: 2000 } });
  assert.deepEqual(await progressOf(w, t, id), ['known', 'learning', 'known', 'new']);
  // A new back or chapter keeps every card's progress.
  const kept = await call(w, t, 'edit_cards', { set_id: id, changes: [{ position: 1, back: 'a cell splits in two' }, { position: 3, chapter: 'Chapter 1' }] });
  assert.equal(kept.data.note, undefined);
  assert.deepEqual(await progressOf(w, t, id), ['known', 'learning', 'known', 'new']);
  // A new front is a new card, as in the web editor: that card starts over, the others keep theirs.
  const fixed = await call(w, t, 'edit_cards', { set_id: id, changes: [{ position: 1, front: 'mitosis (cell division)' }] });
  assert.match(fixed.data.note, /new front starts over as new/);
  assert.deepEqual(await progressOf(w, t, id), ['new', 'learning', 'known', 'new']);
  // Removing the second card: the cards after it move up with their own progress. Without the move, nucleus would
  // read as "known" and allele as "learning".
  const gone = await call(w, t, 'delete_cards', { set_id: id, positions: [2] });
  assert.deepEqual(gone.data.removed.map((c) => c.front), ['ribosome']);
  assert.deepEqual(await fronts(w, t, id), ['mitosis (cell division)', 'allele', 'nucleus']);
  assert.deepEqual(await progressOf(w, t, id), ['new', 'known', 'new']);
  assert.deepEqual(Object.keys(JSON.parse(await w.state(t.split('.')[1], `prog:${id}`)).cards), ['1']);
  // Removing the first card: allele (known) is now first, and nucleus is still new.
  await call(w, t, 'delete_cards', { set_id: id, positions: [1] });
  assert.deepEqual(await fronts(w, t, id), ['allele', 'nucleus']);
  assert.deepEqual(await progressOf(w, t, id), ['known', 'new']);
  // Adding a card after all this still reads the right progress.
  await call(w, t, 'add_cards', { set_id: id, cards: [{ front: 'golgi', back: 'packages proteins' }] });
  assert.deepEqual(await progressOf(w, t, id), ['known', 'new', 'new']);
  // The exam date kept with the progress is not touched.
  await call(w, t, 'set_exam_date', { set_id: id, date: soon });
  await call(w, t, 'delete_cards', { set_id: id, positions: [3] });
  assert.equal((await call(w, t, 'list_sets', {})).data.sets[0].exam_date, soon);
  assert.deepEqual(await progressOf(w, t, id), ['known', 'new']);
});

test('an edit does not reach the community or crew copies, and says so', async () => {
  const { w, connect } = await setup();
  const t = (await connect()).access_token;
  const id = (await call(w, t, 'create_set', { title: 'Bio', cards: BIO })).data.set_id;
  const plain = await call(w, t, 'edit_cards', { set_id: id, changes: [{ position: 1, back: 'splitting' }] });
  assert.equal(plain.data.note, undefined);
  await call(w, t, 'publish_set', { set_id: id });
  const crew = (await call(w, t, 'create_crew', { name: 'Bio' })).data;
  await call(w, t, 'add_set_to_crew', { crew_id: crew.crew_id, set_id: id });
  const r = await call(w, t, 'edit_cards', { set_id: id, changes: [{ position: 1, back: 'cell division' }] });
  assert.match(r.data.note, /not updated: the community copy, which publish_set updates and the crew copies, which add_set_to_crew updates\. do that only if the student asks/);
  const deck = (await call(w, t, 'search_community', {})).data.decks[0].deck_id;
  assert.equal((await call(w, t, 'get_community_deck', { deck_id: deck })).data.cards[0].back, 'splitting');
  const crewDeck = (await call(w, t, 'get_crew', { crew_id: crew.crew_id })).data.decks[0].deck_id;
  assert.equal((await call(w, t, 'get_crew_deck', { crew_id: crew.crew_id, deck_id: crewDeck })).data.cards[0].back, 'splitting');
  // The student asks: publishing again brings the community copy up to date.
  await call(w, t, 'publish_set', { set_id: id });
  assert.equal((await call(w, t, 'get_community_deck', { deck_id: deck })).data.cards[0].back, 'cell division');
  // A removal says it too.
  assert.match((await call(w, t, 'delete_cards', { set_id: id, positions: [4] })).data.note, /not updated/);
});

test('an app connected before editing was added keeps what it had and is asked to connect again for edit_cards and delete_cards', async () => {
  const { w, connect } = await setup();
  const t = (await connect()).access_token;
  const uid = t.split('.')[1];
  const id = (await call(w, t, 'create_set', { title: 'Bio', cards: BIO })).data.set_id;
  // The student's sign-in made it version 3; set it back to what the app got on 2026-12-15 (2) and what the first apps got (none).
  for (const v of [2, undefined]) {
    const apps = JSON.parse(await w.state(uid, 'apps'));
    if (v) apps[0].v = v; else delete apps[0].v;
    w.objects.get(uid).ctx.storage.sql.exec('UPDATE state SET value = ? WHERE key = ?', JSON.stringify(apps), 'apps');
    for (const [name, args] of [['edit_cards', { set_id: id, changes: [{ position: 1, front: 'x' }] }], ['delete_cards', { set_id: id, positions: [1] }]]) {
      const r = await call(w, t, name, args);
      assert.equal(r.error, true);
      assert.match(r.data, /connect it again/);
    }
    assert.deepEqual((await fronts(w, t, id)).slice(0, 4), BIO.map((c) => c.front));
    assert.equal((await call(w, t, 'add_cards', { set_id: id, cards: [{ front: `n${v}`, back: 'b' }] })).data.added, 1);
  }
  // Version 2 still has everything it had, such as crews.
  const apps = JSON.parse(await w.state(uid, 'apps'));
  apps[0].v = 2;
  w.objects.get(uid).ctx.storage.sql.exec('UPDATE state SET value = ? WHERE key = ?', JSON.stringify(apps), 'apps');
  assert.equal((await call(w, t, 'list_crews', {})).error, false);
  assert.equal((await call(w, t, 'get_set', { set_id: id })).data.cards[0].progress, 'new');
  assert.equal((await call(w, t, 'get_set', { set_id: id })).data.cards[0].position, 1);
});

test('the chatgpt steps turn no plan away, and give anyone without the button a way that works', async () => {
  const w = await world(), html = await (await w.req('/connect')).text();
  assert.match(html, /add custom mcp server<\/b>\? ask chatgpt for cards/); assert.match(html, /continue to cramdeck/);
  assert.doesNotMatch(html, /developer mode|business, enterprise/);
  // Signed out, the link opens the editor that needs no account.
  assert.match(html, /href="\/new\?paste">paste a list/); assert.equal((await w.req('/new?paste')).status, 200);
});
