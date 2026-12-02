// Cloudflare Worker 진입점
// - /api/* 요청만 이 코드가 처리 (wrangler.toml 의 run_worker_first)
// - 나머지(앱 화면·아이콘 등)는 public/ 정적 파일이 그대로 응답
import { HttpError, errorResponse, checkOrigin } from './lib/auth.js';
import * as signup from './api/auth/signup.js';
import * as login from './api/auth/login.js';
import * as logout from './api/auth/logout.js';
import * as me from './api/auth/me.js';
import * as data from './api/data.js';
import * as account from './api/account.js';
import * as adminStats from './api/admin/stats.js';
import * as adminUsers from './api/admin/users.js';
import * as adminUser from './api/admin/user-by-id.js';
import * as adminLog from './api/admin/log.js';

const ROUTES = [
  ['/api/auth/signup', signup],
  ['/api/auth/login', login],
  ['/api/auth/logout', logout],
  ['/api/auth/me', me],
  ['/api/data', data],
  ['/api/account', account],
  ['/api/admin/stats', adminStats],
  ['/api/admin/users', adminUsers],
  [/^\/api\/admin\/users\/([^/]+)$/, adminUser, ['id']],
  ['/api/admin/log', adminLog],
];

function match(pathname) {
  for (const [pattern, mod, names] of ROUTES) {
    if (typeof pattern === 'string') { if (pattern === pathname) return { mod, params: {} }; continue; }
    const m = pathname.match(pattern);
    if (m) return { mod, params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

async function handleApi(request, env, ctx) {
  try {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) checkOrigin(request);
    const route = match(new URL(request.url).pathname);
    if (!route) return errorResponse(404, 'not_found', '없는 API예요.');
    const name = 'onRequest' + request.method[0] + request.method.slice(1).toLowerCase();
    const handler = route.mod[name];
    if (!handler) return errorResponse(405, 'method_not_allowed', '지원하지 않는 요청 방식이에요.');
    if (!env.DB) return errorResponse(500, 'no_db', '데이터베이스(DB) 연결이 설정되지 않았어요. wrangler.toml 의 database_id 를 확인해 주세요.');
    return await handler({ request, env, params: route.params, waitUntil: p => ctx.waitUntil(p) });
  } catch (e) {
    if (e instanceof HttpError) return errorResponse(e.status, e.code, e.message);
    console.error(e);
    return errorResponse(500, 'server_error', '서버 오류가 발생했어요.');
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, env, ctx);
    return env.ASSETS.fetch(request);
  },
};
