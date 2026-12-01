// 어따썼니 푸시 알림 서비스 워커 (캐시는 하지 않음 — 화면은 항상 서버에서 새로 받음)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { notification: { body: e.data && e.data.text() } }; }
  const n = d.notification || {}, x = d.data || {};
  const title = n.title || x.title || '어따썼니';
  const body = n.body || x.body || '';
  e.waitUntil(self.registration.showNotification(title, {
    body, icon: 'icon-512.png', badge: 'icon-512.png', tag: x.tag || undefined, data: { url: x.url || './' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.startsWith(self.registration.scope)) return c.focus();
    return self.clients.openWindow(url);
  }));
});
