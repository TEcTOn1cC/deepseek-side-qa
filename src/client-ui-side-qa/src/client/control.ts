/** Client ownership of side Q&A creation, model control, notices, and unused-tab archiving. */
import type { Context } from '@deepseek-ai/cordis'
import type { SyncedConfig } from '@deepseek-ai/dsh-client-config/types'
import type {} from '@deepseek-ai/dsh-api-remote-access/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-settings-controller/types'
import type { ModelSelection } from '@deepseek-ai/dsh-api-remotes/client'
import type { SidebarRightPlacement, SidebarRightTarget, TabRecord } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-ui-side-qa/remote'
import type { SideQaConfig } from '../types.ts'
import { parseSideqaAddress, sideqaAddress } from './resource.ts'

/** Locale keys that {@link SideqaToast} renders as a top-level Toast. */
export type SideqaNoticeKey =
  | 'createFailed'
  | 'createFromSideForbidden'
  | 'createFromSubagentForbidden'
  | 'noSession'
  | 'defaultModelFallback'
  | 'workspaceAttachFailed'

/** Transient outcome rendered by the root overlay; `serial` restarts the Toast for a repeated notice. */
export interface SideqaNotice {
  readonly serial: number
  readonly key: SideqaNoticeKey
  readonly tone?: 'success' | undefined
}

/** Placement resolver evaluated once the created child is ready to open. */
export type SideqaPlacement = SidebarRightPlacement | (() => SidebarRightPlacement)

/** Result of loading the model catalog through the browser Remote. */
export type SideqaCatalogResult =
  | { readonly ok: true; readonly value: ModelCatalog }
  | { readonly ok: false; readonly message: string }

/** Result of switching one side Session's model through `sideQa.selectModel`. */
export type SideqaSelectResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string }

/** Public runtime configuration read by the panel at operation time. */
export interface SideqaRuntimeConfig {
  readonly includeSelection: boolean
  readonly includeCurrentFile: boolean
  readonly maxContextFiles: number
  readonly maxContextChars: number
}

/** Creates side Q&A sessions, opens their Sidebar tabs, and serves model catalog/selection to the panel. */
export class SideqaControl {
  /** Latest outcome notice, retained across conversation navigation until dismissed. */
  readonly notice = createSnapshotStore<SideqaNotice | null>(null)
  private serial = 0
  private closed = false
  private readonly waiting = new Set<() => void>()

  /**
   * @param ctx - Client Remote, Session, Workspace, Conversation and right-Sidebar services.
   * @param config - synced plugin configuration.
   */
  constructor(
    private readonly ctx: Context,
    private readonly config: SyncedConfig<SideQaConfig>,
  ) {}

  /**
   * Create a blank side Q&A session through the `sideQa.create` Remote and open it in the
   * right Sidebar of the Session on screen.
   * @param sessionId - source conversation.
   * @param placement - optional right-Sidebar pane/tab placement or deferred resolver.
   * @returns whether the create request was accepted.
   */
  create(sessionId: SessionId, placement?: SideqaPlacement): boolean {
    if (this.closed) return false
    const main = this.ctx.sidebarRight.mounted.getSnapshot()
    if (main === undefined) {
      this.publish({ key: 'noSession' })
      return false
    }
    const origin = this.ctx.sessions.list.getSnapshot().byId[sessionId]?.origin
    if (origin === 'side') {
      this.publish({ key: 'createFromSideForbidden' })
      return false
    }
    if (origin === 'subagent') {
      this.publish({ key: 'createFromSubagentForbidden' })
      return false
    }
    void this.runCreate(sessionId, main, placement)
    return true
  }

  /**
   * Create a side Q&A session from a captured shortcut target, replacing a guide tab when targeted.
   * @param target - live sidebar target captured when the shortcut resolved.
   */
  createFromTarget(target: SidebarRightTarget): void {
    if (!this.ctx.sidebarRight.isTargetCurrent(target)) return
    const tab = target.tabId === undefined
      ? undefined
      : this.ctx.sidebarRight.tabsIn(target.sessionId).find(candidate => candidate.id === target.tabId)
    const guideTabId = tab?.kind === 'guide' ? tab.id : undefined
    this.create(target.sessionId, () => {
      if (guideTabId !== undefined) return { replaceTab: guideTabId }
      return target.host === 'dock' && this.ctx.sidebarRight.isTargetCurrent(target)
        ? { paneId: target.paneId }
        : {}
    })
  }

  /**
   * Close open Sidebar tabs for an archived side Q&A session.
   * @param sessionId - archived side Q&A child session.
   */
  closeArchivedTab(sessionId: SessionId): void {
    if (this.closed) return
    this.closeOpenTabs(sessionId)
  }

  /**
   * Auto-archive an unused side Q&A session when its last visible tab closes.
   * @param ownerSessionId - Session owning the closing right-Sidebar tab.
   * @param tab - closing tab record.
   */
  closeTab(ownerSessionId: SessionId, tab: Pick<TabRecord, 'id' | 'contentId'>): void {
    if (this.closed || (this.config.autoArchiveUnused.get() ?? true) === false) return
    const childId = parseSideqaAddress(tab.contentId)
    if (childId === undefined || !this.canAutoArchive(childId, ownerSessionId, tab.id)) return
    void this.ctx.remote.sideQa.archiveUnused({ sessionId: childId }).then((result) => {
      if (!result.ok && !this.closed) {
        this.ctx.logger.warn('Side Q&A auto-archive on close failed', result.error)
      }
    }).catch((reason: unknown) => {
      if (!this.closed) this.ctx.logger.warn('Side Q&A auto-archive on close failed', reason)
    })
  }

