// POST /api/auth/logout
import { json, readCookie, sha256, clearCookie } from '../../lib/auth.js';

export async function onRequestPost({ request, env }) {
  const token = readCookie(request, 'sid');
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await sha256(token)).run();
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie(request) });
}
