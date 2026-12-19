/** Session panel activity projection and status icon for side Q&A children. */
import type { ReactNode } from 'react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionPanelActivityItem } from '@deepseek-ai/dsh-client-ui-session-panel/client'
import type { SessionStatus, SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '../types.ts'

const NO_CHILDREN: readonly SessionId[] = []
const WAITING_KINDS: ReadonlySet<string> = new Set(['approval', 'plan-review', 'question'])

/** Resolve a side Q&A child's status dot state. */
function sideqaDotState(status: SessionStatus | undefined, running: boolean): 'warning' | 'ongoing' | 'idle' {
  if (status?.pendingInteraction !== undefined && WAITING_KINDS.has(status.pendingInteraction.kind)) return 'warning'
  return (status?.running ?? running) ? 'ongoing' : 'idle'
}

/** Decorative 16px side Q&A glyph rendered in the Session island's keyed activity icon slot. */
export function SideqaActivityIcon(): ReactNode {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2.7 7.9C2.7 5 5 2.9 7.9 2.9C10.8 2.9 13.1 5 13.1 7.8C13.1 10.6 10.9 12.7 8.1 12.7H4.8L2.8 14.2L2.7 7.9Z" stroke="currentColor" strokeWidth="1.4" />
      <path d="M6.6 6.4C6.6 5.7 7.1 5.2 7.8 5.2C8.5 5.2 9 5.7 9 6.3C9 6.8 8.7 7.1 8.3 7.4C8 7.6 7.8 7.9 7.8 8.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="7.8" cy="10.2" r="0.8" fill="currentColor" />
    </svg>
  )
}

/**
 * Project one Session's unarchived side Q&A children into `SessionPanelActivityItem` rows.
 * @param projections - projection snapshots by Session.
 * @param summaries - Session list rows by id.
 * @param statuses - live Session statuses.
 * @param sessionId - source Session id.
 * @param openHandler - memoized open-handler resolver.
 * @param archivedSessionIds - archived Session ids to omit.
 * @returns one activity per resolved unarchived side Q&A child.
 */
export function sideqaActivities(
  projections: SessionListState['projectionsBySession'],
  summaries: SessionListState['byId'],
  statuses: SessionStatusSnapshot,
  sessionId: SessionId,
  openHandler: (childId: SessionId) => () => void,
  archivedSessionIds?: readonly SessionId[],
): SessionPanelActivityItem[] {
  const archived = archivedSessionIds === undefined ? undefined : new Set(archivedSessionIds)
  const ids = projections[sessionId]?.values.sideQaSessions ?? NO_CHILDREN
  const rows: SessionPanelActivityItem[] = []
  for (const childId of ids) {
    if (archived?.has(childId)) continue
    const summary = summaries[childId]
    if (summary === undefined) continue
    const dot = sideqaDotState(statuses.get(childId), summary.running)
    let status: SessionPanelActivityItem['status'] = 'done'
    if (dot === 'warning') status = 'attention'
    else if (dot === 'ongoing') status = 'running'
    rows.push({
      id: childId,
      status,
      text: summary.displayTitle,
      time: summary.updatedAt,
      action: { kind: 'goto', onClick: openHandler(childId) },
      details: { title: summary.displayTitle },
    })
  }
  return rows
}