  /**
   * Close open Sidebar tabs whose side Q&A child is archived and archive newly archived tabs.
   * @returns disposer stopping workspace and open-tab subscriptions.
   */
  watchArchivedTabs(): () => void {
    let scheduled = false
    let active = true
    const flush = (): void => {
      scheduled = false
      if (!active || this.closed) return
      const archived = new Set(this.ctx.workspaces.list.getSnapshot().archivedSessionIds)
      if (archived.size === 0) return
      const targets = new Set<SessionId>()
      for (const entry of this.ctx.sidebarRight.openTabs.getSnapshot()) {
        const childId = parseSideqaAddress(entry.contentId)
        if (childId !== undefined && archived.has(childId)) targets.add(childId)
      }
      for (const childId of targets) this.closeOpenTabs(childId)
    }
    const schedule = (): void => {
      if (scheduled) return
      scheduled = true
      queueMicrotask(flush)
    }
    schedule()
    const offWorkspaces = this.ctx.workspaces.list.subscribe(schedule)
    const offOpenTabs = this.ctx.sidebarRight.openTabs.subscribe(schedule)
    return () => {
      active = false
      offOpenTabs()
      offWorkspaces()
    }
  }

  /**
   * Read the current synced configuration for context bar operations.
   * @returns normalized context limits and inclusion flags.
   */
  readConfig(): SideqaRuntimeConfig {
    return {
      includeSelection: this.config.includeSelection.get() ?? true,
      includeCurrentFile: this.config.includeCurrentFile.get() ?? true,
      maxContextFiles: this.config.maxContextFiles.get() ?? 5,
      maxContextChars: this.config.maxContextChars.get() ?? 8000,
    }
  }

  /**
   * Load the Host model catalog through `remote.models.catalog()`.
   * @returns the catalog, or the Remote failure message.
   */
  async loadCatalog(): Promise<SideqaCatalogResult> {
    try {
      const result = await this.ctx.remote.models.catalog()
      if (!result.ok) return { ok: false, message: `${result.error.code}: ${result.error.message}` }
      return { ok: true, value: result.value }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  }

  /**
   * Switch one side Session's model through `remote.sideQa.selectModel()`, which
   * records only that Session's selection and never writes the deployment default.
   * @param request - target child Session and the requested route/effort.
   * @returns success or the Remote failure message.
   */
  async selectModel(request: ModelSelection & { readonly sessionId: SessionId }): Promise<SideqaSelectResult> {
    try {
      const result = await this.ctx.remote.sideQa.selectModel(request)
      if (!result.ok) return { ok: false, message: `${result.error.code}: ${result.error.message}` }
      return { ok: true }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  }

  /** Clear the displayed notice. */
  dismiss(): void {
    this.notice.set(null)
  }

  /** Stop publishing results and release any pending list wait. */
  dispose(): void {
    this.closed = true
    for (const release of this.waiting) release()
  }

  private publish(fields: Omit<SideqaNotice, 'serial'>): void {
    this.notice.set({ serial: ++this.serial, ...fields })
  }

  private async runCreate(sessionId: SessionId, main: SessionId, placement?: SideqaPlacement): Promise<void> {
    let result
    const titlePrefix = this.config.tabTitle.get()
    try {
      result = await this.ctx.remote.sideQa.create({
        parentSession: sessionId,
        ...(titlePrefix === undefined ? {} : { titlePrefix }),
      })
    } catch (error) {
      if (this.closed) return
      this.ctx.logger.error('Side Q&A creation failed', error)
      this.publish({ key: 'createFailed' })
      return
    }
    if (this.closed) return
    if (!result.ok) {
      this.ctx.logger.error('Side Q&A creation failed', result.error)
      this.publish({ key: 'createFailed' })
      return
    }
    const { sessionId: childId, defaultModelError, workspaceAttachError } = result.value
    if (defaultModelError !== undefined) this.publish({ key: 'defaultModelFallback' })
    else if (workspaceAttachError !== undefined) this.publish({ key: 'workspaceAttachFailed' })
    await this.listed(childId)
    if (this.closed) return
    const options = {
      kind: 'sideqa',
      ...(typeof placement === 'function' ? placement() : placement),
    }
    this.ctx.sidebarRight.openResourceIn(main, sideqaAddress(childId), options)
  }

  private listed(childId: SessionId): Promise<void> {
    const { list } = this.ctx.sessions
    if (list.getSnapshot().byId[childId] !== undefined) return Promise.resolve()
    return new Promise((resolve) => {
      const release = (): void => { unsubscribe(); this.waiting.delete(release); resolve() }
      const unsubscribe = list.subscribe(() => {
        if (list.getSnapshot().byId[childId] !== undefined) release()
      })
      this.waiting.add(release)
    })
  }

  private closeOpenTabs(sessionId: SessionId): void {
    const address = sideqaAddress(sessionId)
    for (const entry of this.ctx.sidebarRight.openTabs.getSnapshot()) {
      if (entry.contentId !== address) continue
      this.ctx.sidebarRight.closeIn(entry.sessionId, entry.tabId)
    }
  }

  private canAutoArchive(childId: SessionId, closingOwnerId: SessionId, closingTabId: string): boolean {
    if (this.closed) return false
    if (this.ctx.workspaces.list.getSnapshot().archivedSessionIds.includes(childId)) return false
    if (this.ctx.sidebarRight.mounted.getSnapshot() === childId) return false
    const row = this.ctx.sessions.list.getSnapshot().byId[childId]
    if (row?.origin !== 'side' || row.running) return false
    const address = sideqaAddress(childId)
    return !this.ctx.sidebarRight.openTabs.getSnapshot().some(
      entry => entry.contentId === address && !(entry.sessionId === closingOwnerId && entry.tabId === closingTabId),
    )
  }
}
