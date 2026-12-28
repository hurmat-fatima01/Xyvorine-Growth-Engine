import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { opportunitiesApi } from '../api/opportunities.js'
import ActionPlanPanel from '../components/opportunities/ActionPlanPanel.jsx'
import AnalysisPanel from '../components/opportunities/AnalysisPanel.jsx'
import AssistantPanel from '../components/opportunities/AssistantPanel.jsx'
import FitPanel from '../components/opportunities/FitPanel.jsx'
import {
  DeadlineText,
  StatusBadge,
  TypeBadge,
} from '../components/opportunities/OpportunityBadges.jsx'
import SaveButton from '../components/opportunities/SaveButton.jsx'
import Alert from '../components/ui/Alert.jsx'
import Card from '../components/ui/Card.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import { formatCurrency, formatDate, formatFileSize } from '../lib/format.js'

const SOURCE_LABELS = { grants_gov: 'Grants.gov', sam_gov: 'SAM.gov' }

function Fact({ label, children }) {
  if (children === null || children === undefined || children === '') return null
  return (
    <div>
      <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</dt>
      <dd className="mt-1 text-sm text-slate-900">{children}</dd>
    </div>
  )
}

function TextBlock({ text, empty }) {
  if (!text) return <p className="text-sm text-slate-500">{empty}</p>
  return <p className="text-sm leading-6 whitespace-pre-line text-slate-700">{text}</p>
}

export default function OpportunityDetailPage() {
  const { id } = useParams()
  const { hash } = useLocation()
  const [state, setState] = useState({ id: null, opportunity: null, saved: false, error: null })

  useEffect(() => {
    let active = true
    opportunitiesApi
      .get(id)
      .then(({ opportunity, saved }) => active && setState({ id, opportunity, saved, error: null }))
      .catch((error) => active && setState({ id, opportunity: null, saved: false, error }))
    return () => {
      active = false
    }
  }, [id])

  // Links from the dashboard and saved list point at a section, which exists only once loaded.
  const loaded = state.id === id && Boolean(state.opportunity)
  useEffect(() => {
    if (loaded && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [loaded, hash])

  if (state.id !== id) {
    return (
      <div className="flex justify-center py-24">
        <Spinner className="size-6 text-brand-600" />
      </div>
    )
  }

  if (state.error) {
    return (
      <div className="space-y-4">
        <Alert tone="error">{state.error.message}</Alert>
        <Link to="/opportunities" className="text-sm font-semibold text-brand-600">
          Back to opportunities
        </Link>
      </div>
    )
  }

  const { opportunity: o } = state
  const sourceLabel = SOURCE_LABELS[o.source] ?? o.source
  const location = [o.location?.city, o.location?.state, o.location?.country]
    .filter(Boolean)
    .join(', ')

  return (
    <div className="space-y-6">
      <Link to="/opportunities" className="text-sm font-medium text-brand-600 hover:text-brand-700">
        &larr; Back to opportunities
      </Link>

      <header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <TypeBadge type={o.type} />
            <StatusBadge status={o.status} closeDate={o.closeDate} />
            {o.noticeType && <span className="text-xs text-slate-500">{o.noticeType}</span>}
          </div>
          <SaveButton opportunityId={o.id} saved={state.saved} showLabel />
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">{o.title}</h1>
        <p className="mt-2 text-sm text-slate-600">
          {[o.agency, o.office].filter(Boolean).join(' · ')}
          {o.number && <span className="text-slate-400"> · {o.number}</span>}
        </p>
      </header>

      <Card>
        <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <Fact label="Deadline">
            {formatDate(o.closeDate) ? (
              <>
                {formatDate(o.closeDate)}
                <br />
                <DeadlineText closeDate={o.closeDate} status={o.status} />
              </>
            ) : (
              <DeadlineText closeDate={o.closeDate} status={o.status} />
            )}
          </Fact>
          <Fact label="Posted">{formatDate(o.postedDate)}</Fact>
          <Fact label="Award ceiling">{formatCurrency(o.award?.ceiling)}</Fact>
          <Fact label="Award floor">{formatCurrency(o.award?.floor)}</Fact>
          <Fact label="Total program funding">{formatCurrency(o.award?.estimatedTotal)}</Fact>
          <Fact label="Expected awards">{o.award?.numberOfAwards}</Fact>
          <Fact label="Set-aside">{o.setAside}</Fact>
          <Fact label="NAICS">{o.naicsCodes?.join(', ')}</Fact>
          <Fact label="Place of performance">{location}</Fact>
          <Fact label="Funding instrument">{o.fundingInstruments?.join(', ')}</Fact>
          <Fact label="Category">{o.categories?.join(', ')}</Fact>
          <Fact label="Assistance listing">{o.assistanceListings?.join(', ')}</Fact>
        </dl>
      </Card>

      <div id="fit" className="scroll-mt-6">
        <FitPanel key={`fit-${o.id}`} opportunityId={o.id} />
      </div>
      <div id="analysis" className="scroll-mt-6">
        <AnalysisPanel key={`analysis-${o.id}`} opportunityId={o.id} />
      </div>
      <div id="plan" className="scroll-mt-6">
        <ActionPlanPanel key={`plan-${o.id}`} opportunityId={o.id} />
      </div>
      <div id="assistant" className="scroll-mt-6">
        <AssistantPanel key={`assistant-${o.id}`} opportunityId={o.id} />
      </div>

      <Card title="Description">
        <TextBlock
          text={o.description}
          empty={`The full description is available on ${sourceLabel}.`}
        />
      </Card>

      {(o.eligibility || o.applicantTypes?.length > 0) && (
        <Card title="Eligibility">
          {o.applicantTypes?.length > 0 && (
            <ul className="mb-4 flex flex-wrap gap-2">
              {o.applicantTypes.map((applicant) => (
                <li
                  key={applicant}
                  className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700"
                >
                  {applicant}
                </li>
              ))}
            </ul>
          )}
          <TextBlock text={o.eligibility} empty="" />
        </Card>
      )}

      {o.documents?.length > 0 && (
        <Card title="Documents">
          <ul className="divide-y divide-slate-100">
            {o.documents.map((doc) => (
              <li key={doc.url} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <a
                    href={doc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate text-sm font-medium text-brand-600 hover:text-brand-700"
                  >
                    {doc.name}
                  </a>
                  {doc.description && (
                    <p className="truncate text-xs text-slate-500">{doc.description}</p>
                  )}
                </div>
                {formatFileSize(doc.sizeBytes) && (
                  <span className="shrink-0 text-xs text-slate-500">
                    {formatFileSize(doc.sizeBytes)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {o.contacts?.length > 0 && (
        <Card title="Contacts">
          <ul className="space-y-3">
            {o.contacts.map((contact, index) => (
              <li key={`${contact.email ?? contact.name}-${index}`} className="text-sm">
                {contact.name && <p className="font-medium text-slate-900">{contact.name}</p>}
                {contact.title && <p className="text-slate-500">{contact.title}</p>}
                {contact.email && (
                  <a
                    href={`mailto:${contact.email}`}
                    className="text-brand-600 hover:text-brand-700"
                  >
                    {contact.email}
                  </a>
                )}
                {contact.phone && <p className="text-slate-600">{contact.phone}</p>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {o.sourceUrl && (
        <p className="text-sm text-slate-600">
          Source:{' '}
          <a
            href={o.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-brand-600 hover:text-brand-700"
          >
            View on {sourceLabel}
          </a>
          . Always confirm requirements and deadlines with the official listing.
        </p>
      )}
    </div>
  )
}
