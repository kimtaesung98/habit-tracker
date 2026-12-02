// POST /api/auth/signup  { email, password }
import {
  HttpError, json, readJson, normEmail, validEmail, validPassword, hashPassword,
  createSession, sessionCookie, clientIp, assertNotLimited, recordFailure,
} from '../../lib/auth.js';

export async function onRequestPost({ request, env }) {
  const body = await readJson(request, 10_000);
  const email = normEmail(body.email);
  const password = body.password;
  if (!validEmail(email)) throw new HttpError(400, 'bad_email', '이메일 형식을 확인해 주세요.');
  validPassword(password);

  const ipKey = 'signup:' + clientIp(request);
  await assertNotLimited(env, [ipKey]);

  const exists = await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first();
  if (exists) {
    await recordFailure(env, [ipKey]);
    throw new HttpError(409, 'email_taken', '이미 가입된 이메일이에요. 로그인해 주세요.');
  }

  const { hash, salt, iter } = await hashPassword(password);
  const id = crypto.randomUUID();
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO users (id, email, pw_hash, pw_salt, pw_iter, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(id, email, hash, salt, iter, now, now).run();

  const token = await createSession(env, id);
  return json({ user: { id, email, role: 'user', created_at: now } }, 201, { 'Set-Cookie': sessionCookie(token, request) });
}
