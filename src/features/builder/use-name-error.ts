import { useTranslation } from 'react-i18next'

import {
  NAME_MAX_LENGTH,
  type NameError,
} from '@/features/library/library-validation'

/** The translated message of a name that is not valid. */
export function useNameError() {
  const { t } = useTranslation()
  return (error: NameError | null) =>
    error === 'required'
      ? t('builder.nameRequired')
      : error === 'tooLong'
        ? t('builder.nameTooLong', { max: NAME_MAX_LENGTH })
        : null
}
