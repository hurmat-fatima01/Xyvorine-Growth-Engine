import { useEffect, useMemo, useRef, useState } from 'react'
import { opportunitiesApi } from '../../api/opportunities.js'
import { cn } from '../../lib/cn.js'
import Alert from '../ui/Alert.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import Spinner from '../ui/Spinner.jsx'
import { CitedText } from './Citations.jsx'

const SUGGESTED_QUESTIONS = [
  'What is this opportunity about?',
  'What are the requirements?',
  'What documents do I need?',
  'What is the deadline?',
  'Why might this be relevant to my business?',
  'What should I do next?',
]

const MAX_QUESTION_LENGTH = 2000

function Message({ message }) {
  const sources = useMemo(
    () => new Map((message.sources ?? []).map((source) => [source.id, source])),
    [message.sources],
  )
  const fromUser = message.role === 'user'
  return (
    <li className={cn('flex', fromUser ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[85%] rounded-lg px-4 py-3 text-sm leading-6',
          fromUser
            ? 'bg-brand-600 whitespace-pre-line text-white'
            : 'bg-slate-50 text-slate-800 ring-1 ring-slate-200 ring-inset',
        )}
      >
        {fromUser ? message.content : <CitedText text={message.content} sources={sources} />}
      </div>
    </li>
  )
}

export default function AssistantPanel({ opportunityId }) {
  const [state, setState] = useState({ loading: true, messages: [], error: null })
  const [question, setQuestion] = useState('')
  const [pending, setPending] = useState(null)
  const listRef = useRef(null)

  useEffect(() => {
    let active = true
    opportunitiesApi
      .conversation(opportunityId)
      .then((messages) => active && setState({ loading: false, messages, error: null }))
      .catch((error) => active && setState({ loading: false, messages: [], error }))
    return () => {
      active = false
    }
  }, [opportunityId])

  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [state.messages, pending])

  async function ask(text) {
    const content = text.trim()
    if (!content || pending) return
    setPending(content)
    setQuestion('')
    setState((current) => ({ ...current, error: null }))
    try {
      const added = await opportunitiesApi.ask(opportunityId, content)
      setState((current) => ({ ...current, messages: [...current.messages, ...added] }))
    } catch (error) {
      setQuestion(content)
      setState((current) => ({ ...current, error }))
    } finally {
      setPending(null)
    }
  }

  async function clear() {
    try {
      await opportunitiesApi.clearConversation(opportunityId)
      setState({ loading: false, messages: [], error: null })
    } catch (error) {
      setState((current) => ({ ...current, error }))
    }
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      ask(question)
    }
  }

  const { loading, messages, error } = state
  const empty = !loading && messages.length === 0 && !pending

  return (
    <Card
      title="Ask about this opportunity"
      description="Answers come from the listing and its documents, with links to the sources."
      actions={
        messages.length > 0 && (
          <Button variant="ghost" onClick={clear} disabled={Boolean(pending)}>
            Clear conversation
          </Button>
        )
      }
    >
      {loading ? (
        <div className="flex justify-center py-6">
          <Spinner className="size-5 text-brand-600" />
        </div>
      ) : (
        <div className="space-y-4">
          {empty && (
            <div>
              <p className="text-sm text-slate-600">Try one of these questions:</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {SUGGESTED_QUESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => ask(suggestion)}
                    className="rounded-full bg-white px-3 py-1.5 text-sm text-slate-700 ring-1 ring-slate-300 ring-inset hover:bg-slate-50 hover:text-slate-900"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(messages.length > 0 || pending) && (
            <ul
              ref={listRef}
              className="max-h-[32rem] space-y-3 overflow-y-auto pr-1"
              aria-live="polite"
            >
              {messages.map((message) => (
                <Message key={message.id} message={message} />
              ))}
              {pending && (
                <>
                  <Message message={{ role: 'user', content: pending }} />
                  <li className="flex items-center gap-2 text-sm text-slate-500">
                    <Spinner className="size-4" />
                    Looking through the listing and documents…
                  </li>
                </>
              )}
            </ul>
          )}

          {error && <Alert tone="error">{error.message}</Alert>}

          <form
            onSubmit={(event) => {
              event.preventDefault()
              ask(question)
            }}
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
          >
            <label htmlFor="assistant-question" className="sr-only">
              Your question
            </label>
            <textarea
              id="assistant-question"
              rows={2}
              value={question}
              maxLength={MAX_QUESTION_LENGTH}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about requirements, deadlines, documents or fit for your business"
              className="block w-full resize-y rounded-md border-0 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs ring-1 ring-slate-300 ring-inset placeholder:text-slate-400 focus:ring-2 focus:ring-brand-600 focus:outline-none focus:ring-inset"
            />
            <Button type="submit" loading={Boolean(pending)} disabled={!question.trim()}>
              Ask
            </Button>
          </form>
          <p className="text-xs text-slate-500">
            AI answers can be wrong. Check important details against the official listing.
          </p>
        </div>
      )}
    </Card>
  )
}
