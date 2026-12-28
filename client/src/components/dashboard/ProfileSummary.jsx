import { BUSINESS_SIZES } from '../../lib/profileOptions.js'
import Card from '../ui/Card.jsx'
import SectionLink from './SectionLink.jsx'

function Detail({ label, children }) {
  if (!children) return null
  return (
    <div>
      <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-900">{children}</dd>
    </div>
  )
}

export default function ProfileSummary({ profile }) {
  const location = [profile.location?.city, profile.location?.state].filter(Boolean).join(', ')
  const size = BUSINESS_SIZES.find((option) => option.value && option.value === profile.size)

  return (
    <Card
      title={profile.businessName}
      description={profile.industry}
      actions={<SectionLink to="/profile">Edit</SectionLink>}
    >
      <dl className="space-y-3">
        <Detail label="Location">{location}</Detail>
        <Detail label="Size">{size?.label}</Detail>
        <Detail label="NAICS codes">{profile.naicsCodes.join(', ')}</Detail>
        <Detail label="Certifications">{profile.certifications.join(', ')}</Detail>
        <Detail label="Products and services">{profile.productsAndServices.join(', ')}</Detail>
      </dl>
    </Card>
  )
}
