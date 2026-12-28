import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import request from 'supertest'

describe('serving the built web app', () => {
  let app
  let dist

  before(async () => {
    dist = await mkdtemp(path.join(tmpdir(), 'xyvorine-dist-'))
    await mkdir(path.join(dist, 'assets'))
    await writeFile(path.join(dist, 'index.html'), '<!doctype html><div id="root"></div>')
    await writeFile(path.join(dist, 'assets', 'index-abc123.js'), 'console.log(1)')
    await writeFile(path.join(dist, 'favicon.svg'), '<svg></svg>')
    process.env.CLIENT_DIST_DIR = dist

    const { createApp } = await import('../src/app.js')
    app = createApp()
  })

  after(() => rm(dist, { recursive: true, force: true }))

  it('serves the app shell for page paths, revalidated on every load', async () => {
    for (const page of ['/', '/dashboard', '/opportunities/abc?q=x']) {
      const res = await request(app).get(page).expect(200)
      assert.match(res.text, /id="root"/)
      assert.equal(res.headers['cache-control'], 'no-cache')
    }
  })

  it('caches fingerprinted assets for good and other files briefly', async () => {
    const asset = await request(app).get('/assets/index-abc123.js').expect(200)
    assert.equal(asset.headers['cache-control'], 'public, max-age=31536000, immutable')
    const icon = await request(app).get('/favicon.svg').expect(200)
    assert.equal(icon.headers['cache-control'], 'no-cache')
  })

  it('keeps JSON 404s for unknown API paths', async () => {
    for (const apiPath of ['/api', '/api/nothing-here']) {
      const res = await request(app).get(apiPath).expect(404)
      assert.equal(res.body.error.code, 'NOT_FOUND')
    }
  })
})
