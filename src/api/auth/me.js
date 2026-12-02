// GET /api/auth/me  → 로그인 상태 확인
import { json, getUser } from '../../lib/auth.js';

export async function onRequestGet({ request, env }) {
  const u = await getUser(request, env);
  if (!u) return json({ user: null }, 401);
  return json({ user: { id: u.id, email: u.email, role: u.role, created_at: u.created_at } });
}
