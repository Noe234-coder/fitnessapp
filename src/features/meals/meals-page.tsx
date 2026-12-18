import { useTranslation } from 'react-i18next'

/** Placeholder for `/meals` (the Comidas tab): step 9 replaces this file. */
export function MealsPage() {
  const { t } = useTranslation()
  return (
    <main className="flex flex-1 flex-col gap-5 py-6">
      <h1 className="text-3xl font-semibold tracking-tight">
        {t('meals.title')}
      </h1>
      <p className="text-muted-foreground">{t('nav.comingSoon')}</p>
    </main>
  )
}
