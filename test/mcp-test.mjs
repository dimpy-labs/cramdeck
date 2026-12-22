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

test('connect, make a set, read it, add to it, then disconnect', async () => {
  const { w, cookie, u, connect } = await setup();
  const t = await connect();
  assert.equal(t.token_type, 'Bearer');
  const init = (await (await rpc(w, t.access_token, 'initialize', { protocolVersion: '2025-06-18' })).json()).result;
  assert.equal(init.protocolVersion, '2025-06-18');
  assert.equal((await post(w, '/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' }, { authorization: `Bearer ${t.access_token}` })).status, 202);
  const list = (await (await rpc(w, t.access_token, 'tools/list')).json()).result;
  assert.deepEqual(list.tools.map((x) => x.name), ['list_sets', 'get_set', 'create_set', 'add_cards', 'set_exam_date', 'share_set', 'stop_sharing', 'publish_set', 'unpublish_set',
    'search_community', 'get_community_deck', 'save_community_deck', 'list_crews', 'get_crew', 'get_crew_deck', 'create_crew', 'add_set_to_crew', 'set_crew_exam_date']);
  for (const t of list.tools) for (const hint of ['readOnlyHint', 'destructiveHint', 'openWorldHint']) assert.equal(typeof t.annotations[hint], 'boolean', `${t.name} ${hint}`);
  assert.deepEqual(list.tools.filter((t) => t.annotations.destructiveHint).map((t) => t.name), ['set_exam_date', 'stop_sharing', 'publish_set', 'unpublish_set', 'add_set_to_crew', 'set_crew_exam_date']);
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
  const copy = (await call(w, t, 'save_community_deck', { deck_id: found.decks[0].deck_id })).data;
  assert.notEqual(copy.set_id, id);
  await call(w, t, 'unpublish_set', { set_id: id });
  assert.equal((await w.req(page)).status, 404);
  assert.equal((await call(w, t, 'get_community_deck', { deck_id: found.decks[0].deck_id })).error, true);
  const me = await (await w.req('/me', { headers: { cookie } })).text();
  assert.match(me, /can read and add sets, share and publish them/);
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
