import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { savedApi } from '../../api/saved.js'
import SaveButton from './SaveButton.jsx'

describe('SaveButton', () => {
  it('saves the opportunity and reports the new state', async () => {
    vi.spyOn(savedApi, 'save').mockResolvedValue(true)
    const onChange = vi.fn()
    render(<SaveButton opportunityId="opp-1" saved={false} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'Save opportunity' }))

    expect(savedApi.save).toHaveBeenCalledWith('opp-1')
    expect(onChange).toHaveBeenCalledWith(true)
    expect(screen.getByRole('button', { name: 'Remove from saved' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('rolls back and explains when the request fails', async () => {
    vi.spyOn(savedApi, 'remove').mockRejectedValue(new Error('Network Error'))
    const onChange = vi.fn()
    render(<SaveButton opportunityId="opp-1" saved onChange={onChange} showLabel />)

    await userEvent.click(screen.getByRole('button', { name: 'Saved' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not remove')
    expect(screen.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('follows a change in saved state from its parent', () => {
    const { rerender } = render(<SaveButton opportunityId="opp-1" saved={false} />)
    rerender(<SaveButton opportunityId="opp-1" saved />)
    expect(screen.getByRole('button', { name: 'Remove from saved' })).toBeInTheDocument()
  })
})
