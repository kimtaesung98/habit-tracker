// DELETE /api/account { password }  → 계정과 서버 데이터 영구 삭제
import { HttpError, json, readJson, requireUser, verifyPassword, clearCookie } from '../lib/auth.js';

export async function onRequestDelete({ request, env }) {
  const u = await requireUser(request, env);
  const body = await readJson(request, 10_000);
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(u.id).first();
  if (!user || !(await verifyPassword(user, String(body.password || ''))))
    throw new HttpError(401, 'bad_credentials', '비밀번호가 맞지 않아요.');

  await env.DB.batch([
    env.DB.prepare('DELETE FROM user_data WHERE user_id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(u.id),
  ]);
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie(request) });
}
