import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules() })
const load = async () => (await import('../site')).SITE_URL

describe('adresse publique du site', () => {
  it('prend NEXT_PUBLIC_SITE_URL en priorité', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://aitech.example')
    expect(await load()).toContain('aitech.example')
  })
  it('retombe sur localhost sans configuration et ne cite aucun domaine de dev', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', ''); vi.stubEnv('VERCEL_URL', ''); vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', '')
    const u = await load()
    expect(u).toBe('http://localhost:3000')
    expect(u).not.toContain('vercel.app')
  })
})
