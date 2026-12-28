/** Indexes AI response sources by their citation number. */
export function sourceMap(sources) {
  return new Map((sources ?? []).map((source) => [source.id, source]))
}
