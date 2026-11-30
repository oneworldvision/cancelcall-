/* Shows push notifications. No page caching, so updates to the site appear immediately. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch { /* empty push */ }
  e.waitUntil(self.registration.showNotification('Cancel Call Management', { body: d.body || 'You have a new update', tag: d.tag, icon: 'icon-192.png' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => {
    const open = list.find(c => c.url.includes('dashboard.html'));
    return open ? open.focus() : self.clients.openWindow('dashboard.html');
  }));
});
