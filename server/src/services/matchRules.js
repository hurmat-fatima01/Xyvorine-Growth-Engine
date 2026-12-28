// Rule-based checks of a business profile against an opportunity's listed eligibility data.
// They explain a match and adjust its ranking; they never decide eligibility. Adjustments use
// the same units as relevance in matchLevel.

// prettier-ignore
const STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas',
  KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts',
  MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
  OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
  WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico', GU: 'Guam',
  VI: 'U.S. Virgin Islands', AS: 'American Samoa', MP: 'Northern Mariana Islands',
}

const STATE_BY_NAME = new Map(
  Object.entries(STATES).map(([code, name]) => [name.toLowerCase(), code]),
)

export function stateCode(value) {
  const text = value?.trim()
  if (!text) return undefined
  const upper = text.toUpperCase()
  if (STATES[upper]) return upper
  return STATE_BY_NAME.get(text.toLowerCase())
}

// Socioeconomic programs. "accepts" lists the certifications that qualify for a set-aside.
// prettier-ignore
const PROGRAMS = {
  '8a': { label: '8(a)', pattern: /\b8\s*\(?a\)?(?![a-z])/i, accepts: ['8a'] },
  hubzone: { label: 'HUBZone', pattern: /hub\s*zone|historically underutilized/i, accepts: ['hubzone'] },
  sdvosb: {
    label: 'service-disabled veteran-owned',
    pattern: /sdvosb|service[-\s]*disabled/i,
    accepts: ['sdvosb'],
  },
  vosb: { label: 'veteran-owned', pattern: /\bvosb\b|veteran[-\s]*owned/i, accepts: ['vosb', 'sdvosb'] },
  edwosb: {
    label: 'economically disadvantaged women-owned',
    pattern: /edwosb|economically disadvantaged wom[ae]n/i,
    accepts: ['edwosb'],
  },
  wosb: { label: 'women-owned', pattern: /\bwosb\b|wom[ae]n[-\s]*owned/i, accepts: ['wosb', 'edwosb'] },
  indian: {
    label: 'Indian-owned (Buy Indian or ISBEE)',
    pattern: /indian (small business )?economic enterprise|isbee|\biee\b|buy indian/i,
    accepts: ['indian'],
  },
}

// Checked in this order so the more specific program wins (EDWOSB before WOSB, SDVOSB before VOSB).
const PROGRAM_ORDER = ['8a', 'hubzone', 'sdvosb', 'vosb', 'edwosb', 'wosb', 'indian']

export function profilePrograms(certifications = []) {
  const held = new Set()
  for (const certification of certifications) {
    for (const key of PROGRAM_ORDER) {
      if (PROGRAMS[key].pattern.test(certification)) {
        held.add(key)
        // An SDVOSB is also veteran-owned, and an EDWOSB is also women-owned.
        if (key === 'sdvosb') held.add('vosb')
        if (key === 'edwosb') held.add('wosb')
        break
      }
    }
  }
  return held
}

export function setAsideRequirement(setAside) {
  const text = setAside?.trim()
  if (!text || /no set[-\s]?aside/i.test(text)) return null
  const program = PROGRAM_ORDER.find((key) => PROGRAMS[key].pattern.test(text))
  if (program) return { kind: 'program', program, soleSource: /sole source/i.test(text) }
  if (/small business/i.test(text)) return { kind: 'small', partial: /partial/i.test(text) }
  return { kind: 'other' }
}

