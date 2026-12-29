// שומר את כל קבצי האפליקציה במכשיר, כדי שתיפתח בלי אינטרנט. כשמשנים קובץ, מעלים את המספר.
const V = 'olpan-8';
const FILES = ['./', 'index.html', 'style.css', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest', ...['worklets', 'fx', 'instruments', 'lame', 'engine', 'learn', 'ui', 'arrange', 'editors', 'app'].map(f => `js/${f}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('olpan-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
