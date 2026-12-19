/** Context-envelope serialization boundary and localStorage scrub for side Q&A drafts. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** Opening marker of the side Q&A context envelope inside a composer draft. */
export const CONTEXT_START = '<side-qa-context>'

/** Closing marker of the side Q&A context envelope inside a composer draft. */
export const CONTEXT_END = '</side-qa-context>'

const CONVERSATION_STORAGE_PREFIX = 'dsh.conversation.'

/** Minimal browser storage surface used to remove context from persisted Conversation drafts. */
export interface ContextStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function defaultStorage(): ContextStorage | undefined {
  return typeof localStorage === 'undefined' ? undefined : localStorage
}

/**
 * Remove every side Q&A context envelope from a draft while preserving the user's remaining text.
 * @param draft - composer draft text that may contain one envelope block.
 * @returns draft text without any envelope block, trimmed at the joined edges.
 */
export function stripContextEnvelope(draft: string): string {
  const start = draft.indexOf(CONTEXT_START)
  if (start === -1) return draft.trim()
  const end = draft.indexOf(CONTEXT_END, start)
  if (end === -1) return draft.trim()
  const before = draft.slice(0, start).trimEnd()
  const after = draft.slice(end + CONTEXT_END.length).trimStart()
  if (before === '') return after.trim()
  if (after === '') return before.trim()
  return `${before}\n\n${after}`
}

/**
 * Compose the message text for one side Q&A submission from an in-memory envelope and the draft.
 * @param envelope - serialized context envelope for the attached selection/file items.
 * @param draft - current composer draft, possibly carrying a legacy envelope.
 * @returns the envelope followed by the user's question text.
 */
export function composeContextSubmission(envelope: string, draft: string): string {
  const base = stripContextEnvelope(draft)
  return base === '' ? envelope : `${envelope}\n\n${base}`
}

/**
 * Remove side Q&A context envelopes from the Conversation's persisted draft entry.
 * Context items live only in the panel's memory; scrubbing removes envelopes left
 * by an older draft or by the synchronous submit handoff so selections and file
 * markers never remain in localStorage.
 * @param sessionId - Session whose `dsh.conversation.<sessionId>` entry is scrubbed.
 * @param storage - optional storage implementation for tests; defaults to browser localStorage.
 */
export function scrubPersistedConversationContext(
  sessionId: SessionId,
  storage: ContextStorage | undefined = defaultStorage(),
): void {
  if (storage === undefined) return
  const key = `${CONVERSATION_STORAGE_PREFIX}${sessionId}`
  let raw: string | null
  try {
    raw = storage.getItem(key)
  } catch (_storageUnavailable) {
    // Unavailable storage holds no persisted context to scrub.
    return
  }
  if (raw === null || !raw.includes(CONTEXT_START)) return
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (_invalidJson) {
    try {
      storage.removeItem(key)
    } catch (_storageUnavailable) {
      // Storage teardown races can make removal unavailable; nothing further can be scrubbed.
    }
    return
  }
  if (!isRecord(parsed) || !isRecord(parsed.draft) || typeof parsed.draft.text !== 'string') {
    try {
      storage.removeItem(key)
    } catch (_storageUnavailable) {
      // Storage teardown races can make removal unavailable; nothing further can be scrubbed.
    }
    return
  }
  const draft = parsed.draft
  const text = parsed.draft.text
  if (!text.includes(CONTEXT_START)) return
  const stripped = stripContextEnvelope(text)
  const references = Array.isArray(draft.references) ? draft.references : []
  const quotes = Array.isArray(draft.quotes) ? draft.quotes : []
  const view = 'view' in parsed ? parsed.view : null
  const viewRequest = 'viewRequest' in parsed ? parsed.viewRequest : null
  const empty = stripped === ''
    && references.length === 0
    && quotes.length === 0
    && (view === null || view === undefined)
    && (viewRequest === null || viewRequest === undefined)
  try {
    if (empty) storage.removeItem(key)
    else storage.setItem(key, JSON.stringify({ ...parsed, draft: { ...draft, text: stripped } }))
  } catch (_storageUnavailable) {
    try {
      storage.removeItem(key)
    } catch (_storageTeardown) {
      // Storage teardown races can make removal unavailable; nothing further can be scrubbed.
    }
  }
}
