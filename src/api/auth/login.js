// POST /api/auth/login  { email, password }
import {
  HttpError, json, readJson, normEmail, hashPassword, verifyPassword,
  createSession, sessionCookie, clientIp, assertNotLimited, recordFailure,
} from '../../lib/auth.js';

export async function onRequestPost({ request, env }) {
  const body = await readJson(request, 10_000);
  const email = normEmail(body.email);
  const password = String(body.password || '');
  const keys = ['login:' + email, 'ip:' + clientIp(request)];
  await assertNotLimited(env, keys);

  const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  const ok = user ? await verifyPassword(user, password) : (await hashPassword(password), false); // 없는 계정도 같은 시간 소요
  if (!ok) {
    await recordFailure(env, keys);
    throw new HttpError(401, 'bad_credentials', '이메일 또는 비밀번호가 맞지 않아요.');
  }

  if (user.disabled_at) throw new HttpError(403, 'suspended', '이용이 정지된 계정이에요. 운영자에게 문의해 주세요.');
  const now = Date.now();
  await env.DB.prepare('UPDATE users SET last_login = ? WHERE id = ?').bind(now, user.id).run();
  await env.DB.prepare('DELETE FROM auth_failures WHERE key = ?').bind(keys[0]).run();
  const token = await createSession(env, user.id);
  return json({ user: { id: user.id, email: user.email, role: user.role, created_at: user.created_at } }, 200,
    { 'Set-Cookie': sessionCookie(token, request) });
}
