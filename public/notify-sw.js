// Opens the right screen when a Crumbs notification is tapped.
self.addEventListener('notificationclick', event => {
  event.notification.close()
  const hash = event.notification.data?.href
  if (!hash) return
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async pages => {
    const page = pages.find(item => item.url.startsWith(self.registration.scope))
    if (!page) return self.clients.openWindow(`${self.registration.scope}#${hash}`)
    page.postMessage({ crumbsOpen: hash })
    return page.focus()
  }))
})
