/**
 * Types both faces of the side Q&A plugin share: live configuration, the
 * `sideQa` Remote requests and values, and the source Session's record and
 * projection of side Q&A sessions it created. Types only.
 */
import type { Volatile } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/**
 * Live configuration shared by the Host and Client faces. Every field is
 * volatile so the browser receives it through its synced Config; no API key
 * or credential ever lives here (credentials stay in dsh settings).
 */
export interface SideQaConfig {
  /** Right-Sidebar tab title and the prefix of child Session initial titles. */
  tabTitle: Volatile<string>
  /** Provider route for new side sessions; empty follows dsh's default model. */
  defaultProvider: Volatile<string>
  /** Model id for new side sessions; empty follows dsh's default model. */
  defaultModel: Volatile<string>
  /** Reasoning effort for new side sessions; empty follows the adapter default. */
  defaultReasoningEffort: Volatile<string>
  /** Whether the ContextBar may attach browser text selections. */
  includeSelection: Volatile<boolean>
  /** Whether the ContextBar offers the current-file path input. */
  includeCurrentFile: Volatile<boolean>
  /** Maximum files attached to one side question. */
  maxContextFiles: Volatile<number>
  /** Maximum characters of attached selection text; longer text is truncated. */
  maxContextChars: Volatile<number>
  /** Whether the right-Sidebar tab body stays mounted while hidden. */
  keepMounted: Volatile<boolean>
  /** Whether closing the last tab archives a side session that has no usage event. */
  autoArchiveUnused: Volatile<boolean>
}

/** `sideQa.create` request: the main Session that owns the new side conversation. */
export interface SideQaCreateRequest {
  readonly parentSession: SessionId
  readonly titlePrefix?: string
}

/** `sideQa.create` value: the created blank side Session and any non-fatal setup warnings. */
export interface SideQaCreateValue {
  readonly sessionId: SessionId
  readonly defaultModelError?: string
  readonly workspaceAttachError?: string
}

/** `sideQa.archiveUnused` request: the side Session whose last tab closed. */
export interface SideQaArchiveUnusedRequest {
  readonly sessionId: SessionId
}

/** `sideQa.archiveUnused` value: whether the Host archived the unused side Session. */
export interface SideQaArchiveUnusedValue {
  readonly archived: boolean
}

/** Plain model selection carried over the plugin's own Remote. */
export interface SideQaModelSelection {
  readonly provider: string
  readonly model: string
  readonly reasoningEffort?: string
}

/** `sideQa.selectModel` request: one side Session and its plugin-local model selection. */
export interface SideQaSelectModelRequest extends SideQaModelSelection {
  readonly sessionId: SessionId
}

/** `sideQa.selectModel` value: the normalized selection recorded on the side Session. */
export interface SideQaSelectModelValue {
  readonly selected: SideQaModelSelection
}

/** Record name under which a source Session keeps each side Q&A child created from it. */
export type SideQaLinkedRecordType = 'plugin:client-ui-side-qa/linked'

/** One side Q&A child recorded on its source Session. */
export interface SideQaLinkedRecord {
  readonly sourceId: SessionId
  readonly childId: SessionId
  readonly childCreatedAt: number
}

declare module '@deepseek-ai/dsh-session/types' {
  interface PluginRecordMap {
    /** A side Q&A conversation created from the Session carrying the record. */
    'plugin:client-ui-side-qa/linked': SideQaLinkedRecord
  }
}

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    /** The Session's own side Q&A conversations in creation order, excluding inherited records. */
    sideQaSessions: SessionId[]
  }
}
