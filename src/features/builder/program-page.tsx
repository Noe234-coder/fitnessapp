import { useTranslation } from 'react-i18next'

import { TrainerPage } from '@/components/trainer-page'

/** Placeholder: built in step 6 (docs/superpowers/plans/2026-12-17-workout-builder.md). */
export function ProgramPage() {
  const { t } = useTranslation()
  return (
    <TrainerPage title={t('builder.programTitle')} backTo="/trainer/programs">
      {null}
    </TrainerPage>
  )
}
