import { useState } from 'react'
import { cn } from '../../lib/cn.js'
import { Field } from './Field.jsx'

export default function TagInput({
  id,
  label,
  hint,
  error,
  optional,
  value = [],
  onChange,
  placeholder,
  suggestions = [],
  maxItems = 30,
  validate,
}) {
  const [draft, setDraft] = useState('')
  const [localError, setLocalError] = useState('')

  function add(raw) {
    const item = raw.trim()
    if (!item) return
    if (value.some((existing) => existing.toLowerCase() === item.toLowerCase())) {
      setDraft('')
      return
    }
    if (value.length >= maxItems) {
      setLocalError(`You can add up to ${maxItems} items`)
      return
    }
    const problem = validate?.(item)
    if (problem) {
      setLocalError(problem)
      return
    }
    onChange([...value, item])
    setDraft('')
    setLocalError('')
  }

  function remove(item) {
    onChange(value.filter((existing) => existing !== item))
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      add(draft)
    } else if (event.key === 'Backspace' && !draft && value.length) {
      remove(value[value.length - 1])
    }
  }

  const shownError = localError || error
  const remainingSuggestions = suggestions.filter((s) => !value.includes(s))

  return (
    <Field id={id} label={label} hint={hint} error={shownError} optional={optional}>
      <div
        className={cn(
          'flex min-h-10 flex-wrap items-center gap-1.5 rounded-md bg-white px-2 py-1.5 shadow-xs ring-1 ring-inset focus-within:ring-2',
          shownError
            ? 'ring-red-400 focus-within:ring-red-500'
            : 'ring-slate-300 focus-within:ring-brand-600',
        )}
      >
        {value.map((item) => (
          <span
            key={item}
            className="inline-flex items-center gap-1 rounded bg-brand-50 px-2 py-0.5 text-sm text-brand-800"
          >
            {item}
            <button
              type="button"
              onClick={() => remove(item)}
              className="rounded text-brand-500 hover:text-brand-800"
              aria-label={`Remove ${item}`}
            >
              &times;
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
            setLocalError('')
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => add(draft)}
          placeholder={value.length ? '' : placeholder}
          aria-invalid={Boolean(shownError)}
          className="min-w-32 flex-1 border-0 bg-transparent p-1 text-sm text-slate-900 placeholder:text-slate-400 focus:ring-0 focus:outline-none"
        />
      </div>
      {remainingSuggestions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {remainingSuggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => add(suggestion)}
              className="rounded-full border border-dashed border-slate-300 px-2.5 py-0.5 text-xs text-slate-600 hover:border-brand-400 hover:text-brand-700"
            >
              + {suggestion}
            </button>
          ))}
        </div>
      )}
    </Field>
  )
}
