import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { htmlToText } from '../src/lib/html.js'
import {
  normalizeDetails,
  normalizeSearchHit,
  toWebLink,
} from '../src/services/sources/grantsGov.js'
import { normalizeNotice } from '../src/services/sources/samGov.js'

describe('htmlToText', () => {
  it('strips tags, keeps paragraph breaks and list items, and decodes entities', () => {
    const text = htmlToText(
      '<p>Funding for <strong>AI &amp; cybersecurity</strong>.</p><ul><li>One</li><li>Two&#39;s</li></ul><script>alert(1)</script>',
    )
    assert.equal(text, "Funding for AI & cybersecurity.\n• One\n• Two's")
  })

  it('returns an empty string for empty input', () => {
    assert.equal(htmlToText(null), '')
  })
})

describe('Grants.gov normalization', () => {
  it('maps a search hit to an opportunity', () => {
    const item = normalizeSearchHit({
      id: '361238',
      number: '26-503',
      title: ' CyberAI SFS ',
      agency: 'U.S. National Science Foundation',
      openDate: '02/04/2026',
      closeDate: '04/05/2027',
      oppStatus: 'posted',
      docType: 'synopsis',
      cfdaList: ['47.076'],
    })
    assert.equal(item.sourceId, '361238')
    assert.equal(item.type, 'grant')
    assert.equal(item.status, 'open')
    assert.equal(item.title, 'CyberAI SFS')
    assert.equal(item.closeDate.toISOString(), '2027-04-05T00:00:00.000Z')
    assert.equal(item.sourceUrl, 'https://www.grants.gov/search-results-detail/361238')
  })

  it('treats forecasts without a close date as forecasted and omits the date', () => {
    const item = normalizeSearchHit({
      id: '355824',
      title: 'Forecast',
      openDate: '08/01/2024',
      closeDate: '',
      oppStatus: 'forecasted',
      docType: 'forecast',
    })
    assert.equal(item.status, 'forecasted')
    assert.equal('closeDate' in item, false)
  })

  it('maps synopsis details including attachments and award amounts', () => {
    const details = normalizeDetails({
      synopsis: {
        synopsisDesc: '<p>Program description</p>',
        applicantEligibilityDesc: 'Universities only',
        applicantTypes: { id: '25', description: 'Others' },
        fundingInstruments: [{ id: 'G', description: 'Grant' }],
        fundingActivityCategories: { id: 'ST', description: 'Science and Technology' },
        awardCeiling: '2500000',
        awardFloor: '300000',
        estimatedFunding: '0',
        numberOfAwards: '25',
        agencyContactEmail: 'grants@example.gov',
        fundingDescLinkUrl: 'https://agency.example.gov/announcement',
        responseDateStr: '2027-04-05-00-00-00',
      },
      synopsisAttachmentFolders: [
        {
          folderType: 'Full Announcement',
          synopsisAttachments: [
            {
              id: 343853,
              fileName: 'announcement.pdf',
              mimeType: 'application/pdf',
              fileLobSize: 422,
            },
          ],
        },
      ],
    })
    assert.equal(details.description, 'Program description')
    assert.deepEqual(details.applicantTypes, ['Others'])
    assert.deepEqual(details.fundingInstruments, ['Grant'])
    assert.equal(details.award.ceiling, 2500000)
    assert.equal(details.award.estimatedTotal, undefined)
    assert.equal(details.award.numberOfAwards, 25)
    assert.equal(details.documents.length, 2)
    assert.equal(details.documents[0].url, 'https://agency.example.gov/announcement')
    assert.equal(
      details.documents[1].url,
      'https://apply07.grants.gov/grantsws/rest/opportunity/att/download/343853',
    )
    assert.equal(details.closeDate.toISOString(), '2027-04-05T00:00:00.000Z')
  })

  it('ignores announcement links that are not web addresses', () => {
    const details = normalizeDetails({
      synopsis: { fundingDescLinkUrl: 'N/A', fundingDescLinkDesc: 'N/A' },
    })
    assert.deepEqual(details.documents, [])
  })

  it('turns bare domains into links and rejects free text', () => {
    assert.equal(toWebLink(' neup.gov '), 'https://neup.gov')
    assert.equal(toWebLink('my.nps.edu/web/research/home'), 'https://my.nps.edu/web/research/home')
    assert.equal(toWebLink('https://agency.gov/a?b=1'), 'https://agency.gov/a?b=1')
    assert.equal(toWebLink('See Invitation Letter'), undefined)
    assert.equal(toWebLink('Not Applicable'), undefined)
  })

  it('reads forecast details', () => {
    const details = normalizeDetails({
      forecast: {
        forecastDesc: 'Planned program',
        estApplicationResponseDateStr: '2027-01-15-00-00-00',
      },
    })
    assert.equal(details.description, 'Planned program')
    assert.equal(details.closeDate.toISOString(), '2027-01-15T00:00:00.000Z')
  })
})

describe('SAM.gov normalization', () => {
  it('maps a contract notice', () => {
    const item = normalizeNotice({
      noticeId: 'abc123',
      title: 'Network Security Services',
      solicitationNumber: 'W123-26-R-0001',
      fullParentPathName: 'DEPT OF DEFENSE.DEPT OF THE ARMY.ACC-APG',
      postedDate: '2026-12-01',
      type: 'Solicitation',
      responseDeadLine: '2027-01-15T17:00:00-05:00',
      naicsCode: '541512',
      typeOfSetAsideDescription: 'Total Small Business Set-Aside',
      active: 'Yes',
      placeOfPerformance: { city: { name: 'Aberdeen' }, state: { code: 'MD' }, zip: '21005' },
      pointOfContact: [{ fullName: 'Jane Doe', email: 'jane@example.gov' }],
      resourceLinks: ['https://sam.gov/files/1'],
      description: 'https://api.sam.gov/prod/opportunities/v1/noticedesc?noticeid=abc123',
      uiLink: 'https://sam.gov/opp/abc123/view',
    })
    assert.equal(item.type, 'contract')
    assert.equal(item.status, 'open')
    assert.equal(item.agency, 'DEPT OF DEFENSE')
    assert.equal(item.office, 'ACC-APG')
    assert.deepEqual(item.naicsCodes, ['541512'])
    assert.equal(item.location.state, 'MD')
    assert.equal(item.closeDate.toISOString(), '2027-01-15T22:00:00.000Z')
    assert.equal(item.contacts[0].email, 'jane@example.gov')
    assert.ok(item.descriptionUrl.includes('noticedesc'))
    assert.equal(item.sourceUrl, 'https://sam.gov/opp/abc123/view')
  })
})
