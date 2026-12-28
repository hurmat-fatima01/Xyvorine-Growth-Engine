// Kept apart from the form schemas so pages that only display a profile do not load zod.
export const BUSINESS_SIZES = [
  { value: '', label: 'Select size' },
  { value: '1', label: 'Just me' },
  { value: '2-10', label: '2–10 employees' },
  { value: '11-50', label: '11–50 employees' },
  { value: '51-200', label: '51–200 employees' },
  { value: '201-500', label: '201–500 employees' },
  { value: '500+', label: 'More than 500 employees' },
]

export const CERTIFICATION_SUGGESTIONS = [
  'Small Business',
  '8(a)',
  'HUBZone',
  'WOSB',
  'EDWOSB',
  'SDVOSB',
  'VOSB',
]

export const INTEREST_SUGGESTIONS = ['Federal contracts', 'Federal grants', 'Subcontracting']