const BUSINESS_APPLICANTS = {
  small: /^small businesses$/i,
  large: /^for profit organizations other than small businesses$/i,
}
const UNRESTRICTED = /^unrestricted/i
const OTHERS = /^others \(/i

function shortApplicantName(type) {
  return type
    .replace(/\s*\(.*$/, '')
    .replace(/, other than institutions of higher education$/i, '')
    .replace(/^nonprofits having a 501\(c\)\(3\) status with the IRS/i, '501(c)(3) nonprofits')
    .toLowerCase()
}

// A business is treated as small unless its profile says 500+ employees; SBA size standards vary
// by NAICS code, so the size is always something to verify.
const isLarge = (profile) => profile.size === '500+'

/**
 * Returns plain-language reasons plus a ranking adjustment. "excluded" marks listings whose stated
 * eligibility appears to rule the business out; they are ranked down, not hidden.
 */
export function checkOpportunity(opportunity, profile) {
  const reasons = []
  let adjustment = 0
  let excluded = false
  const add = (tone, text, delta = 0) => {
    reasons.push({ tone, text })
    adjustment += delta
  }

  // NAICS codes
  const profileCodes = profile.naicsCodes ?? []
  const codes = opportunity.naicsCodes ?? []
  if (profileCodes.length && codes.length) {
    const exact = codes.find((code) => profileCodes.includes(code))
    const related = exact
      ? null
      : codes.find((code) => profileCodes.some((own) => own.slice(0, 4) === code.slice(0, 4)))
    if (exact) add('positive', `Uses NAICS ${exact}, which is in your profile`, 0.8)
    else if (related)
      add('positive', `NAICS ${related} is in the same industry group as yours`, 0.4)
  }

  // Contract set-asides
  const requirement = setAsideRequirement(opportunity.setAside)
  if (requirement?.kind === 'small') {
    if (isLarge(profile)) {
      add(
        'caution',
        'Set aside for small businesses; check your size against the SBA standard',
        -0.6,
      )
    } else {
      add('positive', 'Set aside for small businesses', 0.4)
    }
  } else if (requirement?.kind === 'program') {
    const program = PROGRAMS[requirement.program]
    const held = profilePrograms(profile.certifications)
    if (program.accepts.some((key) => held.has(key))) {
      add('positive', `Set aside for ${program.label} businesses, which your profile lists`, 1)
    } else {
      excluded = true
      add(
        'negative',
        `Reserved for ${program.label} businesses; your profile does not list this certification`,
        -2.5,
      )
    }
  }

  // Grant applicant types
  const applicants = opportunity.applicantTypes ?? []
  if (opportunity.type === 'grant' && applicants.length) {
    const own = isLarge(profile) ? BUSINESS_APPLICANTS.large : BUSINESS_APPLICANTS.small
    if (applicants.some((type) => own.test(type))) {
      add(
        'positive',
        isLarge(profile) ? 'For-profit companies can apply' : 'Small businesses can apply',
        0.5,
      )
    } else if (applicants.some((type) => UNRESTRICTED.test(type))) {
      add('positive', 'Open to any type of applicant', 0.3)
    } else if (applicants.some((type) => OTHERS.test(type))) {
      add('caution', 'Eligible applicants are described in the listing text; check them', -0.3)
    } else {
      excluded = true
      const names = applicants.map(shortApplicantName)
      const listed =
        names.length > 3 ? `${names.slice(0, 3).join(', ')} and others` : names.join(', ')
      add('negative', `Open to ${listed}, not businesses`, -3)
    }
  }

  // Place of performance
  const ownState = stateCode(profile.location?.state)
  const workState = stateCode(opportunity.location?.state)
  if (ownState && workState && ownState === workState) {
    add('positive', `Work is in ${STATES[workState]}, where you are based`, 0.3)
  }

  return { reasons, adjustment, excluded }
}

// Similarity is measured in standard deviations above the profile's similarity to a random
// sample of listings of the same type, which makes levels comparable across industries. The
// thresholds were set by reviewing real gemini-embedding-001 matches for cybersecurity,
// construction, behavioral health, food service and environmental consulting profiles. Contract
// notices stay on topic further down the ranking than grant announcements, so each type has its
// own thresholds; below "possible" the matches drifted to unrelated work.
export const RELEVANCE = {
  contract: { strong: 4, possible: 3 },
  grant: { strong: 3.3, possible: 2.6 },
}

export function matchLevel(relevance, type, { adjustment, excluded }) {
  if (excluded) return 'weak'
  const thresholds = RELEVANCE[type]
  const score = relevance + adjustment
  if (score >= thresholds.strong) return 'strong'
  if (score >= thresholds.possible) return 'possible'
  return 'weak'
}
