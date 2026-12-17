import { useTranslation } from 'react-i18next'

import { formErrorKey, TEXT_MAX_LENGTH } from './form-errors'

/** The translated message of a form field error (an i18n key), or null. */
export function useFormError() {
  const { t } = useTranslation()
  return (message: string | undefined) => {
    const key = formErrorKey(message)
    return key ? t(key, { max: TEXT_MAX_LENGTH }) : null
  }
}
