import type { Translations } from '@/lib/i18n'

import type { AnswerList } from './checkin-answers'

type Answers = Translations['checkin']['answers']

/** The i18n key of an answer's label: `checkin.answers.<list>.<code>`. */
export type AnswerLabelKey = {
  [
    L in keyof Answers
  ]: `checkin.answers.${L}.${Extract<keyof Answers[L], string>}`
}[keyof Answers]

/**
 * The label key of a code from CHECKIN_GROUPS (every code there has a label
 * in both locales: checkin-answers.test.ts checks the lists).
 */
export function answerLabelKey(
  list: AnswerList | 'satiety',
  code: string | number,
): AnswerLabelKey {
  return `checkin.answers.${list}.${code}` as AnswerLabelKey
}
