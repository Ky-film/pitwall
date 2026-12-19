// AI 허브 웹앱 서비스 워커 — 안드로이드에서 '앱 설치'가 뜨게 하려는 최소한의 것.
// 숫자는 늘 새로 읽어야 하므로 아무것도 저장(캐시)하지 않고 그대로 네트워크로 보낸다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
