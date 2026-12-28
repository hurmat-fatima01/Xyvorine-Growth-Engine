import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { accountApi } from '../api/auth.js'
import { useAuth } from '../auth/useAuth.js'
import PageHeader from '../components/PageHeader.jsx'
import Alert from '../components/ui/Alert.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import { TextField } from '../components/ui/Field.jsx'
import { applyServerErrors } from '../lib/formErrors.js'
import { accountSchema, changePasswordSchema } from '../lib/validation.js'

function AccountDetailsForm() {
  const { user, setUser } = useAuth()
  const [message, setMessage] = useState(null)
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({ resolver: zodResolver(accountSchema), defaultValues: { name: user.name } })

  async function onSubmit(values) {
    setMessage(null)
    try {
      const updated = await accountApi.update(values)
      setUser(updated)
      reset({ name: updated.name })
      setMessage({ tone: 'success', text: 'Account details updated.' })
    } catch (error) {
      if (!applyServerErrors(error, setError)) setMessage({ tone: 'error', text: error.message })
    }
  }

  return (
    <Card title="Account details">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        <TextField id="name" label="Full name" error={errors.name?.message} {...register('name')} />
        <TextField id="account-email" label="Email" value={user.email} disabled readOnly />
        <div className="flex justify-end">
          <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
            Save
          </Button>
        </div>
      </form>
    </Card>
  )
}

function ChangePasswordForm() {
  const [message, setMessage] = useState(null)
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  })

  async function onSubmit({ currentPassword, newPassword }) {
    setMessage(null)
    try {
      await accountApi.changePassword({ currentPassword, newPassword })
      reset()
      setMessage({
        tone: 'success',
        text: 'Password changed. Other devices have been signed out.',
      })
    } catch (error) {
      if (!applyServerErrors(error, setError)) setMessage({ tone: 'error', text: error.message })
    }
  }

  return (
    <Card title="Change password">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        <TextField
          id="currentPassword"
          label="Current password"
          type="password"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          {...register('currentPassword')}
        />
        <TextField
          id="newPassword"
          label="New password"
          type="password"
          autoComplete="new-password"
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <TextField
          id="confirmPassword"
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <div className="flex justify-end">
          <Button type="submit" loading={isSubmitting}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  )
}

export default function AccountPage() {
  return (
    <>
      <PageHeader title="Account" description="Manage your sign-in details." />
      <div className="space-y-6">
        <AccountDetailsForm />
        <ChangePasswordForm />
      </div>
    </>
  )
}
