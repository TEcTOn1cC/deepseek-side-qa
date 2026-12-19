/** Host check-and-archive for a side Q&A session closed before any usage event. */
import type { Context } from '@deepseek-ai/cordis'
import { SessionLogOffset } from '@deepseek-ai/dsh-session'
import type { SessionEvent, SessionId, UserMessage } from '@deepseek-ai/dsh-session'
import { SessionQueryError, type SessionObservation } from '@deepseek-ai/dsh-session-query'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-workspace'
import type { SideQaArchiveUnusedValue } from './types.ts'

function isUserPrompt(message: UserMessage): boolean {
  return message.source.kind === 'user'
}

/**
 * Whether one Session event represents user or turn activity in a side Q&A session.
 * @param event - Session event to classify.
 * @returns true for a started turn, user message, logged command, compaction, or user inbox prompt.
 */
export function isSideQaUsageEvent(event: SessionEvent): boolean {
  switch (event.type) {
    case 'turn/start':
    case 'user/message':
    case 'command/run':
      return true
    case 'agent/inbox/spliced':
      return event.data.inserted.some(isUserPrompt)
    default:
      return event.type.startsWith('compaction/')
  }
}

async function readOwnEvents(ctx: Context, sessionId: SessionId): Promise<readonly SessionEvent[]> {
  let observed: SessionObservation
  try {
    observed = await ctx.sessionQuery.observeSession(sessionId, { projectionMode: 'none' })
  } catch (error) {
    if (error instanceof SessionQueryError && error.code === 'SESSION_QUERY_SESSION_NOT_FOUND') {
      throw new RemoteError('session/not-found', `session "${sessionId}" not found`, { sessionId })
    }
    throw new RemoteError('gateway/internal', `unused check unavailable for session "${sessionId}": ${String(error)}`, {})
  }
  using child = observed
  if (child.header.origin !== 'side') {
    throw new RemoteError('gateway/bad-request', 'only a side session can be auto-archived as unused', {})
  }
  if (child.cursor < child.inheritedEventCount) return []
  try {
    return await child.data.readEvents(child.inheritedEventCount, SessionLogOffset(child.cursor + 1))
  } catch (error) {
    throw new RemoteError('gateway/internal', `unused check unavailable for session "${sessionId}": ${String(error)}`, {})
  }
}

/**
 * Archive one side Q&A session when its Host log contains no usage event.
 * @param ctx - Host context carrying the Session query and Workspace services.
 * @param sessionId - side Q&A Session identity.
 * @returns whether the Host archived the session.
 */
export async function archiveUnusedSideQaSession(
  ctx: Context,
  sessionId: SessionId,
): Promise<SideQaArchiveUnusedValue> {
  if (ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)) return { archived: false }
  const ownEvents = await readOwnEvents(ctx, sessionId)
  if (ownEvents.some(isSideQaUsageEvent)) return { archived: false }
  try {
    await ctx.workspaceRegistry.archiveSession(sessionId)
  } catch (error) {
    if (error instanceof Error && error.name === 'WorkspaceActiveSessionError') return { archived: false }
    if (error instanceof Error && error.name === 'WorkspaceUnknownSessionError') {
      throw new RemoteError('session/not-found', error.message, { sessionId }, { cause: error })
    }
    throw new RemoteError('gateway/internal', `failed to archive unused session "${sessionId}": ${String(error)}`, {})
  }
  return { archived: true }
}
