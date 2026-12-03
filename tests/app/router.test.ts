import { describe, expect, it } from 'vitest'

import {
  VIEWS,
  isViewId,
  parseViewHash,
  viewMeta,
  viewPath,
} from '../../src/app/router'

describe('application router', () => {
  it('maps empty and unknown hashes to home', () => {
    expect(parseViewHash('')).toBe('home')
    expect(parseViewHash('#')).toBe('home')
    expect(parseViewHash('#/')).toBe('home')
    expect(parseViewHash('#/unknown')).toBe('home')
    expect(parseViewHash('#/send/extra')).toBe('home')
  })

  it('accepts slash and non-slash forms with a query', () => {
    expect(parseViewHash('#/send')).toBe('send')
    expect(parseViewHash('#send')).toBe('send')
    expect(parseViewHash('#/send?draft=1')).toBe('send')
    expect(parseViewHash('#/receive/')).toBe('receive')
  })

  it('exposes a unique path and label for every view', () => {
    const paths = VIEWS.map((view) => view.path)
    const labels = VIEWS.map((view) => view.label)
    expect(new Set(paths).size).toBe(paths.length)
    expect(new Set(labels).size).toBe(labels.length)
    expect(paths).toContain('#/settings')
    expect(viewPath('activity')).toBe('#/activity')
    expect(viewMeta('receive').title).toBe('Receive units')
  })

  it('names the activity route Sent payments without changing its id or path', () => {
    const meta = viewMeta('activity')
    expect(meta.id).toBe('activity')
    expect(meta.path).toBe('#/activity')
    expect(viewPath('activity')).toBe('#/activity')
    expect(parseViewHash('#/activity')).toBe('activity')
    expect(meta.label).toBe('Sent payments')
    expect(meta.title).toBe('Sent payments')
  })

  it('recognizes only known view ids', () => {
    expect(isViewId('send')).toBe(true)
    expect(isViewId('nope')).toBe(false)
    expect(isViewId(42)).toBe(false)
  })
})
