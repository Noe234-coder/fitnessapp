import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { FormError } from '@/features/auth/form-fields'
import { outbox } from '@/features/sync/sync'
import { useOutboxEntries } from '@/features/sync/use-outbox'
import { queryView } from '@/features/training/query-view'
import { useUserId } from '@/features/training/use-training'
import { addDays } from '@/features/training/weeks'
import { rowKey } from '@/lib/offline/outbox-rules'

import {
  CHECKIN_GROUPS,
  MAX_TEXT_LENGTH,
  answersOf,
  displayAnswers,
  draftAfterSend,
  draftDiffers,
  draftPatch,
  showMissedReason,
  withAnswer,
  type AnswerField,
  type CheckinAnswers,
  type CheckinDraft,
  type Question,
  type TextField,
} from './checkin-answers'
import { answerLabelKey } from './answer-labels'
import { CheckinHistory } from './checkin-history'
import { CheckinTabs } from './checkin-tabs'
import { checkinChange } from './checkin-writes'
import {
  canGoToNextWeek,
  formatWeekRange,
  parseWeekParam,
} from './checkin-weeks'
import { ChoiceChips } from './choice-chips'
import { useCheckins } from './use-checkin'
import { useDeviceDraft } from './use-device-draft'

/**
 * The weekly check-in (spec "Check-in"): the week it is about, the
 * FORMULARIO questions as tap targets, and his earlier check-ins. A first
 * fill is a draft on the phone until "Enviar"; a sent check-in stays
 * editable and its changes go with "Guardar cambios". Works offline: the
 * draft is on the device and the sends go through the outbox.
 */
