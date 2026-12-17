import { useTranslation } from 'react-i18next'

import { TrainerPage } from '@/components/trainer-page'

/** Placeholder: built in step 6 (docs/superpowers/plans/2026-12-17-workout-builder.md). */
export function CategoriesPage() {
  const { t } = useTranslation()
  return (
    <TrainerPage
      title={t('library.categoriesTitle')}
      backTo="/trainer/exercises"
    >
      {null}
    </TrainerPage>
  )
}
