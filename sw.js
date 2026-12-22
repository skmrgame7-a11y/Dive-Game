const VERSION = '0.4.2';
const SCOPE = self.registration.scope;
const PREFIX = 'diveiigame-shell::' + SCOPE + '::';
const SHELL = PREFIX + VERSION;
const ICONS = 'diveiigame-icons::' + SCOPE;
const url = path => new URL(path, SCOPE).href;
const HOME = url('index.html');
const FILES = ['index.html', 'manifest.webmanifest', 'version.json', 'assets/logo.png', 'assets/icon-180.png', 'assets/icon-192.png', 'assets/icon-512.png'].map(url);
const GAME_ICONS = new Set(['infinity-incremental/icon-192.png','pinball/icon-192.png','solitaire/icon.png','book-sort/icon.png','sudoku/icon.png','solitaire-frontier/icon-192.png'].map(p => new URL(p, 'https://skmrgame7-a11y.github.io/').href));
function storePage(value) {
  if (!value) return false;
  const u = new URL(value);
  return u.origin === new URL(SCOPE).origin && (u.pathname === new URL(SCOPE).pathname || u.pathname === new URL(HOME).pathname);
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    try {
      // Download the complete release before activating it. No partial shell.
      const entries = await Promise.all(FILES.map(async address => {
        const response = await fetch(new Request(address, {cache:'reload'}));
        if (!response.ok) throw new Error('Missing '+address);
        if (address === HOME && !(await response.clone().text()).includes('name="diveiigame-version" content="'+VERSION+'"')) throw new Error('HTML release mismatch');
        if (address === url('version.json') && (await response.clone().json()).version !== VERSION) throw new Error('Version mismatch');
        await response.clone().arrayBuffer(); return [address,response];
      }));
      await Promise.all(entries.map(([address,response])=>cache.put(address,response)));
    } catch (error) { await caches.delete(SHELL); throw error; }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter(k=>k.startsWith(PREFIX)&&k!==SHELL).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
async function shellResponse(address,request) {
  const cache=await caches.open(SHELL);
  return (await cache.match(address)) || fetch(request);
}
async function iconResponse(event) {
  const request=event.request;
  const client=event.clientId ? await self.clients.get(event.clientId) : null;
  if (!client || !storePage(client.url)) return fetch(request);
  const cache=await caches.open(ICONS);
  // Prefer fresh artwork, fall back to the last successfully loaded image.
  try {
    const response=await fetch(request,{cache:'no-cache'});
    if (response.ok || response.type==='opaque') {
      try { await cache.put(request,response.clone()); } catch (_) {}
      return response;
    }
    return (await cache.match(request)) || response;
  } catch (error) {
    const saved=await cache.match(request);
    if (saved) return saved;
    throw error;
  }
}
self.addEventListener('fetch', event=>{
  const request=event.request;
  if (request.method!=='GET') return;
  if (request.mode==='navigate') {
    // Never substitute the store shell for a game's navigation.
    if (storePage(request.url)) event.respondWith(shellResponse(HOME,request));
    return;
  }
  if (GAME_ICONS.has(request.url)) {event.respondWith(iconResponse(event)); return;}
  if (FILES.includes(request.url)) event.respondWith((async()=>{
    const client=event.clientId ? await self.clients.get(event.clientId) : null;
    if (client && !storePage(client.url)) return fetch(request);
    return shellResponse(request.url,request);
  })());
});
