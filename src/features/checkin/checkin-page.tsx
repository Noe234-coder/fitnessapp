import { useTranslation } from 'react-i18next'

import { CheckinTabs } from './checkin-tabs'

/** Placeholder for `/checkin` (the Check-in tab): step 10 replaces this file. */
export function CheckinPage() {
  const { t } = useTranslation()
  return (
    <main className="flex flex-1 flex-col gap-5 py-6">
      <CheckinTabs />
      <h1 className="text-3xl font-semibold tracking-tight">
        {t('checkin.title')}
      </h1>
      <p className="text-muted-foreground">{t('nav.comingSoon')}</p>
    </main>
  )
}
