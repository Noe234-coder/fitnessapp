import { describe, expect, it } from 'vitest'

import en from '@/locales/en/common.json'
import es from '@/locales/es/common.json'

import {
  CHECKIN_GROUPS,
  EMPTY_ANSWERS,
  answersOf,
  displayAnswers,
  draftAfterSend,
  draftDiffers,
  draftPatch,
  hasAnswers,
  normalizeText,
  showMissedReason,
  summaryFields,
  withAnswer,
  type CheckinAnswers,
  type CheckinDraft,
} from './checkin-answers'

const row = (fields: Partial<CheckinAnswers>): CheckinAnswers => ({
  ...EMPTY_ANSWERS,
  ...fields,
})

describe('the questions', () => {
  it('follow the FORMULARIO order, grouped, with every answer column once', () => {
    expect(CHECKIN_GROUPS.map((group) => group.id)).toEqual([
      'training',
      'nutrition',
      'rest',
      'message',
    ])
    const fields = CHECKIN_GROUPS.flatMap((group) =>
      group.questions.map((question) => question.field),
    )
    expect(fields).toEqual([
      'training_adherence',
      'recovery',
      'can_progress',
      'energy',
      'motivation',
      'training_notes',
      'diet_adherence',
      'satiety',
      'diet_satisfaction',
      'diet_notes',
      'diet_missed_reason',
      'sleep_quality',
      'message_to_trainer',
    ])
    expect(Object.keys(EMPTY_ANSWERS).sort()).toEqual([...fields].sort())
  })

  it('use the codes of schema-v1 §4, best first', () => {
    const codes = Object.fromEntries(
      CHECKIN_GROUPS.flatMap((group) => group.questions).map((question) => [
        question.field,
        question.kind === 'choice' ? question.codes : null,
      ]),
    )
    expect(codes.training_adherence).toEqual(['100', 'gt_80', 'gt_50', 'lt_50'])
    expect(codes.diet_adherence).toEqual(['100', 'gt_80', 'gt_50', 'lt_50'])
    expect(codes.recovery).toEqual([
      'very_good',
      'good',
      'slight_soreness',
      'heavy_soreness',
    ])
    expect(codes.can_progress).toEqual(['yes_most', 'yes_some', 'few', 'none'])
    for (const field of ['energy', 'motivation', 'diet_satisfaction']) {
      expect(codes[field]).toEqual(['very_high', 'high', 'medium', 'low'])
    }
    expect(codes.sleep_quality).toEqual(['excellent', 'good', 'fair', 'poor'])
  })
})

describe('the labels', () => {
  it('exist for every code, the questions and the groups, in es and en', () => {
    for (const locale of [es, en]) {
      const answers: Record<string, Record<string, string>> = locale.checkin
        .answers
      const questions: Record<string, string> = locale.checkin.questions
      const groups: Record<string, string> = locale.checkin.groups
      for (const group of CHECKIN_GROUPS) {
        expect(groups[group.id]).toBeTruthy()
        for (const question of group.questions) {
          expect(questions[question.field]).toBeTruthy()
          if (question.kind === 'choice') {
            for (const code of question.codes) {
              expect(answers[question.list]?.[code]).toBeTruthy()
            }
          }
          if (question.kind === 'satiety') {
            for (const value of question.values) {
              expect(answers.satiety?.[String(value)]).toBeTruthy()
            }
          }
        }
      }
    }
  })
})

describe('normalizeText', () => {
  it('trims, and an empty text is null', () => {
    expect(normalizeText('  hola  ')).toBe('hola')
    expect(normalizeText('   \n ')).toBeNull()
    expect(normalizeText('')).toBeNull()
    expect(normalizeText(null)).toBeNull()
  })

  it('keeps at most 2000 characters', () => {
    expect(normalizeText('a'.repeat(2001))).toHaveLength(2000)
  })
})

