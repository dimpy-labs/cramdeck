// Small key-value settings in each user's own database.
export const getState = async (env, key) =>
  (await env.DB.prepare('SELECT value FROM state WHERE key = ?').bind(key).first())?.value ?? null;
export const setState = (env, key, value) =>
  env.DB.prepare('INSERT INTO state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, value).run();
