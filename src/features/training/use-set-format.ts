import { useTranslation } from 'react-i18next'

import {
  formatEffort,
  formatReps,
  type EffortLabelKey,
} from '@/features/builder/prescription'

import type { PrescribedSet } from './training-api'

/** A prescribed set as text, in the UI language. */
export function useSetFormat() {
  const { t } = useTranslation()
  const effortLabel = (key: EffortLabelKey) => t(key)
  const reps = (set: PrescribedSet) =>
    formatReps(set, t('builder.sets.perSide'))
  return {
    /** "8–10", "8–10 x lado". */
    reps,
    /** "8–10 · RIR 1–2". */
    target: (set: PrescribedSet) =>
      [reps(set), formatEffort(set, effortLabel)]
        .filter((part) => part !== '')
        .join(' · '),
  }
}
