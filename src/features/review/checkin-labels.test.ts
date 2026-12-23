import { describe, expect, it } from 'vitest'

import es from '@/locales/es/common.json'

import { answerKey, CHECKIN_SECTIONS } from './checkin-labels'

function lookup(key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      es,
    )
}

describe('answerKey', () => {
  it('maps every code of the check constraints to an existing label', () => {
    const codes: Record<string, (string | number)[]> = {
      training_adherence: ['100', 'gt_80', 'gt_50', 'lt_50'],
      diet_adherence: ['100', 'gt_80', 'gt_50', 'lt_50'],
      recovery: ['very_good', 'good', 'slight_soreness', 'heavy_soreness'],
      can_progress: ['yes_most', 'yes_some', 'few', 'none'],
      energy: ['very_high', 'high', 'medium', 'low'],
      motivation: ['very_high', 'high', 'medium', 'low'],
      diet_satisfaction: ['very_high', 'high', 'medium', 'low'],
      sleep_quality: ['excellent', 'good', 'fair', 'poor'],
      satiety: [1, 2, 3, 4, 5],
    }
    for (const [column, values] of Object.entries(codes)) {
      for (const value of values) {
        const key = answerKey(column as never, value)
        expect(key, `${column} ${value}`).not.toBeNull()
        expect(typeof lookup(key ?? '')).toBe('string')
      }
    }
  })

  it('is null for an unknown code or an empty answer', () => {
    expect(answerKey('recovery', 'great')).toBeNull()
    expect(answerKey('satiety', 6)).toBeNull()
    expect(answerKey('energy', null)).toBeNull()
  })

  it('lists every question with a label', () => {
    for (const section of CHECKIN_SECTIONS) {
      expect(typeof lookup(section.title)).toBe('string')
      for (const column of section.columns) {
        expect(typeof lookup(`review.checkins.questions.${column}`)).toBe(
          'string',
        )
      }
    }
  })
})
