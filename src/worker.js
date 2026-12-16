// The Worker's entry (wrangler.toml main): everything src/index.js exports (the public fetch and the Account object),
// plus CramdeckInternal, the RPC entrypoint Dimpy calls over its service binding. An entrypoint is reachable only
// through a binding on this account, never from the internet. Only this file imports cloudflare:workers, so the tests
// load src/index.js without it.
import { WorkerEntrypoint } from 'cloudflare:workers';
import worker, { fromDimpy } from './index.js';
import { cleanEnv } from './crypto.js';

export * from './index.js';
export default worker;

export class CramdeckInternal extends WorkerEntrypoint {
  // op: link, cards, exam, own, line, nudge or wipe (src/account.js has each).
  ask(op, body) { return fromDimpy(cleanEnv(this.env), op, body); }
}
