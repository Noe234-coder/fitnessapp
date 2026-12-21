import i18next from 'i18next'
import { describe, expect, it } from 'vitest'

import en from '@/locales/en/common.json'
import es from '@/locales/es/common.json'

import { contextLabel, formatShortDate } from './context-label'

const i18n = i18next.createInstance()
await i18n.init({
  lng: 'es',
  resources: { es: { common: es }, en: { common: en } },
  defaultNS: 'common',
})

const deps = {
  t: i18n.t.bind(i18n),
  dayName: (id: string) => (id === 'day-1' ? 'Torso' : null),
  formatDate: (date: string) => formatShortDate(date, 'es'),
}

describe('contextLabel', () => {
  it('labels each kind of change', () => {
    expect(
      contextLabel(
        { kind: 'session', trainingDayId: 'day-1', programWeek: 3 },
        deps,
      ),
    ).toBe('Torso, semana 3')
    expect(contextLabel({ kind: 'meals', date: '2026-12-12' }, deps)).toBe(
      'Comidas, 12 dic',
    )
    expect(contextLabel({ kind: 'daily', date: '2026-12-12' }, deps)).toBe(
      'Diario, 12 dic',
    )
    expect(
      contextLabel({ kind: 'checkin', weekStartsOn: '2026-12-08' }, deps),
    ).toBe('Check-in, semana del 8 dic')
    expect(
      contextLabel({ kind: 'measurements', date: '2026-12-12' }, deps),
    ).toBe('Medidas, 12 dic')
  })

  it('names a training day missing from the cache "Entrenamiento"', () => {
    expect(
      contextLabel(
        { kind: 'session', trainingDayId: 'gone', programWeek: 1 },
        deps,
      ),
    ).toBe('Entrenamiento, semana 1')
  })
})

describe('formatShortDate', () => {
  it('is the day and short month of a local date', () => {
    expect(formatShortDate('2026-12-12', 'es')).toBe('12 dic')
    expect(formatShortDate('2026-12-12', 'en')).toBe('Dec 12')
  })
})
