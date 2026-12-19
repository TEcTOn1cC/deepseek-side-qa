/** Ordinary Session references owned by side Q&A Sidebar resources. */
import type { ISessions, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ResourceProvider } from '@deepseek-ai/dsh-client-resources/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { RemoteError, remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'

/** Resource prefix for a side Q&A session; the remainder is the encoded child Session identity. */
export const SIDEQA_ADDRESS = 'dsh-resource://sideqa/session/'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    sideqa: unknown
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface ResourceProtocolMap {
    sideqa: SessionReference
  }
}

/**
 * Address a side Q&A child without retaining it.
 * @param id - durable child Session identity.
 * @returns canonical Sidebar resource address.
 */
export function sideqaAddress(id: SessionId): string {
  return `${SIDEQA_ADDRESS}${encodeURIComponent(id)}`
}

/**
 * Parse a Sidebar address at the resource input boundary.
 * @param address - candidate resource address.
 * @returns the child Session identity, or undefined for malformed or foreign addresses.
 */
export function parseSideqaAddress(address: string): SessionId | undefined {
  if (!address.startsWith(SIDEQA_ADDRESS)) return undefined
  const encoded = address.slice(SIDEQA_ADDRESS.length)
  if (encoded === '' || /[/?#]/u.test(encoded)) return undefined
  try {
    return decodeURIComponent(encoded) as SessionId
  } catch (_invalidEncoding) {
    return undefined
  }
}

/** Archive check and tab-close callback for {@link sideqaResourceProvider}. */
export interface SideqaArchiveGuard {
  readonly isArchived: (id: SessionId) => boolean
  readonly onArchived: (id: SessionId) => void
}

/**
 * Retain the side Q&A child Session with its `conversation` facet while its resource is mounted.
 * Releasing never cancels the Host Agent. Acquisition failures and malformed addresses yield a failure frame.
 * @param sessions - ordinary Session reference owner.
 * @param archive - optional archive check that skips retaining archived children and closes their tabs.
 * @returns the resource provider.
 */
export function sideqaResourceProvider(
  sessions: Pick<ISessions, 'retain'>,
  archive?: SideqaArchiveGuard,
): ResourceProvider<'sideqa'> {
  return {
    protocol: 'sideqa',
    async *open(address, { signal }) {
      const id = parseSideqaAddress(address)
      if (id === undefined) {
        yield { ok: false, error: new RemoteError('gateway/bad-request', `sideqa: invalid resource address "${address}"`, {}) }
        return
      }
      if (signal.aborted) return
      if (archive?.isArchived(id) === true) {
        queueMicrotask(() => {
          if (!signal.aborted) archive.onArchived(id)
        })
        return
      }
      let reference: SessionReference
      try {
        reference = sessions.retain(id, { source: 'sideqa', facets: { conversation: true }, signal })
      } catch (error) {
        yield {
          ok: false,
          error: remoteErrorOf(error)
            ?? new RemoteError('gateway/internal', error instanceof Error ? error.message : String(error), {}),
        }
        return
      }
      try {
        yield { ok: true, value: reference }
        await new Promise<void>((resolve) => {
          if (signal.aborted) resolve()
          else signal.addEventListener('abort', () => { resolve() }, { once: true })
        })
      } finally {
        reference.release()
      }
    },
  }
}
