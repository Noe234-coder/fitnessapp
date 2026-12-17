import { useTranslation } from 'react-i18next'

import type { AthleteSummary } from './athlete-list'

/** How an athlete is named on screen: "(tú)" for the trainer himself. */
export function useAthleteLabel(): (athlete: AthleteSummary) => string {
  const { t } = useTranslation()
  return (athlete) => {
    const name = athlete.fullName ?? t('athletes.noName')
    return athlete.isSelf ? t('athletes.selfName', { name }) : name
  }
}
