// "log in with dimpy" on Cramdeck (Ethan, 2026-11-19: "yup build it"), through the real Worker. Cramdeck sends the
// number to Dimpy (login) and shows the same page whoever typed it; Dimpy decides who gets a text and how often. A bad
// number asks again and calls nothing. The study link Dimpy texts signs the browser in after its confirm, and log out
// clears it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, A, signIn } from './fakes.mjs';

test('log in with dimpy: the number goes to Dimpy, everyone gets the same page, the link signs in, log out', async () => {
  const { req, post, dimpy, objects, fromDimpy } = await world();
  const login = (phone) => post('/dimpyonboarding', { phone });
  const logins = () => dimpy.calls.filter((c) => c.op === 'login');

  assert.match(await (await req('/dimpyonboarding')).text(), /<form method="post" action="\/dimpyonboarding">[^]*name="phone" type="tel"[^]*text me a link/);
  dimpy.answers.login = () => ({ sent: true }); // a member
  assert.match(await (await login('(201) 555-0123')).text(), /check your texts/);
  assert.deepEqual(logins(), [{ op: 'login', phone: '+12015550123' }]);
  delete dimpy.answers.login; // not a member: Dimpy says nothing, the page is the same
  assert.match(await (await login('201-555-0199')).text(), /check your texts/);
  assert.equal(logins().at(-1).phone, '+12015550199');
  assert.match(await (await login('+1 201 555 0123')).text(), /check your texts/);
  assert.equal(logins().at(-1).phone, '+12015550123');
  assert.match(await (await login('12')).text(), /doesn't look like a us phone number/);
  assert.equal(logins().length, 3); // a bad number calls nothing
  assert.equal((await req('/dimpyonboarding', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://evil.example' }, body: 'phone=2015550123' })).status, 403);
  assert.equal(logins().length, 3);
  assert.equal(objects.size, 0); // no account was made or touched, and no number kept here

  // The study link Dimpy texts signs this browser in; the cookie alone opens the study page after; log out clears it.
  const u = new URL((await fromDimpy('link', { uid: A, name: 'Rae' })).url).searchParams.get('u');
  const confirm = await req(`/study?u=${encodeURIComponent(u)}`);
  assert.equal(confirm.status, 200);
  assert.equal(confirm.headers.get('set-cookie'), null);
  assert.match(await confirm.text(), /Sign in as Rae\?/);
  const home = await signIn({ post }, u);
  assert.equal(home.status, 303);
  assert.equal(home.headers.get('location'), '/study');
  const jar = home.headers.get('set-cookie').split(';')[0];
  assert.match(await (await req('/study', { headers: { cookie: jar } })).text(), /rae's study sets/);
  assert.equal((await req('/', { headers: { cookie: jar } })).headers.get('location'), '/study');
  assert.match((await post('/logout', {}, jar)).headers.get('set-cookie'), /^__Host-o=; Path=\/; Max-Age=0/);
  const stale = await req('/study', { headers: { cookie: '__Host-o=user-x.1.aa.bb' } });
  assert.equal(stale.status, 303);
  assert.match(stale.headers.get('set-cookie'), /Max-Age=0/);
});
