/** The source Session's list of side Q&A conversations, folded from its own linked records. */
import { z } from 'zod'
import { brandString } from '@deepseek-ai/dsh-brand'
import { appendPluginRecord, pluginRecordOf } from '@deepseek-ai/dsh-session-store'
import type { Session, SessionEvent, SessionHeader, SessionId } from '@deepseek-ai/dsh-session'
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import type { SideQaLinkedRecord, SideQaLinkedRecordType } from './types.ts'

/** The record name; one constant so the writer and the fold agree. */
export const LINKED_RECORD: SideQaLinkedRecordType = 'plugin:client-ui-side-qa/linked'

/** Host fold state: the Session the records must name as their source, and the child ids found. */
export interface SideQaSessionsState {
  readonly self: SessionId
  readonly ids: readonly SessionId[]
}

const sessionIdSchema = z.string().min(1).transform(value => brandString<SessionId>(value))
const recordSchema: z.ZodType<SideQaLinkedRecord> = z.object({
  sourceId: sessionIdSchema,
  childId: sessionIdSchema,
  childCreatedAt: z.number(),
}).strict()
const stateSchema: z.ZodType<SideQaSessionsState> = z.object({
  self: sessionIdSchema,
  ids: z.array(sessionIdSchema),
}).strict()

/** Side Q&A children a Session created, in creation order; inherited records naming another source are skipped. */
export const sideQaSessionsProjection = {
  key: 'sideQaSessions',
  stateVersion: 1,
  stateSchema,
  init: (header: SessionHeader): SideQaSessionsState => ({ self: header.id, ids: [] }),
  apply: (state: SideQaSessionsState, event: SessionEvent): SideQaSessionsState => {
    const record = pluginRecordOf(event)
    if (record?.type !== LINKED_RECORD) return state
    const parsed = recordSchema.safeParse(record.data)
    if (!parsed.success || parsed.data.sourceId !== state.self || state.ids.includes(parsed.data.childId)) return state
    return { ...state, ids: [...state.ids, parsed.data.childId] }
  },
  wire: { viewSchema: z.array(sessionIdSchema), view: (state: SideQaSessionsState): SessionId[] => [...state.ids] },
} satisfies ProjectionDefinition<'sideQaSessions', SideQaSessionsState>

/**
 * Record a side Q&A child on its source Session.
 * @param source - resident source Session.
 * @param child - created side Session header.
 */
export function recordSideQaSession(source: Session, child: SessionHeader): void {
  appendPluginRecord(source, LINKED_RECORD, {
    sourceId: source.id,
    childId: child.id,
    childCreatedAt: child.createdAt,
  })
}
