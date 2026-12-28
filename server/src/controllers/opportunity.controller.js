import * as opportunityService from '../services/opportunity.service.js'

export async function search(req, res) {
  const result = await opportunityService.searchOpportunities(req.valid.query, {
    userId: req.user.id,
  })
  res.json({ data: result })
}

export async function facets(req, res) {
  res.json({ data: await opportunityService.getFacets() })
}

export async function getById(req, res) {
  const opportunity = await opportunityService.getOpportunity(req.valid.params.id)
  res.json({ data: { opportunity } })
}

export async function recentSearches(req, res) {
  const searches = await opportunityService.recentSearches(req.user.id)
  res.json({ data: { searches } })
}
