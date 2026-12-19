/** Persisted Conversation drafts never retain side Q&A context envelopes after scrubbing. */
import { describe, expect, it } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  CONTEXT_START,
  composeContextSubmission,
  scrubPersistedConversationContext,
  stripContextEnvelope,
  type ContextStorage,
} from '../src/client/context-persistence.ts'

const SESSION = 'session-side-qa-test' as SessionId
const KEY = `dsh.conversation.${SESSION}`
const ENVELOPE = `${CONTEXT_START}\n[选区 · 6 字符]\nSECRET\n[文件] src/app.ts\n</side-qa-context>`

function memoryStorage(initial: Record<string, string> = {}): ContextStorage & { readonly map: Map<string, string> } {
  const map = new Map(Object.entries(initial))
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value) },
    removeItem: (key) => { map.delete(key) },
  }
}

describe('stripContextEnvelope', () => {
  it('removes the envelope while keeping user text before and after it', () => {
    expect(stripContextEnvelope(`${ENVELOPE}\n\nMY_QUESTION`)).toBe('MY_QUESTION')
    expect(stripContextEnvelope(`BEFORE\n\n${ENVELOPE}\n\nAFTER`)).toBe('BEFORE\n\nAFTER')
  })

  it('leaves plain drafts intact without inventing content', () => {
    expect(stripContextEnvelope('  plain question  ')).toBe('plain question')
  })
})

describe('composeContextSubmission', () => {
  it('joins an in-memory envelope with the user question only at submit time', () => {
    expect(composeContextSubmission(ENVELOPE, 'MY_QUESTION')).toBe(`${ENVELOPE}\n\nMY_QUESTION`)
  })

  it('drops any legacy envelope already present in the draft before prepending', () => {
    expect(composeContextSubmission(ENVELOPE, `${ENVELOPE}\n\nMY_QUESTION`)).toBe(`${ENVELOPE}\n\nMY_QUESTION`)
  })

  it('keeps the envelope when the draft is empty', () => {
    expect(composeContextSubmission(ENVELOPE, '')).toBe(ENVELOPE)
  })
})

describe('scrubPersistedConversationContext', () => {
  it('rewrites a persisted draft to remove selection text while preserving the question', () => {
    const storage = memoryStorage({
      [KEY]: JSON.stringify({
        draft: { text: `${ENVELOPE}\n\nMY_QUESTION`, references: [] },
        view: null,
        viewRequest: null,
      }),
    })
    scrubPersistedConversationContext(SESSION, storage)
    const raw = storage.map.get(KEY)
    expect(raw).toBeDefined()
    expect(raw).not.toContain('SECRET')
    expect(raw).not.toContain(CONTEXT_START)
    expect(JSON.parse(raw ?? '{}').draft.text).toBe('MY_QUESTION')
  })

  it('removes the localStorage key entirely when only context was present', () => {
    const storage = memoryStorage({
      [KEY]: JSON.stringify({ draft: { text: ENVELOPE, references: [] }, view: null, viewRequest: null }),
    })
    scrubPersistedConversationContext(SESSION, storage)
    expect(storage.map.has(KEY)).toBe(false)
  })

  it('preserves a persisted view preference when stripping context', () => {
    const storage = memoryStorage({
      [KEY]: JSON.stringify({ draft: { text: ENVELOPE, references: [] }, view: 'chat', viewRequest: null }),
    })
    scrubPersistedConversationContext(SESSION, storage)
    expect(JSON.parse(storage.map.get(KEY) ?? '{}').view).toBe('chat')
    expect(storage.map.get(KEY)).not.toContain('SECRET')
  })

  it('does not rewrite entries without context markers', () => {
    const raw = JSON.stringify({ draft: { text: 'ordinary draft', references: [] }, view: null, viewRequest: null })
    const storage = memoryStorage({ [KEY]: raw })
    scrubPersistedConversationContext(SESSION, storage)
    expect(storage.map.get(KEY)).toBe(raw)
  })

  it('drops malformed persisted entries that still contain sensitive markers', () => {
    const storage = memoryStorage({ [KEY]: '{bad json with <side-qa-context> SECRET' })
    scrubPersistedConversationContext(SESSION, storage)
    expect(storage.map.has(KEY)).toBe(false)
  })
})
