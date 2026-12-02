// GET /api/data            → 내 동기화 데이터 { data, version, updated_at }
// PUT /api/data { data, baseVersion }
//   baseVersion 이 서버 버전과 같을 때만 저장(version + 1).
//   다르면 409 와 함께 서버의 최신 데이터를 돌려줘요 → 앱이 합친 뒤 다시 저장.
import { HttpError, json, readJson, requireUser } from '../lib/auth.js';

const MAX_BYTES = 900_000;   // D1 한 행 크기 제한(약 2MB)보다 여유 있게

export async function onRequestGet({ request, env }) {
  const u = await requireUser(request, env);
  const row = await env.DB.prepare('SELECT data, version, updated_at FROM user_data WHERE user_id = ?').bind(u.id).first();
  if (!row) return json({ data: null, version: 0, updated_at: null });
  return json({ data: JSON.parse(row.data), version: row.version, updated_at: row.updated_at });
}

export async function onRequestPut({ request, env }) {
  const u = await requireUser(request, env);
  const body = await readJson(request, MAX_BYTES + 1000);
  const d = body.data;
  if (!d || typeof d !== 'object' || !Array.isArray(d.habits) || !Array.isArray(d.events))
    throw new HttpError(400, 'bad_data', '데이터 형식이 올바르지 않아요.');
  const base = Number.isInteger(body.baseVersion) ? body.baseVersion : -1;
  const text = JSON.stringify(d);
  if (text.length > MAX_BYTES) throw new HttpError(413, 'too_large', '동기화 데이터가 너무 커요.');
  const now = Date.now();

  let res;
  if (base === 0) {
    res = await env.DB.prepare(
      'INSERT INTO user_data (user_id, data, version, updated_at) VALUES (?, ?, 1, ?) ON CONFLICT(user_id) DO NOTHING'
    ).bind(u.id, text, now).run();
  } else {
    res = await env.DB.prepare(
      'UPDATE user_data SET data = ?, version = version + 1, updated_at = ? WHERE user_id = ? AND version = ?'
    ).bind(text, now, u.id, base).run();
  }

  if (!res.meta || res.meta.changes === 0) {
    const cur = await env.DB.prepare('SELECT data, version, updated_at FROM user_data WHERE user_id = ?').bind(u.id).first();
    return json({
      error: 'conflict', message: '다른 기기에서 먼저 저장된 내용이 있어요.',
      data: cur ? JSON.parse(cur.data) : null, version: cur ? cur.version : 0, updated_at: cur ? cur.updated_at : null,
    }, 409);
  }
  return json({ version: base === 0 ? 1 : base + 1, updated_at: now });
}
