// 회원 자료는 휴대폰에 저장하지 않는다. 인터넷이 끊겼을 때 안내 화면만 보여준다.
self.addEventListener('install', (e) => { e.waitUntil(caches.open('offline-2').then((c) => c.add('/offline.html'))); self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/offline.html'))); });
