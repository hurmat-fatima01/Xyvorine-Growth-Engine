import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  checkOpportunity,
  matchLevel,
  profilePrograms,
  setAsideRequirement,
  stateCode,
} from '../src/services/matchRules.js'

const profile = (overrides = {}) => ({
  naicsCodes: ['541512'],
  certifications: [],
  size: '11-50',
  location: { state: 'Virginia' },
  ...overrides,
})

const tones = (result) => result.reasons.map((reason) => reason.tone)

describe('match rules', () => {
  it('reads certification names in the forms businesses write them', () => {
    assert.deepEqual(
      [...profilePrograms(['SBA 8(a)', 'HUBZone certified', 'Service-Disabled Veteran-Owned'])],
      ['8a', 'hubzone', 'sdvosb', 'vosb'],
    )
    assert.deepEqual([...profilePrograms(['EDWOSB'])], ['edwosb', 'wosb'])
    assert.equal(profilePrograms(['ISO 9001']).size, 0)
  })

  it('classifies SAM.gov set-aside descriptions', () => {
    assert.deepEqual(setAsideRequirement('Small Business Set Aside - Total'), {
      kind: 'small',
      partial: false,
    })
    assert.equal(setAsideRequirement('No Set aside used'), null)
    assert.equal(setAsideRequirement('8(a) Sole Source (FAR 19.8)').program, '8a')
    assert.equal(
      setAsideRequirement('Historically Underutilized Business (HUBZone) Set-Aside (FAR 19.13)')
        .program,
      'hubzone',
    )
    assert.equal(
      setAsideRequirement(
        'Service-Disabled Veteran-Owned Small Business (SDVOSB) Set-Aside (FAR 19.14)',
      ).program,
      'sdvosb',
    )
    assert.equal(
      setAsideRequirement('SBA Certified Women-Owned Small Business (WOSB) Program Set-Aside')
        .program,
      'wosb',
    )
  })

  it('maps state names and codes', () => {
    assert.equal(stateCode('virginia'), 'VA')
    assert.equal(stateCode(' md '), 'MD')
    assert.equal(stateCode('Ontario'), undefined)
  })

  it('credits matching NAICS codes, set-asides held and local work', () => {
    const result = checkOpportunity(
      {
        type: 'contract',
        naicsCodes: ['541512'],
        setAside: 'Historically Underutilized Business (HUBZone) Set-Aside (FAR 19.13)',
        location: { state: 'VA' },
      },
      profile({ certifications: ['HUBZone'] }),
    )
    assert.deepEqual(tones(result), ['positive', 'positive', 'positive'])
    assert.equal(result.excluded, false)
    assert.ok(result.adjustment > 1.5)
  })

  it('flags set-asides the business does not hold and caps the level', () => {
    const result = checkOpportunity(
      { type: 'contract', setAside: '8(a) Set-Aside (FAR 19.8)' },
      profile(),
    )
    assert.equal(result.excluded, true)
    assert.match(result.reasons[0].text, /Reserved for 8\(a\) businesses/)
    assert.equal(matchLevel(10, 'contract', result), 'weak')
  })

  it('accepts EDWOSB firms for WOSB set-asides but not the reverse', () => {
    const wosb = { type: 'contract', setAside: 'SBA Certified Women-Owned Small Business (WOSB)' }
    assert.equal(checkOpportunity(wosb, profile({ certifications: ['EDWOSB'] })).excluded, false)
    const edwosb = { type: 'contract', setAside: 'Economically Disadvantaged WOSB (EDWOSB)' }
    assert.equal(checkOpportunity(edwosb, profile({ certifications: ['WOSB'] })).excluded, true)
  })

  it('asks larger businesses to check small business set-asides', () => {
    const result = checkOpportunity(
      { type: 'contract', setAside: 'Small Business Set Aside - Total' },
      profile({ size: '500+' }),
    )
    assert.deepEqual(tones(result), ['caution'])
  })

  it('reads grant applicant types', () => {
    const open = checkOpportunity(
      { type: 'grant', applicantTypes: ['Small businesses', 'State governments'] },
      profile(),
    )
    assert.equal(open.reasons[0].text, 'Small businesses can apply')

    const others = checkOpportunity(
      {
        type: 'grant',
        applicantTypes: [
          'Others (see text field entitled "Additional Information on Eligibility")',
        ],
      },
      profile(),
    )
    assert.deepEqual(tones(others), ['caution'])

    const governments = checkOpportunity(
      {
        type: 'grant',
        applicantTypes: ['State governments', 'County governments', 'Independent school districts'],
      },
      profile(),
    )
    assert.equal(governments.excluded, true)
    assert.equal(
      governments.reasons[0].text,
      'Open to state governments, county governments, independent school districts, not businesses',
    )
  })

  it('turns relevance and adjustments into levels', () => {
    const none = { adjustment: 0, excluded: false }
    assert.equal(matchLevel(4.2, 'contract', none), 'strong')
    assert.equal(matchLevel(3.4, 'contract', none), 'possible')
    assert.equal(matchLevel(3.4, 'grant', none), 'strong')
    assert.equal(matchLevel(2, 'grant', none), 'weak')
    assert.equal(matchLevel(2.5, 'grant', { adjustment: 0.8, excluded: false }), 'strong')
  })
})
