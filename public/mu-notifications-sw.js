self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

const allowed = ['/mobil', '/admin', '/manager', '/staff', '/trace', '/trace?panel=depo', '/academy', '/academy/practice'];
const pictures = ['/notifications/mu-welcome.png', '/notifications/mu-tip.png'];
const safeTarget = value => allowed.includes(value) ? value : '/mobil';

// MU's notification: logo and mascot icon, a monochrome badge for Android's status bar, and on Android a picture and up to two buttons.
// iPhone shows the title and text with the app icon.
self.addEventListener('push', event => {
  let data;
  try { data = event.data?.json(); } catch { return; }
  if (!data || typeof data.title !== 'string' || typeof data.body !== 'string') return;
  const actions = Array.isArray(data.actions) ? data.actions.filter(item => item && typeof item.action === 'string' && typeof item.title === 'string').slice(0, 2) : [];
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body,
    icon: '/notifications/mu-icon.png',
    badge: '/notifications/mu-badge.png',
    image: pictures.includes(data.image) ? data.image : undefined,
    tag: data.tag,
    renotify: data.tag === 'mu-welcome',
    vibrate: [80, 40, 80, 40, 160],
    actions: actions.map(({ action, title }) => ({ action, title })),
    data: { target: safeTarget(data.target), actions: Object.fromEntries(actions.map(item => [item.action, safeTarget(item.target)])) },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = (event.action && data.actions?.[event.action]) || data.target;
  const url = new URL(safeTarget(target), self.location.origin).href;
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const alreadyOpen = clients.find(client => client.url === url);
    if (alreadyOpen) await alreadyOpen.focus();
    else await self.clients.openWindow(url);
  })());
});
