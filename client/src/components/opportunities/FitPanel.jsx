import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { opportunitiesApi } from '../../api/opportunities.js'
import { formatRelative } from '../../lib/format.js'
import { sourceMap } from '../../lib/sources.js'
import Alert from '../ui/Alert.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import Spinner from '../ui/Spinner.jsx'
import { CitedList } from './Citations.jsx'
import { MatchBadge, MatchReasons } from './MatchBadge.jsx'

function Section({ title, children }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <div className="mt-2 text-sm leading-6 text-slate-700">{children}</div>
    </section>
  )
}

function FitResult({ record }) {
  const { fit } = record
  const sources = useMemo(() => sourceMap(record.sources), [record.sources])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <MatchBadge level={fit.level} />
        <p className="text-sm text-slate-700">{fit.summary}</p>
      </div>
      {fit.strengths?.length > 0 && (
        <Section title="Where you fit">
          <CitedList items={fit.strengths} sources={sources} />
        </Section>
      )}
      {fit.gaps?.length > 0 && (
        <Section title="Gaps and risks">
          <CitedList items={fit.gaps} sources={sources} />
        </Section>
      )}
      {fit.verify?.length > 0 && (
        <Section title="Confirm before applying">
          <ul className="list-disc space-y-1.5 pl-5">
            {fit.verify.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}

export default function FitPanel({ opportunityId }) {
  const [state, setState] = useState({
    phase: 'loading',
    match: null,
    record: null,
    error: null,
  })

  useEffect(() => {
    let active = true
    Promise.all([opportunitiesApi.match(opportunityId), opportunitiesApi.fit(opportunityId)])
      .then(([match, record]) => active && setState({ phase: 'idle', match, record, error: null }))
      .catch((error) => active && setState({ phase: 'idle', match: null, record: null, error }))
    return () => {
      active = false
    }
  }, [opportunityId])

  async function assess(refresh) {
    setState((current) => ({ ...current, phase: 'assessing', error: null }))
    try {
      const record = await opportunitiesApi.assessFit(opportunityId, { refresh })
      setState((current) => ({ ...current, phase: 'idle', record }))
    } catch (error) {
      setState((current) => ({ ...current, phase: 'idle', error }))
    }
  }

  const { phase, match, record, error } = state
  const assessing = phase === 'assessing'
  const hasProfile = Boolean(match)

  return (
    <Card
      title="How you fit"
      description="Checks this opportunity against your business profile."
      actions={
        record && (
          <Button variant="secondary" loading={assessing} onClick={() => assess(true)}>
            Check again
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

      {phase !== 'loading' && !hasProfile && !error && (
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-600">
            Add your industry, services, NAICS codes and certifications to see how this opportunity
            fits your business.
          </p>
          <Link
            to="/profile"
            className="shrink-0 rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-brand-700"
          >
            Set up profile
          </Link>
        </div>
      )}

      {hasProfile && (
        <div className="space-y-6">
          {(match.level || match.reasons.length > 0) && (
            <Section title="Quick checks">
              {match.level && <MatchBadge level={match.level} className="mb-3" />}
              {match.reasons.length > 0 ? (
                <MatchReasons reasons={match.reasons} />
              ) : (
                <p className="text-slate-500">
                  The listing has no set-aside, NAICS or applicant rules to compare with your
                  profile.
                </p>
              )}
            </Section>
          )}

          {assessing && (
            <div className="flex items-center gap-3 rounded-md bg-brand-50 px-4 py-3 text-sm text-brand-900">
              <Spinner className="size-4 shrink-0" />
              Comparing your profile with the listing and its documents. The first AI check of an
              opportunity reads its documents and can take a minute or two.
            </div>
          )}

          {record && !assessing && (
            <>
              {record.stale && (
                <Alert tone="info">
                  Your profile has changed since this check. Run it again to use your latest
                  details.
                </Alert>
              )}
              <FitResult record={record} />
            </>
          )}

          {!record && !assessing && (
            <div className="flex flex-col items-start gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-slate-600">
                Get a detailed read on where your business meets the requirements, where it falls
                short and what to confirm.
              </p>
              <Button className="shrink-0" onClick={() => assess(false)}>
                Check fit with AI
              </Button>
            </div>
          )}

          <p className="border-t border-slate-100 pt-4 text-xs text-slate-500">
            {record && `Checked ${formatRelative(record.generatedAt)}. `}
            Fit levels are guidance based on your profile, not an eligibility decision or a
            prediction of success. The issuing agency decides eligibility.
          </p>
        </div>
      )}
    </Card>
  )
}
