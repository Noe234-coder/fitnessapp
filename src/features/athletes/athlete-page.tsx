import { useTranslation } from 'react-i18next'

import { TrainerPage } from '@/components/trainer-page'

/** Placeholder: built in step 6 (docs/superpowers/plans/2026-12-17-workout-builder.md). */
export function AthletePage() {
  const { t } = useTranslation()
  return (
    <TrainerPage title={t('athletes.athleteTitle')} backTo="/trainer/athletes">
      {null}
    </TrainerPage>
  )
}
