/** Browser half: `/sideqa` creates a blank side Session in the right Sidebar through the `sideQa` Remote. */
import type { Context } from '@deepseek-ai/cordis'
import type { SyncedConfig } from '@deepseek-ai/dsh-client-config/types'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-settings-controller/types'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-resources/client'
import type {} from '@deepseek-ai/dsh-client-shortcuts/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-commands/client'
import type {} from '@deepseek-ai/dsh-client-ui-session-panel/client'
import type {} from '@deepseek-ai/dsh-client-ui-session-status/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { IconQueueOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import type { SideQaConfig } from '../types.ts'
import { SideqaControl } from './control.ts'
import { SIDEQA_SHORTCUT_ID, SideqaGuideArtwork, SideqaGuideEntry, type SideqaGuideInjected } from './guide.tsx'
import { de, en, es, fr, ja, NS, pt, ru, zh } from './locales.ts'
import { parseSideqaAddress, SIDEQA_ADDRESS, sideqaAddress, sideqaResourceProvider } from './resource.ts'
import { sideqaActivities, SideqaActivityIcon } from './section.tsx'
import { SideqaPanel, SideqaTab, SideqaToast, type SideqaPanelInjected, type SideqaToastInjected } from './views.tsx'

/** Services used by the side Q&A plugin; the UI also waits for the `sideQa`, `session`, and `models` Remotes. */
export const inject = [
  'remote', 'slots', 'locale', 'sessions', 'workspaces', 'resources', 'shortcuts',
  'sidebarRight', 'sidebarRightTabs', 'commandUi',
]

/**
 * Mount the `sideQa` Remote, then register the `/sideqa` command, shortcut, child resource,
 * Sidebar tab, guide entry, close handler, Session panel activity, and panel body until release.
 * @param ctx - Client root with Remote, Session, Workspace, resource, and right-Sidebar services.
 * @param contribution - generated `sideQa` Remote definitions.
 * @param config - synced plugin configuration.
 * @returns the disposer that withdraws the UI, then the Remote.
 */
export async function mountSideqa(
  ctx: Context,
  contribution: TypertRemoteContribution,
  config: SyncedConfig<SideQaConfig>,
): Promise<() => Promise<void>> {
  const disposeRemote = await ctx.remote.$mount(contribution)
  const ui = ctx.inject(['remote.sideQa', 'remote.models', ...inject.slice(1)], scope =>
    registerUi(scope, config))
  try { await ui } catch (error) { await ui.dispose(); await disposeRemote(); throw error }
  return async () => { await ui.dispose(); await disposeRemote() }
}

