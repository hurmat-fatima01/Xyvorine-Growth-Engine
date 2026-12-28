import { useEffect, useMemo, useState } from 'react'
import { opportunitiesApi } from '../../api/opportunities.js'
import { formatDate, formatRelative } from '../../lib/format.js'
import Alert from '../ui/Alert.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import Spinner from '../ui/Spinner.jsx'
import { Citations } from './Citations.jsx'

function Section({ title, children }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <div className="mt-2 text-sm leading-6 text-slate-700">{children}</div>
    </section>
  )
}

function CitedList({ items, sources, empty }) {
  if (!items?.length) return <p className="text-slate-500">{empty}</p>
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((item, index) => (
        <li key={index}>
          {item.text}
          <Citations ids={item.sources} sources={sources} />
        </li>
      ))}
    </ul>
  )
}

const DOCUMENT_STATUS = {
  indexed: { tone: 'green', label: 'Read' },
  skipped: { tone: 'amber', label: 'Not read' },
  failed: { tone: 'red', label: 'Failed' },
}

function DocumentsRead({ documents }) {
  if (!documents?.length) return null
  return (
    <details className="group rounded-md bg-slate-50 px-4 py-3 text-sm ring-1 ring-slate-200 ring-inset">
      <summary className="cursor-pointer font-medium text-slate-700 select-none">
        Documents used for this analysis (
        {documents.filter((doc) => doc.status === 'indexed').length} of {documents.length} read)
      </summary>
      <ul className="mt-3 space-y-2">
        {documents.map((doc, index) => {
          const status = DOCUMENT_STATUS[doc.status] ?? DOCUMENT_STATUS.failed
          return (
            <li key={`${doc.url}-${index}`} className="flex items-start gap-2">
              <Badge tone={status.tone} className="mt-0.5 shrink-0">
                {status.label}
              </Badge>
              <div className="min-w-0">
                <p className="truncate text-slate-800">{doc.name}</p>
                <p className="text-xs text-slate-500">
                  {doc.status === 'indexed'
                    ? [doc.pages && `${doc.pages} pages`, `${doc.chunks} sections`]
                        .filter(Boolean)
                        .join(' · ')
                    : doc.reason}
                </p>
              </div>
            </li>
          )
        })}
      </ul>
    </details>
  )
}

function AnalysisResult({ record }) {
  const { analysis } = record
  const sources = useMemo(
    () => new Map((record.sources ?? []).map((source) => [source.id, source])),
    [record.sources],
  )

  return (
    <div className="space-y-6">
      <Section title="Summary">
        <p>
          {analysis.summary}
          <Citations ids={analysis.summarySources} sources={sources} />
        </p>
      </Section>

      <Section title="Key dates">
        {analysis.keyDates?.length ? (
          <ul className="divide-y divide-slate-100 rounded-md ring-1 ring-slate-200">
            {analysis.keyDates.map((item, index) => (
              <li key={index} className="grid gap-1 px-4 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
                <div>
                  <p className="font-medium text-slate-900">{item.label}</p>
                  {item.date && <p className="text-slate-600">{formatDate(item.date)}</p>}
                </div>
                <p>
                  {item.details}
                  <Citations ids={item.sources} sources={sources} />
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-500">No dates were found in the listing or its documents.</p>
        )}
      </Section>

      <Section title="Main requirements">
        <CitedList
          items={analysis.requirements}
          sources={sources}
          empty="No specific requirements were found."
        />
      </Section>

      <Section title="Documents and registrations needed">
        {analysis.requiredDocuments?.length ? (
          <ul className="list-disc space-y-1.5 pl-5">
            {analysis.requiredDocuments.map((doc, index) => (
              <li key={index}>
                <span className="font-medium text-slate-900">{doc.name}</span>
                {doc.details && <span>: {doc.details}</span>}
                <Citations ids={doc.sources} sources={sources} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-500">No required documents were listed.</p>
        )}
      </Section>

      <Section title="Eligibility">
        <p>{analysis.eligibility?.summary}</p>
        {analysis.eligibility?.whoCanApply?.length > 0 && (
          <div className="mt-3">
            <p className="font-medium text-slate-900">Who can apply</p>
            <CitedList items={analysis.eligibility.whoCanApply} sources={sources} />
          </div>
        )}
        {analysis.eligibility?.restrictions?.length > 0 && (
          <div className="mt-3">
            <p className="font-medium text-slate-900">Restrictions</p>
            <CitedList items={analysis.eligibility.restrictions} sources={sources} />
          </div>
        )}
      </Section>

      {analysis.nextSteps?.length > 0 && (
        <Section title="Suggested next steps">
          <ol className="list-decimal space-y-1.5 pl-5">
            {analysis.nextSteps.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        </Section>
      )}

      {analysis.missingInformation?.length > 0 && (
        <Section title="Not stated in the listing">
          <ul className="list-disc space-y-1.5 pl-5 text-slate-600">
            {analysis.missingInformation.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </Section>
      )}

      <DocumentsRead documents={record.documents} />
    </div>
  )
}

export default function AnalysisPanel({ opportunityId }) {
  const [state, setState] = useState({ phase: 'loading', record: null, error: null })

  useEffect(() => {
    let active = true
    opportunitiesApi
      .analysis(opportunityId)
      .then((record) => active && setState({ phase: 'idle', record, error: null }))
      .catch((error) => active && setState({ phase: 'idle', record: null, error }))
    return () => {
      active = false
    }
  }, [opportunityId])

  async function generate(refresh) {
    setState((current) => ({ ...current, phase: 'generating', error: null }))
    try {
      const record = await opportunitiesApi.analyze(opportunityId, { refresh })
      setState({ phase: 'idle', record, error: null })
    } catch (error) {
      setState((current) => ({ ...current, phase: 'idle', error }))
    }
  }

  const { phase, record, error } = state
  const generating = phase === 'generating'

  return (
    <Card
      title="AI analysis"
      description="A plain-language breakdown of the listing and its attached documents."
      actions={
        record && (
          <Button variant="secondary" loading={generating} onClick={() => generate(true)}>
            Regenerate
          </Button>
        )
      }
    >
      {error && (
        <Alert tone="error" className="mb-4">
          {error.message}
        </Alert>
      )}

      {phase === 'loading' && (
        <div className="flex justify-center py-6">
          <Spinner className="size-5 text-brand-600" />
        </div>
      )}

      {generating && (
        <div className="mb-4 flex items-center gap-3 rounded-md bg-brand-50 px-4 py-3 text-sm text-brand-900">
          <Spinner className="size-4 shrink-0" />
          Reading the listing and its documents. The first analysis of an opportunity can take up to
          a minute.
        </div>
      )}

      {phase !== 'loading' && !record && !generating && (
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-600">
            Get a summary, key dates, requirements, required documents and eligibility, each linked
            to the part of the listing or document it comes from.
          </p>
          <Button className="shrink-0" onClick={() => generate(false)}>
            Analyze with AI
          </Button>
        </div>
      )}

      {record && (
        <>
          <AnalysisResult record={record} />
          <p className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
            Generated {formatRelative(record.generatedAt)} from the listing and its documents. AI
            can make mistakes and does not determine eligibility. Confirm every requirement and
            deadline on the official listing before applying.
          </p>
        </>
      )}
    </Card>
  )
}
