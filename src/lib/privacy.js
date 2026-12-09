/** Version of the Data Privacy notice. Bump this when the notice text changes. */
export const PRIVACY_VERSION = '2026-12-09'

export const PRIVACY_EFFECTIVE_DATE = 'December 9, 2026'

/** Public page that explains how personal data is handled (RA 10173). */
export const PRIVACY_ROUTE = '/privacy'

/** True when the stored consent was given for the current notice version. */
export function consentIsCurrent(consentAt, consentVersion) {
  return Boolean(consentAt) && consentVersion === PRIVACY_VERSION
}
