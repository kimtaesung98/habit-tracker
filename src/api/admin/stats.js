// GET /api/admin/stats → 가입자·활성 사용자 통계, 최근 30일 일별 가입 수
// 개인 기록 내용은 보지 않고 개수·크기만 집계해요.
import { json, requireAdmin } from '../../lib/auth.js';

const DAY = 864e5;
const KST = 9 * 3600e3;   // 날짜 경계는 한국 시간 기준

export async function onRequestGet({ request, env }) {
  await requireAdmin(request, env);
  const now = Date.now();
  const todayStart = Math.floor((now + KST) / DAY) * DAY - KST;

  const s = await env.DB.prepare(`
    SELECT
      COUNT(*)                                                     AS total,
      SUM(CASE WHEN created_at >= ?1 THEN 1 ELSE 0 END)            AS new_today,
      SUM(CASE WHEN created_at >= ?2 THEN 1 ELSE 0 END)            AS new_7d,
      SUM(CASE WHEN last_login >= ?2 THEN 1 ELSE 0 END)            AS active_7d,
      SUM(CASE WHEN last_login >= ?3 THEN 1 ELSE 0 END)            AS active_30d,
      SUM(CASE WHEN disabled_at IS NOT NULL THEN 1 ELSE 0 END)     AS suspended,
      SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END)              AS admins
    FROM users`).bind(todayStart, now - 7 * DAY, now - 30 * DAY).first();

  const d = await env.DB.prepare(
    'SELECT COUNT(*) AS users_with_data, COALESCE(SUM(LENGTH(data)), 0) AS bytes, COALESCE(MAX(updated_at), 0) AS last_sync FROM user_data'
  ).first();

  const from = todayStart - 29 * DAY;
  const rows = (await env.DB.prepare(`
    SELECT CAST((created_at + ?1) / ?2 AS INTEGER) AS day, COUNT(*) AS n
      FROM users WHERE created_at >= ?3 GROUP BY day`).bind(KST, DAY, from).all()).results;
  const byDay = new Map(rows.map(r => [r.day, r.n]));
  const daily = [];
  for (let i = 0; i < 30; i++) {
    const t = from + i * DAY;
    const day = Math.floor((t + KST) / DAY);
    daily.push({ date: new Date(t + KST).toISOString().slice(0, 10), n: byDay.get(day) || 0 });
  }

  const num = v => Number(v || 0);
  return json({
    total: num(s.total), new_today: num(s.new_today), new_7d: num(s.new_7d),
    active_7d: num(s.active_7d), active_30d: num(s.active_30d),
    suspended: num(s.suspended), admins: num(s.admins),
    users_with_data: num(d.users_with_data), data_bytes: num(d.bytes), last_sync: num(d.last_sync) || null,
    daily,
  });
}
