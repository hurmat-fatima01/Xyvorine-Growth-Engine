import { cn } from '../../lib/cn.js'

const CITATION = /\[(\d+(?:\s*,\s*\d+)*)\]/g

function sourceLabel(source) {
  const page = source.page ? `, page ${source.page}` : ''
  return `${source.documentName}${page}`
}

function sourceHref(source) {
  if (!source.url) return undefined
  // Browser PDF viewers open at the cited page; other links ignore the fragment.
  return source.page ? `${source.url}#page=${source.page}` : source.url
}

function CitationLink({ id, source }) {
  const className =
    'inline-flex min-w-5 items-center justify-center rounded bg-slate-100 px-1 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 ring-inset'
  if (!source) return <span className={className}>{id}</span>
  const title = source.excerpt ? `${sourceLabel(source)}: ${source.excerpt}` : sourceLabel(source)
  const href = sourceHref(source)
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      aria-label={`Source ${id}: ${sourceLabel(source)}`}
      className={cn(className, 'hover:bg-brand-50 hover:text-brand-700 hover:ring-brand-200')}
    >
      {id}
    </a>
  ) : (
    <span className={className} title={title}>
      {id}
    </span>
  )
}

/** Source chips for a list of source ids. */
export function Citations({ ids, sources, className }) {
  if (!ids?.length) return null
  return (
    <span className={cn('ml-1 inline-flex flex-wrap gap-1 align-middle', className)}>
      {ids.map((id) => (
        <CitationLink key={id} id={id} source={sources.get(id)} />
      ))}
    </span>
  )
}

/** Bulleted points, each with its own source chips. */
export function CitedList({ items, sources, empty }) {
  if (!items?.length) return empty ? <p className="text-slate-500">{empty}</p> : null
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

function InlineText({ text, sources }) {
  const parts = []
  let last = 0
  for (const match of text.matchAll(CITATION)) {
    if (match.index > last) parts.push(text.slice(last, match.index))
    const ids = match[1].split(',').map((n) => Number(n.trim()))
    parts.push(<Citations key={match.index} ids={ids} sources={sources} className="ml-0.5" />)
    last = match.index + match[0].length
  }
  parts.push(text.slice(last))
  return parts
}

/** Assistant text: paragraphs and "- " lists, with [n] markers rendered as source links. */
export function CitedText({ text, sources }) {
  const blocks = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    const previous = blocks.at(-1)
    if (!trimmed) {
      if (previous) previous.closed = true
    } else if (/^[-•*]\s+/.test(trimmed)) {
      const item = trimmed.replace(/^[-•*]\s+/, '')
      if (previous?.type === 'list' && !previous.closed) previous.items.push(item)
      else blocks.push({ type: 'list', items: [item] })
    } else if (previous?.type === 'paragraph' && !previous.closed) {
      previous.lines.push(trimmed)
    } else {
      blocks.push({ type: 'paragraph', lines: [trimmed] })
    }
  }

  return (
    <div className="space-y-3">
      {blocks.map((block, index) =>
        block.type === 'list' ? (
          <ul key={index} className="list-disc space-y-1 pl-5">
            {block.items.map((item, i) => (
              <li key={i}>
                <InlineText text={item} sources={sources} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={index}>
            <InlineText text={block.lines.join(' ')} sources={sources} />
          </p>
        ),
      )}
    </div>
  )
}