describe('showMissedReason', () => {
  it('shows "why not" only below 100% diet adherence', () => {
    expect(showMissedReason(null)).toBe(false)
    expect(showMissedReason('100')).toBe(false)
    expect(showMissedReason('gt_80')).toBe(true)
    expect(showMissedReason('lt_50')).toBe(true)
  })
})

describe('draftPatch, first send', () => {
  const draft = (answers: Partial<CheckinAnswers>): CheckinDraft => ({
    startedFrom: 'new',
    answers,
  })

  it('sends the answered fields only, texts trimmed', () => {
    expect(
      draftPatch(
        draft({
          energy: 'high',
          satiety: 3,
          training_notes: '  bien ',
          diet_notes: '   ',
          motivation: null,
        }),
        null,
      ),
    ).toEqual({ energy: 'high', satiety: 3, training_notes: 'bien' })
  })

  it('an answer cleared before any row exists is not kept, so a row arriving later is not erased', () => {
    let d = withAnswer(null, null, 'energy', 'high')
    d = withAnswer(d, null, 'motivation', 'high')
    d = withAnswer(d, null, 'motivation', null)
    d = withAnswer(d, null, 'training_notes', 'x')
    d = withAnswer(d, null, 'training_notes', '')
    expect(d.answers).toEqual({ energy: 'high' })
    const other = row({ energy: 'low', recovery: 'good', motivation: 'high' })
    expect(draftPatch(d, other)).toEqual({ energy: 'high' })
  })

  it('drops the missed reason when the diet adherence is 100% or unanswered', () => {
    expect(
      draftPatch(
        draft({ diet_adherence: '100', diet_missed_reason: 'viaje' }),
        null,
      ),
    ).toEqual({ diet_adherence: '100' })
    expect(draftPatch(draft({ diet_missed_reason: 'viaje' }), null)).toEqual({})
    expect(
      draftPatch(
        draft({ diet_adherence: 'gt_80', diet_missed_reason: 'viaje' }),
        null,
      ),
    ).toEqual({ diet_adherence: 'gt_80', diet_missed_reason: 'viaje' })
  })
})

describe('draftPatch, edits of a sent check-in', () => {
  const sent = row({
    energy: 'high',
    recovery: 'good',
    diet_adherence: 'gt_80',
    diet_missed_reason: 'cena fuera',
    training_notes: 'bien',
  })
  const draft = (answers: Partial<CheckinAnswers>): CheckinDraft => ({
    startedFrom: 'sent',
    answers,
  })

  it('sends the changed fields only, a cleared answer as null', () => {
    expect(
      draftPatch(
        draft({ energy: 'low', recovery: null, training_notes: ' bien ' }),
        sent,
      ),
    ).toEqual({ energy: 'low', recovery: null })
  })

  it('is empty when nothing differs from the row', () => {
    expect(draftPatch(draft({ energy: 'high' }), sent)).toEqual({})
  })

  it('clears a missed reason hidden by a 100% adherence', () => {
    expect(draftPatch(draft({ diet_adherence: '100' }), sent)).toEqual({
      diet_adherence: '100',
      diet_missed_reason: null,
    })
  })
})

describe("draftPatch, a new draft once another device's row arrived", () => {
  const other = row({
    energy: 'low',
    diet_adherence: 'gt_80',
    diet_missed_reason: 'viaje',
  })

  it('follows the sent rule: an answer cleared after seeing the row is sent as null', () => {
    let d = withAnswer(null, null, 'satiety', 3)
    d = withAnswer(d, other, 'energy', null)
    expect(draftPatch(d, other)).toEqual({ satiety: 3, energy: null })
  })

  it("a 100% diet adherence clears the row's missed reason", () => {
    const d = withAnswer(null, null, 'diet_adherence', '100')
    expect(draftPatch(d, other)).toEqual({
      diet_adherence: '100',
      diet_missed_reason: null,
    })
  })
})

