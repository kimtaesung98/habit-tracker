// 공통 도구: 응답, 비밀번호 해시, 세션, 요청 검증
// Cloudflare Workers 런타임의 표준 Web API(crypto.subtle, Request, Response)만 사용해요.

export class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}
export const errorResponse = (status, code, message) => json({ error: code, message }, status);

const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function randomToken(bytes = 32) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return b64u(a);
}
export async function sha256(text) {
  return b64u(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

// ---------- 비밀번호 (PBKDF2-SHA256, Workers 최대 반복 횟수 100,000) ----------
export const PBKDF2_ITER = 100000;
export async function hashPassword(password, salt = randomToken(16), iter = PBKDF2_ITER) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: iter }, key, 256);
  return { hash: b64u(bits), salt, iter };
}
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
export async function verifyPassword(user, password) {
  const { hash } = await hashPassword(password, user.pw_salt, user.pw_iter);
  return safeEqual(hash, user.pw_hash);
}

// ---------- 세션 (쿠키에는 무작위 토큰, DB에는 그 해시만 저장) ----------
export const SESSION_DAYS = 30;
export async function createSession(env, userId) {
  const token = randomToken();
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), userId, now, now + SESSION_DAYS * 864e5).run();
  return token;
}
export function sessionCookie(token, request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `sid=${token}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`;
}
export function clearCookie(request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `sid=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}
export function readCookie(request, name) {
  const m = (request.headers.get('Cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? m[1] : null;
}
export async function getUser(request, env) {
  const token = readCookie(request, 'sid');
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.role, u.created_at, s.id AS sid, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND u.disabled_at IS NULL`
  ).bind(await sha256(token)).first();
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(row.sid).run();
    return null;
  }
  return row;
}
export async function requireUser(request, env) {
  const u = await getUser(request, env);
  if (!u) throw new HttpError(401, 'unauthorized', '로그인이 필요해요.');
  return u;
}

export async function requireAdmin(request, env) {
  const u = await requireUser(request, env);
  if (u.role !== 'admin') throw new HttpError(403, 'forbidden', '관리자만 사용할 수 있어요.');
  return u;
}

// ---------- 요청 검증 ----------
export async function readJson(request, maxBytes) {
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, 'too_large', '데이터가 너무 커요.');
  try { return JSON.parse(text); }
  catch { throw new HttpError(400, 'bad_json', '요청 형식이 올바르지 않아요.'); }
}
export function checkOrigin(request) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) throw new HttpError(403, 'bad_origin', '허용되지 않은 요청이에요.');
}
export const normEmail = e => String(e || '').trim().toLowerCase();
export const validEmail = e => e.length <= 254 && /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(e);
export function validPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8 || pw.length > 128)
    throw new HttpError(400, 'weak_password', '비밀번호는 8~128자로 정해 주세요.');
}

// ---------- 로그인 시도 제한 (15분 동안 같은 이메일/IP로 10회 실패 시 잠시 차단) ----------
const WINDOW = 15 * 60 * 1000, MAX_FAIL = 10;
export const clientIp = request => request.headers.get('CF-Connecting-IP') || 'local';
export async function assertNotLimited(env, keys) {
  const since = Date.now() - WINDOW;
  for (const k of keys) {
    const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM auth_failures WHERE key = ? AND at > ?').bind(k, since).first();
    if (r && r.n >= MAX_FAIL) throw new HttpError(429, 'too_many', '시도가 너무 많아요. 15분 뒤에 다시 시도해 주세요.');
  }
}
export async function recordFailure(env, keys) {
  const now = Date.now();
  for (const k of keys) await env.DB.prepare('INSERT INTO auth_failures (key, at) VALUES (?, ?)').bind(k, now).run();
  await env.DB.prepare('DELETE FROM auth_failures WHERE at < ?').bind(now - 864e5).run();
}
