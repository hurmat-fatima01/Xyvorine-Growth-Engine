import * as opportunityService from '../services/opportunity.service.js'
import { isSaved, withSavedFlags } from '../services/saved.service.js'

export async function search(req, res) {
  const result = await opportunityService.searchOpportunities(req.valid.query, {
    userId: req.user.id,
  })
  res.json({ data: { ...result, items: await withSavedFlags(req.user.id, result.items) } })
}

export async function facets(req, res) {
  res.json({ data: await opportunityService.getFacets() })
}

export async function getById(req, res) {
  const [opportunity, saved] = await Promise.all([
    opportunityService.getOpportunity(req.valid.params.id),
    isSaved(req.user.id, req.valid.params.id),
  ])
  res.json({ data: { opportunity, saved } })
}

export async function recentSearches(req, res) {
  const searches = await opportunityService.recentSearches(req.user.id)
  res.json({ data: { searches } })
}
