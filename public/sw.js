// 습관 트래커 서비스 워커 — 앱 파일을 캐시해 오프라인에서도 열리게 함
const CACHE = 'habit-tracker-v10';
const ASSETS = [
  './', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 캐시 우선 + 백그라운드 갱신(stale-while-revalidate). 오프라인이면 캐시로 응답.
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  // 다른 사이트 요청과 로그인·동기화 API(/api/)는 항상 네트워크로
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    // 앱 화면(/, /index.html)으로의 이동은 항상 './' 한 곳에 저장 — 호스팅이 /index.html → / 로 리다이렉트해도 안전
    // 그 밖의 페이지(/admin 등)는 네트워크 우선, 오프라인이면 앱 화면으로
    const isApp = url.pathname === '/' || url.pathname === '/index.html';
    if (req.mode === 'navigate' && !isApp) return fetch(req).catch(() => cache.match('./'));
    const key = req.mode === 'navigate' ? './' : req;
    const cached = await cache.match(key, { ignoreSearch: true });
    const fresh = fetch(req.mode === 'navigate' ? './' : req).then(res => {
      if (res.ok && !res.redirected) cache.put(key, res.clone());
      return res;
    }).catch(() => cached);
    return cached || fresh;
  }));
});

// 알림을 누르면 열려 있는 앱으로 이동(없으면 새로 열기)
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
