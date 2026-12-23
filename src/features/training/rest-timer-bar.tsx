import { MinusIcon, PlusIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import {
  formatClock,
  MAX_RUNNING_S,
  readTimer,
  REST_STEP_S,
  secondsLeft,
  stepDuration,
  writeTimer,
  type RestTimer,
} from './rest-timer'

/** How long "rest over" stays before the bar goes back to idle. */
const OVER_MS = 30_000
const EXTEND_S = 30

/**
 * The rest timer, fixed at the bottom of the workout screen in the place of
 * the athlete's bottom bar (same height, see AthleteShell). Idle: choose the
 * time and start. Running: the time left, +30 s, stop. Over: says so for a
 * while, with a button to start the next rest.
 */
export function RestTimerBar() {
  const { t } = useTranslation()
  const [timer, setTimer] = useState(() =>
    readTimer(window.localStorage, Date.now()),
  )
  const [now, setNow] = useState(() => Date.now())
  const [over, setOver] = useState(false)

  const { durationS, endsAt } = timer
  const left = endsAt === null ? 0 : secondsLeft(endsAt, now)

  function update(next: RestTimer) {
    setTimer(next)
    writeTimer(window.localStorage, next)
  }

  function start() {
    const current = Date.now()
    setOver(false)
    setNow(current)
    update({ durationS, endsAt: current + durationS * 1000 })
  }

  useEffect(() => {
    if (endsAt === null) return
    const tick = () => {
      const current = Date.now()
      setNow(current)
      if (secondsLeft(endsAt, current) > 0) return
      const idle = { durationS, endsAt: null }
      setTimer(idle)
      writeTimer(window.localStorage, idle)
      setOver(true)
      // Not on iPhone, and refused by some browsers: the bar shows it too.
      navigator.vibrate?.([200, 100, 200])
    }
    const interval = setInterval(tick, 250)
    return () => clearInterval(interval)
  }, [endsAt, durationS])

  useEffect(() => {
    if (!over) return
    const timeout = setTimeout(() => setOver(false), OVER_MS)
    return () => clearTimeout(timeout)
  }, [over])

  return (
    <section
      aria-label={t('training.rest.label')}
      className={cn(
        'fixed inset-x-0 bottom-0 z-20 border-t pb-[env(safe-area-inset-bottom)]',
        over ? 'bg-highlight text-highlight-foreground' : 'bg-card',
      )}
    >
      {endsAt !== null ? (
        <div
          aria-hidden
          className="absolute -top-px left-0 h-1 bg-primary transition-[width] duration-300 ease-linear motion-reduce:transition-none"
          style={{ width: `${Math.min(100, (left / durationS) * 100)}%` }}
        />
      ) : null}
      <div className="mx-auto flex h-16 max-w-md items-center gap-2 px-4">
        {/* Announced once at the end, not every second. */}
        <p role="status" className={over ? 'flex-1 font-semibold' : 'sr-only'}>
          {over ? t('training.rest.over') : ''}
        </p>
        {endsAt !== null ? (
          <>
            <Clock seconds={left} />
            <Button
              variant="outline"
              className="h-11 px-4 text-base"
              aria-label={t('training.rest.extendLabel')}
              disabled={left + EXTEND_S > MAX_RUNNING_S}
              onClick={() =>
                update({ durationS, endsAt: endsAt + EXTEND_S * 1000 })
              }
            >
              {t('training.rest.extend')}
            </Button>
            <Button
              variant="outline"
              className="h-11 flex-1 text-base"
              onClick={() => update({ durationS, endsAt: null })}
            >
              {t('training.rest.stop')}
            </Button>
          </>
        ) : (
          <>
            {over ? null : (
              <>
                <StepButton
                  label={t('training.rest.less')}
                  onClick={() =>
                    update({
                      durationS: stepDuration(durationS, -REST_STEP_S),
                      endsAt: null,
                    })
                  }
                >
                  <MinusIcon className="size-5" aria-hidden />
                </StepButton>
                <Clock seconds={durationS} />
                <StepButton
                  label={t('training.rest.more')}
                  onClick={() =>
                    update({
                      durationS: stepDuration(durationS, REST_STEP_S),
                      endsAt: null,
                    })
                  }
                >
                  <PlusIcon className="size-5" aria-hidden />
                </StepButton>
              </>
            )}
            <Button
              className={cn(
                'h-11 text-base font-semibold',
                over ? 'px-5' : 'flex-1',
              )}
              onClick={start}
            >
              {t('training.rest.start')}
            </Button>
          </>
        )}
      </div>
    </section>
  )
}

function Clock({ seconds }: { seconds: number }) {
  return (
    <p className="min-w-18 text-center text-2xl font-semibold tabular-nums">
      {formatClock(seconds)}
    </p>
  )
}

function StepButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-11 text-muted-foreground"
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}
