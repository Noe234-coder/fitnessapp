import { describe, expect, it } from 'vitest'

import {
  NAME_MAX_LENGTH,
  parseExerciseForm,
  parseLibraryName,
} from './library-validation'

describe('parseLibraryName', () => {
  it('trims and accepts a name up to the limit', () => {
    expect(parseLibraryName('  Press banca ')).toEqual({ name: 'Press banca' })
    expect(parseLibraryName('x'.repeat(NAME_MAX_LENGTH))).toEqual({
      name: 'x'.repeat(NAME_MAX_LENGTH),
    })
  })

  it('rejects an empty or blank name', () => {
    expect(parseLibraryName('')).toEqual({ error: 'required' })
    expect(parseLibraryName('   ')).toEqual({ error: 'required' })
  })

  it('rejects a name over the limit', () => {
    expect(parseLibraryName('x'.repeat(NAME_MAX_LENGTH + 1))).toEqual({
      error: 'tooLong',
    })
  })
})

const valid = {
  name: 'Remo con barra',
  categoryId: 'c1',
  techniqueNotes: '  Espalda neutra  ',
  videoUrl: ' https://www.youtube.com/watch?v=abc ',
}

describe('parseExerciseForm', () => {
  it('returns trimmed values', () => {
    expect(parseExerciseForm(valid)).toEqual({
      exercise: {
        name: 'Remo con barra',
        movementCategoryId: 'c1',
        techniqueNotes: 'Espalda neutra',
        videoUrl: 'https://www.youtube.com/watch?v=abc',
      },
    })
  })

  it('turns blank optional fields into null', () => {
    expect(
      parseExerciseForm({
        name: 'Curl',
        categoryId: null,
        techniqueNotes: '  ',
        videoUrl: '',
      }),
    ).toEqual({
      exercise: {
        name: 'Curl',
        movementCategoryId: null,
        techniqueNotes: null,
        videoUrl: null,
      },
    })
  })

  it('reports name errors', () => {
    expect(parseExerciseForm({ ...valid, name: ' ' })).toEqual({
      errors: { name: 'required', videoUrl: null },
    })
  })

  it('accepts only http(s) video links', () => {
    for (const videoUrl of [
      'youtube.com/watch?v=abc',
      'javascript:alert(1)',
      'ftp://example.com/video',
      'https://',
    ]) {
      expect(parseExerciseForm({ ...valid, videoUrl })).toEqual({
        errors: { name: null, videoUrl: 'invalid' },
      })
    }
    expect(
      parseExerciseForm({ ...valid, videoUrl: 'http://example.com/v' }),
    ).toHaveProperty('exercise')
  })

  it('reports every error at once', () => {
    expect(parseExerciseForm({ ...valid, name: '', videoUrl: 'nope' })).toEqual(
      { errors: { name: 'required', videoUrl: 'invalid' } },
    )
  })
})
