import { ref } from 'vue'

// The invitation to put the app on the home screen (InstallBanner.vue). Chrome, Edge and Samsung
// Internet announce they can install it with `beforeinstallprompt`; Safari on iPhone and iPad never
// does, so there the banner explains the Share menu instead. Other browsers get no banner.

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISSED_KEY = 'install-banner-dismissed'

export const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** Opened from the home screen icon, not from a browser tab. */
export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

/** Safari itself: other iPhone browsers (Chrome, Firefox…) name themselves in the user agent and can't add to the home screen in all versions. */
const isIosSafari = () => isIos() && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent)

let deferred: InstallPromptEvent | null = null

/** What the banner can offer on this device: the browser's own install button, the iPhone steps, or nothing. */
export const installOffer = ref<'prompt' | 'ios' | null>(null)

/** Closed with the ✕ once: it doesn't come back on this device. */
export const installDismissed = ref(localStorage.getItem(DISMISSED_KEY) === '1')

if (!isStandalone()) {
  if (isIosSafari()) installOffer.value = 'ios'
  // Listened to from the start: the event can come before the banner is on screen. Holding it back
  // also stops Chrome's own bar, so there is only one invitation.
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as InstallPromptEvent
    installOffer.value = 'prompt'
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    installOffer.value = null
  })
}

/** Opens the browser's install dialog (it has to follow a tap). */
export async function promptInstall() {
  if (!deferred) return
  const event = deferred
  deferred = null
  installOffer.value = null
  await event.prompt()
  // An event works once. If the answer was no, the browser may send a new one later and the banner comes back.
  await event.userChoice
}

export function dismissInstall() {
  installDismissed.value = true
  localStorage.setItem(DISMISSED_KEY, '1')
}
