const CACHE_NAME = 'news-scraper-v10';
const ASSETS = [
    '/',
    '/index.html',
    '/style.css',
    '/app.js',
    '/profile.html',
    '/profile.css',
    '/profile.js',
    '/icon-192.png',
    '/icon-512.png'
];

// Install Event - Cache assets
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            console.log('SW: Caching assets');
            return cache.addAll(ASSETS);
        })
    );
    self.skipWaiting();
});

// Activate Event - Clean old caches
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
            );
        })
    );
    self.clients.claim();
});

// Fetch Event - Serve from Cache or Network
self.addEventListener('fetch', (event) => {
    // Only cache GET requests (don't cache POST /api/scrape)
    if (event.request.method !== 'GET') return;

    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            // Return cached response if found
            if (cachedResponse) return cachedResponse;

            // Otherwise fetch from network
            return fetch(event.request).catch(() => {
                // If offline and request is for page, return offline fallback (or index)
                if (event.request.mode === 'navigate') {
                    return caches.match('/index.html');
                }
            });
        })
    );
});
