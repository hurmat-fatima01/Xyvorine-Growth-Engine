import { z } from 'zod'

const email = z
  .string()
  .trim()
  .min(1, 'Email is required')
  .pipe(z.email('Enter a valid email address'))

export const passwordRules = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/\d/, 'Password must contain a number')

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
})

export const registerSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(100),
    email,
    password: passwordRules,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  })

export const accountSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
})

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: passwordRules,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  })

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

export const profileSchema = z.object({
  businessName: z.string().trim().min(1, 'Business name is required').max(200),
  industry: z.string().trim().min(1, 'Industry is required').max(120),
  description: z.string().trim().max(5000),
  productsAndServices: z.array(z.string()).max(30),
  location: z.object({
    city: z.string().trim().max(100),
    state: z.string().trim().max(100),
    country: z.string().trim().max(100),
    postalCode: z.string().trim().max(20),
  }),
  size: z.string(),
  certifications: z.array(z.string()).max(20),
  areasOfInterest: z.array(z.string()).max(30),
  capabilities: z.array(z.string()).max(30),
  naicsCodes: z.array(z.string().regex(/^\d{2,6}$/)).max(20),
})

export const emptyProfile = {
  businessName: '',
  industry: '',
  description: '',
  productsAndServices: [],
  location: { city: '', state: '', country: 'United States', postalCode: '' },
  size: '',
  certifications: [],
  areasOfInterest: [],
  capabilities: [],
  naicsCodes: [],
}
