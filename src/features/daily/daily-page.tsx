import { useTranslation } from 'react-i18next'

/** Placeholder for `/daily` (the Diario tab): step 9 replaces this file. */
export function DailyPage() {
  const { t } = useTranslation()
  return (
    <main className="flex flex-1 flex-col gap-5 py-6">
      <h1 className="text-3xl font-semibold tracking-tight">
        {t('daily.title')}
      </h1>
      <p className="text-muted-foreground">{t('nav.comingSoon')}</p>
    </main>
  )
}
