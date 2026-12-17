import { describe, expect, it } from 'vitest'

import { uuidV5 } from './uuid-v5'

describe('uuidV5', () => {
  it('matches the RFC 9562 example (DNS namespace, www.example.com)', async () => {
    await expect(
      uuidV5('www.example.com', '6ba7b810-9dad-11d1-80b4-00c04fd430c8'),
    ).resolves.toBe('2ed6657d-e927-568b-95e1-2665a8aea6a2')
  })

  it('matches Python uuid.uuid5 for a session-style name', async () => {
    await expect(
      uuidV5(
        '00000000-0000-0000-0000-00000000b121/3',
        '86df1555-2254-4943-bcec-2f2e9dc20694',
      ),
    ).resolves.toBe('3e220f87-094b-5d8f-83d7-e99e614ac6a4')
  })

  it('accepts an upper-case namespace', async () => {
    await expect(
      uuidV5('www.example.com', '6BA7B810-9DAD-11D1-80B4-00C04FD430C8'),
    ).resolves.toBe('2ed6657d-e927-568b-95e1-2665a8aea6a2')
  })

  it('rejects a namespace that is not a UUID', async () => {
    await expect(uuidV5('x', 'not-a-uuid')).rejects.toThrow()
  })
})