describe('draftDiffers', () => {
  it('keeps a trailing space typed into a sent note (the raw text differs)', () => {
    const sent = row({ training_notes: 'Bien' })
    const d = withAnswer(null, sent, 'training_notes', 'Bien ')
    expect(draftDiffers(d, sent)).toBe(true)
    expect(draftPatch(d, sent)).toEqual({})
    const more = withAnswer(d, sent, 'training_notes', 'Bien y')
    expect(draftPatch(more, sent)).toEqual({ training_notes: 'Bien y' })
  })

  it('is false when every touched value equals the row, or nothing is touched', () => {
    const sent = row({ energy: 'high', training_notes: 'Bien' })
    expect(
      draftDiffers(
        {
          startedFrom: 'sent',
          answers: { energy: 'high', training_notes: 'Bien' },
        },
        sent,
      ),
    ).toBe(false)
    expect(draftDiffers({ startedFrom: 'new', answers: {} }, null)).toBe(false)
    expect(
      draftDiffers({ startedFrom: 'new', answers: { diet_notes: ' ' } }, null),
    ).toBe(true)
  })
})

describe('displayAnswers and withAnswer', () => {
  it('shows the row with the draft on top', () => {
    const shown = displayAnswers(row({ energy: 'high', recovery: 'good' }), {
      startedFrom: 'sent',
      answers: { energy: 'low', training_notes: 'texto ' },
    })
    expect(shown).toEqual(
      row({ energy: 'low', recovery: 'good', training_notes: 'texto ' }),
    )
  })

  it('a new draft hides nothing a row from another device answered', () => {
    expect(
      displayAnswers(row({ recovery: 'good' }), {
        startedFrom: 'new',
        answers: { energy: 'low' },
      }),
    ).toEqual(row({ recovery: 'good', energy: 'low' }))
  })

  it('starts a draft from the row it edits', () => {
    expect(withAnswer(null, null, 'energy', 'high')).toEqual({
      startedFrom: 'new',
      answers: { energy: 'high' },
    })
    expect(withAnswer(null, row({}), 'energy', 'high')).toEqual({
      startedFrom: 'sent',
      answers: { energy: 'high' },
    })
    expect(
      withAnswer(
        { startedFrom: 'new', answers: { energy: 'high' } },
        row({}),
        'satiety',
        2,
      ),
    ).toEqual({ startedFrom: 'new', answers: { energy: 'high', satiety: 2 } })
  })
})

describe('answersOf, hasAnswers, summaryFields', () => {
  it('reads the answer columns of a row', () => {
    expect(
      answersOf({
        ...row({ energy: 'high' }),
        id: 'x',
        athlete_id: 'a',
        week_starts_on: '2026-12-07',
      } as CheckinAnswers),
    ).toEqual(row({ energy: 'high' }))
  })

  it('hasAnswers is false for nothing but blanks', () => {
    expect(hasAnswers({})).toBe(false)
    expect(hasAnswers({ training_notes: '  ', energy: null })).toBe(false)
    expect(hasAnswers({ satiety: 1 })).toBe(true)
  })

  it('summarises adherence, energy and sleep when answered', () => {
    expect(
      summaryFields(
        row({ training_adherence: '100', energy: 'high', sleep_quality: null }),
      ),
    ).toEqual([
      { field: 'training_adherence', value: '100' },
      { field: 'energy', value: 'high' },
    ])
  })
})

describe('draftAfterSend', () => {
  const sent: CheckinDraft = {
    startedFrom: 'new',
    answers: { energy: 'high', training_notes: 'Bien' },
  }

  it('nothing changed while sending: the draft goes', () => {
    expect(draftAfterSend(sent, sent)).toBeNull()
    expect(draftAfterSend(null, sent)).toBeNull()
  })

  it('keeps only the edits made while the send was being stored', () => {
    const current: CheckinDraft = {
      startedFrom: 'new',
      answers: { energy: 'high', training_notes: 'Bien y', satiety: 2 },
    }
    expect(draftAfterSend(current, sent)).toEqual({
      startedFrom: 'new',
      answers: { training_notes: 'Bien y', satiety: 2 },
    })
  })
})
