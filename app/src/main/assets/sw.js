// mastereng-pwa-v53 Service Worker Stale-While-Revalidate + Offline App Shell
const CACHE_NAME = 'mastereng-pwa-v53';
const OFFLINE_FALLBACK_URL = './offline.html';
const CORE_ASSETS = [
  './',
  './index.html',
  './offline.html',
  './delete-account.html',
  './privacy.html',
  './terms.html',
  './master_data.js',
  './css/style.css',
  './css/styles.css',
  './css/pet_profile.css',
  './css/soccer_tactics.css',
  './css/culinary_studio.css',
  './tailwind.js',
  './three.min.js',
  './js/config.js',
  './js/app.js',
  './js/world3d.js',
  './js/world3d_nature_space.js',
  './js/world3d_dating_hotel.js',
  './js/world3d_market_rest.js',
  './js/world3d_dictionaries.js',
  './js/karaoke.js',
  './js/jest_game.js',
  './js/social_chat.js',
  './js/pdf-generator.js',
  './js/pet_minigames_2d.js',
  './js/pet_engine_2d.js',
  './js/pet_sanctuary.js',
  './js/profile_social.js',
  './js/onboarding_tour.js',
  './js/bubble_translator_portal.js',
  './js/soccer_tactics_3d.js',
  './js/asset_download_manager.js',
  './js/culinary_databank.js',
  './js/culinary_studio_2d.js',
  './images/app_hero_logo.svg',
  './images/app_hero_logo.jpg',
  './images/ai_tutor_mascot.svg',
  './images/portal_learning_path.svg',
  './images/portal_stories.svg',
  './images/portal_music.svg',
  './images/portal_worldtour.svg',
  './manifest.json',
  './data/dictionary.json',
  './icon.png',
  './icon-512.png'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(CORE_ASSETS.map((url) => cache.add(url).catch(() => null)))
    )
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith('http')) return;

  // Excluir llamadas de API backend y paquetes 3D pesados
  if (e.request.url.includes('/api/') || e.request.url.includes('.glb')) {
    return;
  }

  // Navegación principal (HTML): Network-First con fallback garantizado a App Shell / offline.html (Cero ERR_INTERNET_DISCONNECTED)
  if (e.request.mode === 'navigate' || (e.request.headers.get('accept') || '').includes('text/html')) {
    e.respondWith(
      fetch(e.request)
        .then((netRes) => {
          if (netRes && netRes.ok) {
            const clone = netRes.clone();
            caches.open(CACHE_NAME).then((c) => c.put(e.request, clone));
          }
          return netRes;
        })
        .catch(async () => {
          const exactMatch = await caches.match(e.request);
          if (exactMatch) return exactMatch;
          const appShell = await caches.match('./index.html');
          if (appShell) return appShell;
          const offlinePage = await caches.match(OFFLINE_FALLBACK_URL);
          if (offlinePage) return offlinePage;
          return new Response('<!DOCTYPE html><html lang="es"><meta charset="UTF-8"><title>MasterENG Offline</title><body style="background:#0E1015;color:#F8FAFC;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center"><div><h2>MasterENG — Sin Conexión</h2><p>Recarga cuando recuperes tu conexión a internet.</p></div></body></html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
          });
        })
    );
    return;
  }

  // Activos estáticos (JS, CSS, imágenes, fuentes): Cache-First / Stale-While-Revalidate para arranque instantáneo
  e.respondWith(
    caches.match(e.request).then((cached) => {
      const networkFetch = fetch(e.request)
        .then((netRes) => {
          if (netRes && netRes.ok && (netRes.type === 'basic' || netRes.type === 'cors')) {
            const clone = netRes.clone();
            caches.open(CACHE_NAME).then((c) => c.put(e.request, clone));
          }
          return netRes;
        })
        .catch(async () => {
          if (cached) return cached;
          if (e.request.destination === 'image') {
            const fallbackImg = await caches.match('./images/app_hero_logo.svg');
            if (fallbackImg) return fallbackImg;
          }
          if (e.request.destination === 'style' || e.request.destination === 'script' || e.request.destination === 'font') {
            return new Response('', { status: 200, headers: { 'Content-Type': e.request.destination === 'style' ? 'text/css' : 'text/plain' } });
          }
          if (e.request.destination === 'audio' || e.request.url.endsWith('.wav') || e.request.url.endsWith('.mp3')) {
            return new Response('', { status: 404 });
          }
          return (await caches.match(OFFLINE_FALLBACK_URL)) || new Response('', { status: 503 });
        });
      return cached || networkFetch;
    })
  );
});