export function CheckinPage() {
  const { t, i18n } = useTranslation()
  const userId = useUserId()
  const [params, setParams] = useSearchParams()
  const now = new Date()
  const week = parseWeekParam(params.get('week'), now)
  const { query, rows } = useCheckins()
  const entries = useOutboxEntries()
  const { loaded, draft, failed, update } = useDeviceDraft<CheckinDraft>(
    userId,
    'checkin',
    week,
  )
  const [sending, setSending] = useState(false)

  const found = rows.find((row) => row.week_starts_on === week)
  const row = found ? answersOf(found) : null
  const key = rowKey('weekly_checkins', {
    athlete_id: userId,
    week_starts_on: week,
  })
  const waiting = entries.some((entry) => entry.rowKey === key)
  const shown = displayAnswers(row, draft)
  const patch = draft ? draftPatch(draft, row) : {}
  const dirty = Object.keys(patch).length > 0
  const view = queryView(query)

  const goTo = (next: string) => setParams({ week: next }, { replace: true })

  function change<F extends AnswerField>(field: F, value: CheckinAnswers[F]) {
    void update((current) => {
      const next = withAnswer(current, row, field, value)
      // A draft equal to the row is not kept (nor counted at logout). Raw
      // values: "Bien " stays while he goes on typing after "Bien".
      return draftDiffers(next, row) ? next : null
    })
  }

  async function send() {
    if (!draft || !dirty || sending) return
    const sent = draft
    setSending(true)
    try {
      await outbox.enqueue(checkinChange(userId, week, patch))
      // Answers changed while it was being stored stay as a draft.
      await update((current) => draftAfterSend(current, sent))
    } finally {
      setSending(false)
    }
  }

  let status: string
  if (!row) status = draft ? t('checkin.status.draft') : t('checkin.status.new')
  else status = waiting ? t('checkin.status.pending') : t('checkin.status.sent')

  return (
    <main className="flex flex-1 flex-col gap-5 py-6">
      <CheckinTabs />
      <h1 className="text-3xl font-semibold tracking-tight">
        {t('checkin.title')}
      </h1>

      <div className="flex items-center justify-between gap-2 rounded-lg border bg-card p-1">
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t('checkin.week.previous')}
          onClick={() => goTo(addDays(week, -7))}
        >
          <ChevronLeftIcon className="size-5" aria-hidden />
        </Button>
        <p className="min-w-0 text-center font-semibold" aria-live="polite">
          {t('checkin.week.title', {
            range: formatWeekRange(
              week,
              i18n.language,
              t('checkin.week.rangeSeparator'),
            ),
          })}
        </p>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t('checkin.week.next')}
          disabled={!canGoToNextWeek(week, now)}
          onClick={() => goTo(addDays(week, 7))}
        >
          <ChevronRightIcon className="size-5" aria-hidden />
        </Button>
      </div>

      {view === 'loading' || !loaded ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t('auth.loading')}
        </p>
      ) : (
        <>
          {view !== 'ready' ? (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
              {t('checkin.notLoaded')}
            </p>
          ) : null}

          {failed ? <FormError>{t('checkin.draftNotKept')}</FormError> : null}

          <p
            role="status"
            data-testid="checkin-status"
            className="text-sm text-muted-foreground"
          >
            {status}
            {row && dirty ? ` · ${t('checkin.status.unsaved')}` : null}
          </p>

          <form
            className="space-y-8"
            onSubmit={(event) => {
              event.preventDefault()
              void send()
            }}
          >
            {CHECKIN_GROUPS.map((group) => (
              <section key={group.id} className="space-y-5">
                <h2 className="text-xl font-semibold">
                  {t(`checkin.groups.${group.id}`)}
                </h2>
                {group.questions
                  .filter(
                    (question) =>
                      question.field !== 'diet_missed_reason' ||
                      showMissedReason(shown.diet_adherence),
                  )
                  .map((question) => (
                    <QuestionField
                      key={question.field}
                      question={question}
                      answers={shown}
                      onChange={change}
                    />
                  ))}
              </section>
            ))}

            <div className="space-y-2">
              <Button
                type="submit"
                size="lg"
                className="h-11 w-full text-base"
                disabled={!dirty || sending}
              >
                {row ? t('checkin.saveChanges') : t('checkin.send')}
              </Button>
              {row && draft ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="lg"
                  className="h-11 w-full text-base"
                  onClick={() => void update(() => null)}
                >
                  {t('checkin.discardChanges')}
                </Button>
              ) : null}
            </div>
          </form>
        </>
      )}

      <CheckinHistory
        rows={rows}
        current={week}
        onOpen={(next) => {
          goTo(next)
          window.scrollTo({ top: 0 })
        }}
      />
    </main>
  )
}

type QuestionFieldProps = {
  question: Question
  answers: CheckinAnswers
  onChange: <F extends AnswerField>(field: F, value: CheckinAnswers[F]) => void
}

function QuestionField({ question, answers, onChange }: QuestionFieldProps) {
  const { t } = useTranslation()
  const label = t(`checkin.questions.${question.field}`)
  switch (question.kind) {
    case 'choice':
      return (
        <ChoiceChips
          label={label}
          value={answers[question.field]}
          options={question.codes.map((code) => ({
            value: code,
            label: t(answerLabelKey(question.list, code)),
          }))}
          onChange={(value) => onChange(question.field, value)}
        />
      )
    case 'satiety':
      return (
        <ChoiceChips
          label={label}
          layout="list"
          value={answers.satiety}
          options={question.values.map((value) => ({
            value,
            label: `${value} · ${t(answerLabelKey('satiety', value))}`,
          }))}
          onChange={(value) => onChange('satiety', value)}
        />
      )
    case 'text':
      return (
        <TextAnswer
          label={label}
          field={question.field}
          value={answers[question.field] ?? ''}
          onChange={onChange}
        />
      )
  }
}

function TextAnswer({
  label,
  field,
  value,
  onChange,
}: {
  label: string
  field: TextField
  value: string
  onChange: QuestionFieldProps['onChange']
}) {
  const id = useId()
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Textarea
        id={id}
        value={value}
        maxLength={MAX_TEXT_LENGTH}
        rows={3}
        className="text-base"
        onChange={(event) => onChange(field, event.target.value)}
      />
    </div>
  )
}
