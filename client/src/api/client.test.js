import { AxiosError } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, onUnauthorized } from './client.js'

function respondWith(status, error) {
  api.defaults.adapter = async (config) => {
    const response = { status, data: { error }, headers: {}, config, statusText: '' }
    throw new AxiosError('Request failed', AxiosError.ERR_BAD_RESPONSE, config, null, response)
  }
}

describe('api client', () => {
  let unsubscribe

  afterEach(() => {
    unsubscribe?.()
    delete api.defaults.adapter
  })

  it('turns error responses into ApiError with the server message and code', async () => {
    respondWith(404, { code: 'NOT_FOUND', message: 'Opportunity not found' })
    const error = await api.get('/opportunities/missing').catch((err) => err)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Opportunity not found',
    })
  })

  it('reports an ended session when a signed-in request gets a 401', async () => {
    const handler = vi.fn()
    unsubscribe = onUnauthorized(handler)
    respondWith(401, { code: 'UNAUTHORIZED', message: 'This account has been disabled.' })

    await expect(api.get('/dashboard')).rejects.toThrow('This account has been disabled.')
    expect(handler).toHaveBeenCalledWith('This account has been disabled.')
  })

  it('leaves 401s from sign-in endpoints to the form that made them', async () => {
    const handler = vi.fn()
    unsubscribe = onUnauthorized(handler)
    respondWith(401, { code: 'UNAUTHORIZED', message: 'Invalid email or password' })

    await expect(api.post('/auth/login', {})).rejects.toThrow('Invalid email or password')
    expect(handler).not.toHaveBeenCalled()
  })
})
