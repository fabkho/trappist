import { describe, expect, it } from 'vitest'
import { PLATFORMS } from '../app/data/more'
import { EDIT_ROWS, editLink, groupOf, isEditRow, nameChips, rowOfRefusal, rowOfSection } from '../app/data/profileEdit'
import { profileEditCopy } from '../app/copy/profileEdit'

describe('the rows of Profil bearbeiten', () => {
  it('names every row once and words each of them', () => {
    expect(new Set(EDIT_ROWS).size).toBe(EDIT_ROWS.length)
    for (const row of [...EDIT_ROWS, 'birthday', 'language'] as const) {
      expect(profileEditCopy.rows[row]).toBeTruthy()
      expect(groupOf(row)).toBeTruthy()
    }
    // The five platforms each have a row and a sheet's words.
    for (const platform of PLATFORMS) expect(EDIT_ROWS).toContain(platform)
  })

  it('opens a row by ?feld=, and only a known one', () => {
    expect(editLink('job')).toBe('/profil/bearbeiten?feld=job')
    expect(editLink()).toBe('/profil/bearbeiten')
    expect(isEditRow('tiktok')).toBe(true)
    expect(isEditRow('birthday')).toBe(false)
    expect(isEditRow('x')).toBe(false)
    expect(isEditRow(undefined)).toBe(false)
  })

  it('leads an old section address to its first row', () => {
    expect(rowOfSection('photo')).toBe('photo')
    expect(rowOfSection('about')).toBe('name')
    expect(rowOfSection('bio')).toBe('bio')
    expect(rowOfSection('weekends-genre')).toBe('genres')
    expect(rowOfSection('top')).toBe('top')
    expect(rowOfSection('hate')).toBe('hate')
    expect(rowOfSection('more')).toBe('screens')
    expect(rowOfSection('nonsense')).toBeNull()
  })
})

describe('where a refusal stands', () => {
  it('files a refused write under its row by step and field', () => {
    expect(rowOfRefusal('about', 'birthDate')).toBe('birthday')
    expect(rowOfRefusal('about', 'job')).toBe('job')
    expect(rowOfRefusal('about', 'city')).toBe('city')
    // The second place lives in the Wohnort row: its sheet holds both fields.
    expect(rowOfRefusal('about', 'city2')).toBe('city')
    expect(rowOfRefusal('about', null)).toBe('name')
    expect(rowOfRefusal('bio', 'bio')).toBe('bio')
    expect(rowOfRefusal('weekends-genre', 'genreOther')).toBe('genres')
    expect(rowOfRefusal('top', 'books')).toBe('top')
    expect(rowOfRefusal('hate', 'books')).toBe('hate')
    expect(rowOfRefusal('more', 'books')).toBe('sub')
    expect(rowOfRefusal('more', 'readingLanguage')).toBe('language')
    expect(rowOfRefusal('more', 'hobbyOther')).toBe('hobbies')
    expect(rowOfRefusal('more', 'tiktok')).toBe('tiktok')
    expect(rowOfRefusal('more', null)).toBe('screens')
  })

  it('puts it under its row\'s group', () => {
    expect(groupOf(rowOfRefusal('more', 'reado'))).toBe('links')
    expect(groupOf(rowOfRefusal('about', 'birthDate'))).toBe('about')
    expect(groupOf(rowOfRefusal('top', 'books'))).toBe('books')
    expect(groupOf('language')).toBe('read')
  })
})

describe('the name chips under an empty platform', () => {
  it('offers the names she gave elsewhere, normalised, at most two', () => {
    expect(nameChips('tiktok', { instagram: '@Lena.Liest', reado: 'lena_liest', fable: 'lena-123456' })).toEqual([
      'lena_liest',
      'lena.liest',
    ])
    // A pasted address is cut down to the name.
    expect(nameChips('tiktok', { instagram: 'https://www.instagram.com/lena.liest/?igsh=x' })).toEqual(['lena.liest'])
  })

  it('offers nothing into a filled field, into Goodreads, or from a Goodreads entry', () => {
    expect(nameChips('tiktok', { tiktok: 'x_y', instagram: 'lena' })).toEqual([])
    expect(nameChips('goodreads', { instagram: 'lena' })).toEqual([])
    expect(nameChips('fable', { instagram: 'lena' })).toEqual([])
    expect(nameChips('bookie', { instagram: 'lena' })).toEqual([])
    expect(nameChips('tiktok', { goodreads: 'https://www.goodreads.com/lena' })).toEqual([])
    expect(nameChips('tiktok', {})).toEqual([])
  })

  it('leaves out a name the platform would not take', () => {
    // READO has no use for a name with a blank or a "@" in it, TikTok none for a hyphen.
    expect(nameChips('tiktok', { reado: 'lena-liest', instagram: 'lena.liest' })).toEqual(['lena.liest'])
    expect(nameChips('tiktok', { reado: 'lena-liest' })).toEqual([])
  })

  it('shows a name once when two platforms hold the same', () => {
    expect(nameChips('reado', { instagram: 'lena', tiktok: 'lena' })).toEqual(['lena'])
  })
})
