/** Notifications from the browser. There is no server, so they only come while Crumbs is open. */
export const canNotify = () => 'Notification' in window && 'serviceWorker' in navigator
export const askToNotify = async () => canNotify() && (Notification.permission === 'granted' || await Notification.requestPermission() === 'granted')
export async function showNotification(title: string, body: string, tag: string, href: string) {
  if (!canNotify() || Notification.permission !== 'granted') return false
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration) return false
  await registration.showNotification(title, { body, tag, data: { href }, icon: 'icons/icon-192.png' })
  return true
}
export function followNotifications(open: (href: string) => void) {
  if (!('serviceWorker' in navigator)) return () => undefined
  const listen = (event: MessageEvent) => { if (typeof event.data?.crumbsOpen === 'string') open(event.data.crumbsOpen) }
  navigator.serviceWorker.addEventListener('message', listen)
  return () => navigator.serviceWorker.removeEventListener('message', listen)
}
