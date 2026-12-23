import { useEffect } from 'react'

/**
 * Keeps the phone's screen on while `active` (Screen Wake Lock). The browser
 * drops the lock whenever the app is hidden, so it is asked for again on
 * return. Browsers without it, or a refusal (battery saver), change nothing.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let stopped = false

    async function request() {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (stopped) void next.release()
        else lock = next
      } catch {
        // Refused: the screen turns off as usual.
      }
    }
    const onVisibility = () => void request()

    void request()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', onVisibility)
      void lock?.release()
    }
  }, [active])
}
