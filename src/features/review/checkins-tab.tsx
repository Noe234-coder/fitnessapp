import { CheckIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FormError } from '@/features/auth/form-fields'
import { useTrainerId } from '@/features/library/library-api'

import { answerKey, CHECKIN_SECTIONS, isCodedColumn } from './checkin-labels'
import { reviewState } from './checkin-status'
import { reviewErrorKey } from './review-errors'
import {
  markReviewed,
  useCheckins,
  useReviewMutation,
  type Checkin,
  type ReviewMark,
} from './review-api'
import { useShortDate } from './use-review-week'
import { QueryState } from './week-nav'

/**
 * Check-ins (spec "Check-ins"): newest first, each with every answer, the
 * notes and the message to the trainer, and his "reviewed" mark. Read only
 * otherwise (schema-v1 §5).
 */
export function CheckinsTab({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation()
  const checkins = useCheckins(athleteId)

  if (checkins.isPending || checkins.isError) {
    return (
      <QueryState
        pending={checkins.isPending}
        error={checkins.isError}
        onRetry={() => void checkins.refetch()}
      />
    )
  }
  if (checkins.data.checkins.length === 0) {
    return <p className="text-muted-foreground">{t('review.checkins.empty')}</p>
  }
  const reviewOf = new Map(
    checkins.data.reviews.map((row) => [row.weekly_checkin_id, row]),
  )
  return (
    <ul className="space-y-3">
      {checkins.data.checkins.map((checkin, index) => (
        <CheckinCard
          key={checkin.id}
          checkin={checkin}
          review={reviewOf.get(checkin.id) ?? null}
          openByDefault={index === 0}
        />
      ))}
    </ul>
  )
}

function CheckinCard({
  checkin,
  review,
  openByDefault,
}: {
  checkin: Checkin
  review: ReviewMark | null
  openByDefault: boolean
}) {
  const { t, i18n } = useTranslation()
  const trainerId = useTrainerId()
  const shortDate = useShortDate()
  const mark = useReviewMutation(markReviewed)
  const state = reviewState(checkin, review)
  const reviewedOn = review
    ? new Intl.DateTimeFormat(i18n.language, {
        day: 'numeric',
        month: 'short',
      }).format(new Date(review.reviewed_at))
    : null

  function answer(column: string): string | null {
    const value = (checkin as Record<string, unknown>)[column]
    if (value === null || value === undefined) return null
    if (isCodedColumn(column)) {
      const key = answerKey(column, value as string | number)
      return key ? t(key) : String(value)
    }
    return String(value)
  }

  return (
    <li className="rounded-lg border">
      <details open={openByDefault} className="group">
        <summary className="flex min-h-14 cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3">
          <span className="font-semibold">
            {t('review.checkins.weekOf', {
              date: shortDate(checkin.week_starts_on),
            })}
          </span>
          {state === 'new' ? (
            <Badge>{t('review.checkins.new')}</Badge>
          ) : state === 'updated' ? (
            <Badge variant="secondary">
              {t('review.checkins.updatedAfter')}
            </Badge>
          ) : (
            <Badge variant="outline">
              <CheckIcon aria-hidden />
              {t('review.checkins.reviewedOn', { date: reviewedOn })}
            </Badge>
          )}
        </summary>
        <div className="space-y-4 border-t px-4 py-3">
          {CHECKIN_SECTIONS.map((section) => (
            <section key={section.title} className="space-y-1">
              <h3 className="font-medium">{t(section.title)}</h3>
              <dl className="space-y-1 text-sm">
                {section.columns.map((column) => (
                  <div key={column} className="grid grid-cols-2 gap-2">
                    <dt className="text-muted-foreground">
                      {t(`review.checkins.questions.${column}`)}
                    </dt>
                    <dd className="whitespace-pre-line break-words">
                      {answer(column) ?? t('review.checkins.noAnswer')}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
          <section className="space-y-1">
            <h3 className="font-medium">
              {t('review.checkins.sections.message')}
            </h3>
            <p className="text-sm whitespace-pre-line break-words">
              {checkin.message_to_trainer ?? t('review.checkins.noAnswer')}
            </p>
          </section>

          {state === 'reviewed' ? (
            <p className="text-sm text-muted-foreground">
              {t('review.checkins.reviewedOn', { date: reviewedOn })}
            </p>
          ) : (
            <div className="space-y-2">
              {state === 'updated' ? (
                <p className="text-sm font-medium">
                  {t('review.checkins.updatedAfter')}
                </p>
              ) : null}
              {mark.isError ? (
                <FormError>
                  {t('review.checkins.markError', {
                    reason: t(reviewErrorKey(mark.error)),
                  })}
                </FormError>
              ) : null}
              <Button
                size="lg"
                className="h-11 w-full text-base"
                disabled={mark.isPending}
                onClick={() =>
                  mark.mutate({
                    trainerId,
                    checkinId: checkin.id,
                    athleteId: checkin.athlete_id,
                  })
                }
              >
                <CheckIcon aria-hidden />
                {t(
                  mark.isPending
                    ? 'review.checkins.marking'
                    : 'review.checkins.markReviewed',
                )}
              </Button>
            </div>
          )}
        </div>
      </details>
    </li>
  )
}
