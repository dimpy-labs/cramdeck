// Calls to Dimpy through its RPC entrypoint DimpyInternal over the service binding DIMPY (wrangler.toml): reachable
// only over a binding on this account, never the public internet. Dimpy does the texting and knows its members' plans;
// Cramdeck never holds a phone number. Returns Dimpy's answer, or null when Dimpy is not bound, not reachable or fails,
// so a page still works without it: a call here never throws.
//   login { phone }                          a member gets their study link by text (3 a day; same answer either way)
//   member { uid }                           { name, tz, paid, weekLeft } for a Dimpy member, null for anyone else
//   crew_note { uid, id, who, title, crew }  a member hears about a new deck in their crew (Dimpy's own limits)
//   report { deck, url, reports, hidden }    Ethan gets a text: a community deck's first report, and when it is hidden
export async function dimpy(env, op, body) {
  if (!env.DIMPY) return null;
  try { return (await env.DIMPY.ask(op, body)) ?? null; } catch { console.error(`dimpy ${op} failed`); return null; }
}
