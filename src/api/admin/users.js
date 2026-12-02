// GET /api/admin/users?q=검색어&sort=joined|login&status=all|active|suspended|admin&page=1
// 사용자 목록 (20명씩). 기록 내용 대신 습관·일정 개수와 크기만 보여줘요.
import { json, requireAdmin } from '../../lib/auth.js';

const PAGE = 20;

export async function onRequestGet({ request, env }) {
  await requireAdmin(request, env);
  const p = new URL(request.url).searchParams;
  const q = (p.get('q') || '').trim().toLowerCase().slice(0, 100);
  const sort = p.get('sort') === 'login' ? 'COALESCE(u.last_login, 0) DESC' : 'u.created_at DESC';
  const status = p.get('status') || 'all';
  const page = Math.max(1, Math.min(10000, parseInt(p.get('page'), 10) || 1));

  const where = [], args = [];
  if (q) { where.push("u.email LIKE ? ESCAPE '\\'"); args.push('%' + q.replace(/[\\%_]/g, m => '\\' + m) + '%'); }
  if (status === 'active') where.push('u.disabled_at IS NULL');
  if (status === 'suspended') where.push('u.disabled_at IS NOT NULL');
  if (status === 'admin') where.push("u.role = 'admin'");
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';

  const total = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM users u ${w}`).bind(...args).first()).n;
  const results = (await env.DB.prepare(`
    SELECT u.id, u.email, u.role, u.created_at, u.last_login, u.disabled_at,
           d.version AS data_version, d.updated_at AS synced_at, LENGTH(d.data) AS data_bytes,
           json_array_length(d.data, '$.habits') AS habits,
           json_array_length(d.data, '$.events') AS events
      FROM users u LEFT JOIN user_data d ON d.user_id = u.id
      ${w} ORDER BY ${sort} LIMIT ? OFFSET ?`).bind(...args, PAGE, (page - 1) * PAGE).all()).results;

  return json({ total, page, pages: Math.max(1, Math.ceil(total / PAGE)), users: results });
}
