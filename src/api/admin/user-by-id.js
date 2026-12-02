// PATCH  /api/admin/users/:id { action: 'suspend' | 'unsuspend' | 'make_admin' | 'remove_admin' }
// DELETE /api/admin/users/:id   → 계정·세션·동기화 기록 삭제
// 자기 자신은 정지·삭제·관리자 해제할 수 없어요 (관리자가 모두 잠기는 사고 방지).
import { HttpError, json, readJson, requireAdmin } from '../../lib/auth.js';

const ACTIONS = ['suspend', 'unsuspend', 'make_admin', 'remove_admin'];

async function loadTarget(env, id, admin) {
  const t = await env.DB.prepare('SELECT id, email, role, disabled_at FROM users WHERE id = ?').bind(String(id)).first();
  if (!t) throw new HttpError(404, 'no_user', '사용자를 찾을 수 없어요.');
  if (t.id === admin.id) throw new HttpError(400, 'self', '내 계정에는 이 작업을 할 수 없어요.');
  return t;
}
const logStmt = (env, admin, action, t) =>
  env.DB.prepare('INSERT INTO admin_log (admin_id, admin_email, action, target_id, target_email, at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(admin.id, admin.email, action, t.id, t.email, Date.now());

export async function onRequestPatch({ request, env, params }) {
  const admin = await requireAdmin(request, env);
  const { action } = await readJson(request, 1000);
  if (!ACTIONS.includes(action)) throw new HttpError(400, 'bad_action', '알 수 없는 작업이에요.');
  const t = await loadTarget(env, params.id, admin);

  const stmts = [];
  if (action === 'suspend') {
    stmts.push(env.DB.prepare('UPDATE users SET disabled_at = ? WHERE id = ?').bind(Date.now(), t.id));
    stmts.push(env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(t.id));   // 즉시 로그아웃
  } else if (action === 'unsuspend') {
    stmts.push(env.DB.prepare('UPDATE users SET disabled_at = NULL WHERE id = ?').bind(t.id));
  } else if (action === 'make_admin') {
    stmts.push(env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?").bind(t.id));
  } else {
    stmts.push(env.DB.prepare("UPDATE users SET role = 'user' WHERE id = ?").bind(t.id));
  }
  stmts.push(logStmt(env, admin, action, t));
  await env.DB.batch(stmts);

  const u = await env.DB.prepare('SELECT id, email, role, created_at, last_login, disabled_at FROM users WHERE id = ?').bind(t.id).first();
  return json({ user: u });
}

export async function onRequestDelete({ request, env, params }) {
  const admin = await requireAdmin(request, env);
  const t = await loadTarget(env, params.id, admin);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM user_data WHERE user_id = ?').bind(t.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(t.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(t.id),
    logStmt(env, admin, 'delete', t),
  ]);
  return json({ ok: true });
}
