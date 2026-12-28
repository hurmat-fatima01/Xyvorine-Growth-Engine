import { describe, expect, it } from 'vitest'
import { registerSchema } from './validation.js'

const valid = {
  name: 'Ada Lovelace',
  email: '  ada@example.com ',
  password: 'Analytical1',
  confirmPassword: 'Analytical1',
}

describe('registerSchema', () => {
  it('accepts a complete form and trims the email', () => {
    const result = registerSchema.safeParse(valid)
    expect(result.success).toBe(true)
    expect(result.data.email).toBe('ada@example.com')
  })

  it('applies the same password rules as the API', () => {
    for (const password of ['Short1', 'alllowercase1', 'ALLUPPERCASE1', 'NoDigitsHere']) {
      const result = registerSchema.safeParse({ ...valid, password, confirmPassword: password })
      expect(result.success, password).toBe(false)
      expect(result.error.issues[0].path).toEqual(['password'])
    }
  })

  it('reports a mismatched confirmation on the confirmation field', () => {
    const result = registerSchema.safeParse({ ...valid, confirmPassword: 'Analytical2' })
    expect(result.error.issues).toEqual([
      expect.objectContaining({ path: ['confirmPassword'], message: 'Passwords do not match' }),
    ])
  })
})
