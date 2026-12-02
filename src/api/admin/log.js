// GET /api/admin/log → 최근 관리자 작업 50건
import { json, requireAdmin } from '../../lib/auth.js';

export async function onRequestGet({ request, env }) {
  await requireAdmin(request, env);
  const { results } = await env.DB.prepare(
    'SELECT admin_email, action, target_email, at FROM admin_log ORDER BY at DESC, id DESC LIMIT 50'
  ).all();
  return json({ log: results });
}
