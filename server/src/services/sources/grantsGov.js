import { parseDashedDate, parseUsDate } from '../../lib/dates.js'
import { htmlToText } from '../../lib/html.js'
import { fetchJson } from '../../lib/http.js'

const API_BASE = 'https://api.grants.gov/v1/api'
const ATTACHMENT_URL = 'https://apply07.grants.gov/grantsws/rest/opportunity/att/download'
const DETAIL_PAGE_URL = 'https://www.grants.gov/search-results-detail'
const PAGE_SIZE = 1000

const toArray = (value) => (Array.isArray(value) ? value : value ? [value] : [])
const descriptions = (value) =>
  toArray(value)
    .map((item) => item?.description?.trim())
    .filter(Boolean)
const toNumber = (value) => {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : undefined
}

async function callApi(path, body) {
  const payload = await fetchJson(`${API_BASE}/${path}`, {
    method: 'POST',
    body,
    timeoutMs: 60_000,
  })
  if (payload?.errorcode !== 0) {
    throw new Error(`Grants.gov ${path} failed: ${payload?.msg ?? 'unknown error'}`)
  }
  return payload.data
}

export function normalizeSearchHit(hit) {
  const closeDate = parseUsDate(hit.closeDate)
  return {
    source: 'grants_gov',
    sourceId: String(hit.id),
    type: 'grant',
    noticeType: hit.docType === 'forecast' ? 'Forecast' : 'Grant opportunity',
    status: hit.oppStatus === 'forecasted' ? 'forecasted' : 'open',
    title: hit.title?.trim(),
    number: hit.number,
    agency: hit.agency,
    postedDate: parseUsDate(hit.openDate),
    ...(closeDate && { closeDate }),
    assistanceListings: toArray(hit.cfdaList),
    sourceUrl: `${DETAIL_PAGE_URL}/${hit.id}`,
  }
}

// The link field sometimes holds text such as "N/A" or a bare domain ("neup.gov").
export function toWebLink(value) {
  const text = value?.trim() ?? ''
  if (/^https?:\/\/\S+$/i.test(text)) return text
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(text)) return `https://${text}`
  return undefined
}

export function normalizeDetails(data) {
  const details = data.synopsis ?? data.forecast ?? {}

  const documents = toArray(data.synopsisAttachmentFolders).flatMap((folder) =>
    toArray(folder.synopsisAttachments).map((file) => ({
      name: file.fileName,
      description: file.fileDescription || folder.folderType,
      url: `${ATTACHMENT_URL}/${file.id}`,
      mimeType: file.mimeType,
      sizeBytes: toNumber(file.fileLobSize),
    })),
  )
  const announcementUrl = toWebLink(details.fundingDescLinkUrl)
  if (announcementUrl) {
    documents.unshift({
      name: details.fundingDescLinkDesc?.trim() || 'Full announcement',
      description: 'Link to the full announcement on the agency website',
      url: announcementUrl,
    })
  }

  const contactName = details.agencyContactName || details.agencyContactDesc
  const contact = {
    name: contactName?.trim(),
    email: details.agencyContactEmail?.trim(),
    phone: details.agencyContactPhone?.trim(),
  }

  const closeDate =
    parseDashedDate(details.responseDateStr) ??
    parseDashedDate(details.estApplicationResponseDateStr)
  const archiveDate = parseDashedDate(details.archiveDateStr)

  return {
    description: htmlToText(details.synopsisDesc ?? details.forecastDesc),
    eligibility: htmlToText(details.applicantEligibilityDesc),
    applicantTypes: descriptions(details.applicantTypes),
    fundingInstruments: descriptions(details.fundingInstruments),
    categories: descriptions(details.fundingActivityCategories),
    award: {
      floor: toNumber(details.awardFloor),
      ceiling: toNumber(details.awardCeiling),
      estimatedTotal: toNumber(details.estimatedFunding),
      numberOfAwards: toNumber(details.numberOfAwards),
    },
    contacts: contact.name || contact.email || contact.phone ? [contact] : [],
    documents: documents.filter((doc) => doc.name && doc.url),
    ...(closeDate && { closeDate }),
    ...(archiveDate && { archiveDate }),
  }
}

export const grantsGov = {
  key: 'grants_gov',
  label: 'Grants.gov',
  isConfigured: () => true,
  intervalHours: 6,
  // Each sync covers every posted and forecasted opportunity, so anything not returned has closed.
  fullSnapshot: true,
  enrichDuringSync: true,

  async *fetchAll() {
    let start = 0
    let total = Infinity
    while (start < total) {
      const data = await callApi('search2', {
        oppStatuses: 'forecasted|posted',
        rows: PAGE_SIZE,
        startRecordNum: start,
      })
      total = data.hitCount ?? 0
      const hits = toArray(data.oppHits)
      if (!hits.length) break
      yield hits.map(normalizeSearchHit).filter((item) => item.title)
      start += hits.length
    }
  },

  async fetchDetails(opportunity) {
    const data = await callApi('fetchOpportunity', { opportunityId: Number(opportunity.sourceId) })
    return normalizeDetails(data)
  },
}