function registerUi(ctx: Context, config: SyncedConfig<SideQaConfig>): void {
  const id = '@deepseek-ai/dsh-client-ui-side-qa'
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'side-qa: dictionaries')
  const t = ctx.locale.bind(NS)
  const control = new SideqaControl(ctx, config)
  ctx.effect(() => () => { control.dispose() }, 'side-qa: in-flight operations')
  const tabTitle = (): string => config.tabTitle.get() ?? t('title')

  ctx.effect(() => ctx.commandUi.register({
    name: 'sideqa',
    label: () => t('command'),
    description: () => t('command.description'),
    icon: IconQueueOutlineRegular,
    available: () => true,
    ui: { kind: 'action', run: (session) => { control.create(session.sessionId) } },
  }), 'side-qa: /sideqa command')

  ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: 'sideqa.notice',
    locale: NS,
    inject: (): SideqaToastInjected => ({
      hooks: { notice: control.notice },
      dismiss: () => { control.dismiss() },
    }),
  }, SideqaToast)), 'side-qa: notices')

  ctx.effect(() => ctx.resources.register(sideqaResourceProvider(ctx.sessions, {
    isArchived: childId => ctx.workspaces.list.getSnapshot().archivedSessionIds.includes(childId),
    onArchived: (childId) => { control.closeArchivedTab(childId) },
  })), 'side-qa: child resources')

  const defaultShortcut = { code: 'KeyJ', modifiers: ['primary', 'alt'] } as const
  ctx.effect(() => ctx.shortcuts.register({
    id: SIDEQA_SHORTCUT_ID,
    label: () => t('title'),
    aliases: ['side qa', 'sideqa', 'side question'],
    regions: ['page', 'editable', 'terminal'],
    modals: [],
    // `dsh-client-shortcuts` restricts `web:linux` defaults to its three-combination browser set, so Linux Web leaves it unbound.
    defaults: {
      'desktop:macos': defaultShortcut,
      'desktop:windows': defaultShortcut,
      'desktop:linux': defaultShortcut,
      'web:macos': defaultShortcut,
      'web:windows': defaultShortcut,
    },
    resolve: ({ target: element }) => {
      const target = ctx.sidebarRight.commandTarget(element)
      if (target === undefined) return { status: 'blocked', reason: t('shortcut.noSession') }
      return { status: 'handled', run: () => { control.createFromTarget(target) } }
    },
  }), 'side-qa: shortcut')

  ctx.effect(() => ctx.sidebarRightTabs.register({
    id,
    kind: 'sideqa',
    patterns: [`${SIDEQA_ADDRESS}**`],
    canOpen: address => parseSideqaAddress(address) !== undefined,
    title: () => tabTitle(),
    keepMounted: config.keepMounted.get() ?? false,
    guide: [{
      id: 'new',
      commandId: SIDEQA_SHORTCUT_ID,
      order: 42,
      title: () => tabTitle(),
      description: () => t('guide.description'),
      icon: SideqaGuideArtwork,
    }],
  }), 'side-qa: tab type')

  ctx.effect(() => ctx.sidebarRight.registerCloseHandler('sideqa', (sessionId, tab) => {
    control.closeTab(sessionId, tab)
  }), 'side-qa: auto-archive unused on tab close')

  ctx.effect(() => ctx.slots.inject('sidebar.right.tab.guide.entry', () => ctx.slots.register({
    name: 'sidebar.right.tab.guide.entry',
    key: id,
    inject: (): SideqaGuideInjected => ({
      hooks: { shortcuts: ctx.shortcuts.catalog },
      openFromGuide: (sessionId, placement) => { control.create(sessionId, placement) },
    }),
  }, SideqaGuideEntry)), 'side-qa: Start page entry')

  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab',
    key: id,
    locale: NS,
    children: { 'sideqa.panel': { kind: 'single', scope: 'session' } },
  }, SideqaTab)), 'side-qa: tab body')

  ctx.effect(() => ctx.slots.inject('sideqa.panel', () => ctx.slots.register({
    name: 'sideqa.panel',
    locale: NS,
    inject: (): SideqaPanelInjected => ({
      loadCatalog: () => control.loadCatalog(),
      selectModel: request => control.selectModel(request),
      readConfig: () => control.readConfig(),
    }),
  }, SideqaPanel)), 'side-qa: panel body')

  ctx.effect(() => control.watchArchivedTabs(), 'side-qa: close archived tabs')
  ctx.effect(() => ctx.slots.inject('conversation.session.panel.activity.icon', () => ctx.slots.register({
    name: 'conversation.session.panel.activity.icon',
    key: 'sideqa',
  }, SideqaActivityIcon)), 'side-qa: activity icon')

  ctx.inject(['uiSession', 'uiSession.sessionStatus', 'sessionPanelActivities'], (scope) => {
    scope.effect(() => scope.sessionPanelActivities.register({
      id: 'sideqa',
      // After subagents (200) and side conversations (220), before shared tasks (250).
      order: 225,
      title: () => t('title'),
      observe: (sessionId) => {
        let cachedList: ReturnType<typeof ctx.sessions.list.getSnapshot> | undefined
        let cachedStatus: ReturnType<typeof scope.uiSession.sessionStatus.getSnapshot> | undefined
        let cachedWorkspaces: ReturnType<typeof ctx.workspaces.list.getSnapshot> | undefined
        let cached: readonly ReturnType<typeof sideqaActivities>[number][] = []
        const openHandlers = new Map<string, () => void>()
        const openHandler = (childId: SessionId): () => void => {
          const key = String(childId)
          let handler = openHandlers.get(key)
          if (handler === undefined) {
            handler = () => { ctx.sidebarRight.openResource(sideqaAddress(childId), { kind: 'sideqa' }) }
            openHandlers.set(key, handler)
          }
          return handler
        }
        return {
          getSnapshot: () => {
            const list = ctx.sessions.list.getSnapshot()
            const status = scope.uiSession.sessionStatus.getSnapshot()
            const workspaces = ctx.workspaces.list.getSnapshot()
            if (list !== cachedList || status !== cachedStatus || workspaces !== cachedWorkspaces) {
              cachedList = list
              cachedStatus = status
              cachedWorkspaces = workspaces
              cached = sideqaActivities(
                list.projectionsBySession, list.byId, status, sessionId, openHandler, workspaces.archivedSessionIds,
              )
            }
            return cached
          },
          subscribe: (listener) => {
            const offs = [
              ctx.sessions.list.subscribe(listener),
              scope.uiSession.sessionStatus.subscribe(listener),
              ctx.workspaces.list.subscribe(listener),
            ]
            return () => {
              for (const off of offs) off()
            }
          },
        }
      },
    }), 'side-qa: Session panel activity')
  })
}
