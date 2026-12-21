import { useEffect, useState } from 'react'

import { localDateString } from '@/features/training/weeks'

import { msUntilNextLocalMidnight } from './today'

/**
 * Today's local date, kept current: read again when the app comes back to
 * the foreground or gets focus, and at the next local midnight, so a screen
 * left open overnight never treats yesterday as today.
 */
export function useToday(): string {
  const [today, setToday] = useState(() => localDateString(new Date()))
  useEffect(() => {
    const refresh = () => setToday(localDateString(new Date()))
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    // A second past midnight, so the new date is surely in effect.
    const timer = window.setTimeout(
      refresh,
      msUntilNextLocalMidnight(new Date()) + 1000,
    )
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', refresh)
    }
  }, [today])
  return today
}
