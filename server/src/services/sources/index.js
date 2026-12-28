import { grantsGov } from './grantsGov.js'
import { samGov } from './samGov.js'

export const sources = { [grantsGov.key]: grantsGov, [samGov.key]: samGov }

export function getSource(key) {
  return sources[key]
}

export function configuredSources() {
  return Object.values(sources).filter((source) => source.isConfigured())
}
