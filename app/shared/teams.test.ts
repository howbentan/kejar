import { describe, expect, it } from 'vitest'
import { validateTeams } from './teams.js'

describe('validateTeams', () => {
  it('needs a chaser', () => {
    expect(validateTeams({ a: 'runner', b: 'runner' })).toEqual(['Need at least 1 Kejar'])
  })
  it('needs two runners and no more chasers than runners', () => {
    expect(validateTeams({ a: 'chaser', b: 'chaser', c: 'runner' })).toEqual([
      'Need at least 2 Dikejar',
      'More Kejar than Dikejar',
    ])
  })
  it('accepts one chaser and two runners', () => {
    expect(validateTeams({ a: 'chaser', b: 'runner', c: 'runner' })).toEqual([])
  })
})
