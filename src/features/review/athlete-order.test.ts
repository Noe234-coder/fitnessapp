import { describe, expect, it } from 'vitest'

import { orderForReview } from './athlete-order'

const athlete = (id: string, isSelf = false) => ({ id, isSelf })

describe('orderForReview', () => {
  it('puts himself first, then pending check-ins, keeping the name order', () => {
    const list = [
      athlete('t1', true),
      athlete('ana'),
      athlete('bea'),
      athlete('carlos'),
      athlete('dani'),
    ]
    expect(
      orderForReview(list, new Set(['dani', 'bea'])).map((row) => row.id),
    ).toEqual(['t1', 'bea', 'dani', 'ana', 'carlos'])
  })

  it('keeps himself first even when only others have pending check-ins', () => {
    const list = [athlete('t1', true), athlete('ana')]
    expect(orderForReview(list, new Set(['ana'])).map((row) => row.id)).toEqual(
      ['t1', 'ana'],
    )
  })
})
