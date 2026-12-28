import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useLocation, useNavigate } from 'react-router'
import { profileApi } from '../api/profile.js'
import PageHeader from '../components/PageHeader.jsx'
import Alert from '../components/ui/Alert.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import { SelectField, TextAreaField, TextField } from '../components/ui/Field.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import TagInput from '../components/ui/TagInput.jsx'
import { applyServerErrors } from '../lib/formErrors.js'
import {
  BUSINESS_SIZES,
  CERTIFICATION_SUGGESTIONS,
  INTEREST_SUGGESTIONS,
} from '../lib/profileOptions.js'
import { emptyProfile, profileSchema } from '../lib/validation.js'

function toFormValues(profile) {
  if (!profile) return emptyProfile
  return {
    ...emptyProfile,
    ...profile,
    description: profile.description ?? '',
    size: profile.size ?? '',
    location: { ...emptyProfile.location, ...profile.location },
  }
}

function toPayload(values) {
  return { ...values, size: values.size || null }
}

export default function ProfilePage() {
  const navigate = useNavigate()
  const location = useLocation()
  const onboarding = Boolean(location.state?.onboarding)

  const [loadState, setLoadState] = useState('loading')
  const [message, setMessage] = useState(null)

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({ resolver: zodResolver(profileSchema), defaultValues: emptyProfile })

  useEffect(() => {
    let active = true
    profileApi
      .get()
      .then((profile) => {
        if (!active) return
        reset(toFormValues(profile))
        setLoadState('ready')
      })
      .catch((error) => {
        if (!active) return
        setMessage({ tone: 'error', text: error.message })
        setLoadState('error')
      })
    return () => {
      active = false
    }
  }, [reset])

  async function onSubmit(values) {
    setMessage(null)
    try {
      const saved = await profileApi.save(toPayload(values))
      reset(toFormValues(saved))
      if (onboarding) {
        navigate('/dashboard', { replace: true })
        return
      }
      setMessage({ tone: 'success', text: 'Business profile saved.' })
    } catch (error) {
      if (!applyServerErrors(error, setError)) setMessage({ tone: 'error', text: error.message })
    }
  }

  if (loadState === 'loading') {
    return (
      <div className="flex justify-center py-24">
        <Spinner className="size-6 text-brand-600" />
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title={onboarding ? 'Tell us about your business' : 'Business profile'}
        description="This information is used to find and rank opportunities that fit your business."
      />

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
        {message && <Alert tone={message.tone}>{message.text}</Alert>}

        <Card title="Company">
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              id="businessName"
              label="Business name"
              error={errors.businessName?.message}
              {...register('businessName')}
            />
            <TextField
              id="industry"
              label="Industry"
              placeholder="e.g. Cybersecurity"
              error={errors.industry?.message}
              {...register('industry')}
            />
            <SelectField
              id="size"
              label="Business size"
              optional
              options={BUSINESS_SIZES}
              error={errors.size?.message}
              {...register('size')}
            />
            <TextAreaField
              id="description"
              label="Business description"
              optional
              className="sm:col-span-2"
              placeholder="What your business does and who you serve."
              error={errors.description?.message}
              {...register('description')}
            />
          </div>
        </Card>

        <Card title="Location">
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              id="location.city"
              label="City"
              optional
              error={errors.location?.city?.message}
              {...register('location.city')}
            />
            <TextField
              id="location.state"
              label="State"
              optional
              error={errors.location?.state?.message}
              {...register('location.state')}
            />
            <TextField
              id="location.postalCode"
              label="ZIP / postal code"
              optional
              error={errors.location?.postalCode?.message}
              {...register('location.postalCode')}
            />
            <TextField
              id="location.country"
              label="Country"
              optional
              error={errors.location?.country?.message}
              {...register('location.country')}
            />
          </div>
        </Card>

        <Card title="Offerings and qualifications" description="Press Enter after each item.">
          <div className="space-y-5">
            <Controller
              control={control}
              name="productsAndServices"
              render={({ field, fieldState }) => (
                <TagInput
                  id="productsAndServices"
                  label="Products and services"
                  optional
                  placeholder="e.g. Penetration testing"
                  value={field.value}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="capabilities"
              render={({ field, fieldState }) => (
                <TagInput
                  id="capabilities"
                  label="Business capabilities"
                  optional
                  placeholder="e.g. 24/7 incident response"
                  value={field.value}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="certifications"
              render={({ field, fieldState }) => (
                <TagInput
                  id="certifications"
                  label="Certifications"
                  optional
                  maxItems={20}
                  placeholder="Add a certification"
                  suggestions={CERTIFICATION_SUGGESTIONS}
                  value={field.value}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="naicsCodes"
              render={({ field, fieldState }) => (
                <TagInput
                  id="naicsCodes"
                  label="NAICS codes"
                  optional
                  maxItems={20}
                  placeholder="e.g. 541512"
                  hint="Industry codes used by federal agencies to classify contracts."
                  validate={(code) =>
                    /^\d{2,6}$/.test(code) ? null : 'NAICS codes are 2 to 6 digits'
                  }
                  value={field.value}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="areasOfInterest"
              render={({ field, fieldState }) => (
                <TagInput
                  id="areasOfInterest"
                  label="Areas of interest"
                  optional
                  placeholder="Add an area of interest"
                  suggestions={INTEREST_SUGGESTIONS}
                  value={field.value}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                />
              )}
            />
          </div>
        </Card>

        <div className="flex justify-end gap-3">
          {onboarding && (
            <Button variant="ghost" onClick={() => navigate('/dashboard', { replace: true })}>
              Skip for now
            </Button>
          )}
          <Button type="submit" loading={isSubmitting} disabled={!onboarding && !isDirty}>
            {onboarding ? 'Save and continue' : 'Save changes'}
          </Button>
        </div>
      </form>
    </>
  )
}
