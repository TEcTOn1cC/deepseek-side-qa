/**
 * Host half of the side Q&A plugin: creates blank `origin: 'side'` child
 * Sessions under a source Session, records them on the source through a
 * projection, applies configured default model selection, and archives unused
 * children when their last tab closes.
 */
import { randomUUID } from 'node:crypto'
import { Context, FiberState, Service, type Fiber } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { Agent, AgentSetup, ModelSelection } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type { ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-session-title'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-workspace'
import { archiveUnusedSideQaSession } from './archive.ts'
import { recordSideQaSession, sideQaSessionsProjection, type SideQaSessionsState } from './projection.ts'
import type {
  SideQaArchiveUnusedRequest,
  SideQaArchiveUnusedValue,
  SideQaConfig,
  SideQaCreateRequest,
  SideQaCreateValue,
  SideQaSelectModelRequest,
  SideQaSelectModelValue,
} from './types.ts'

export type {} from './types.ts'

const DEFAULT_TITLE_PREFIX = 'Side Q&A'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Host half of the side Q&A plugin; its methods are the `sideQa` Remote namespace. */
    sideQa: SideQaController
  }
}

/** Normalize a configured or requested title prefix. */
function titlePrefixOf(value: string | undefined): string {
  const trimmed = value?.trim()
  return trimmed === undefined || trimmed === '' ? DEFAULT_TITLE_PREFIX : trimmed
}

/**
 * Host side Q&A controller. Creates a blank child Session with `origin: 'side'`
 * and `parentSession`, attaches it to the source Workspace, records it on the
 * source for the Session panel, and exposes `create` and `archiveUnused` over
 * the generated `sideQa` Remote namespace.
 */
export default class SideQaController extends TypertRemoteService {
  static inject = [
    'agents', 'agentDefaultModel', 'llm', 'sessions', 'sessionController',
    'sessionProjections', 'sessionQuery', 'workspaceRegistry',
  ]

  static Config = z.object({
    tabTitle: z.string().default(DEFAULT_TITLE_PREFIX).volatile(),
    defaultProvider: z.string().default('').volatile(),
    defaultModel: z.string().default('').volatile(),
    defaultReasoningEffort: z.string().default('').volatile(),
    includeSelection: z.boolean().default(true).volatile(),
    includeCurrentFile: z.boolean().default(true).volatile(),
    maxContextFiles: z.number().min(1).default(5).volatile(),
    maxContextChars: z.number().min(1).default(8000).volatile(),
    keepMounted: z.boolean().default(false).volatile(),
    autoArchiveUnused: z.boolean().default(true).volatile(),
  })

  private readonly ownerFiber: Fiber
  private projection!: ProjectionHandle<SideQaSessionsState>

  /**
   * @param ctx - Host context carrying Agent, model, Session, query, and Workspace services.
   * @param config - live plugin configuration shared with the Client face.
   */
  constructor(ctx: Context, private readonly config: SideQaConfig) {
    super(ctx, 'sideQa', { namespace: 'sideQa' })
    this.ownerFiber = ctx.fiber
  }

  protected async [Service.init](): Promise<void> {
    const ctx = this.ctx
    let projection!: ProjectionHandle<SideQaSessionsState>
    const stateOwner = ctx.plugin({
      name: 'side-qa-projection',
      apply: async (scope: Context) => {
        projection = await scope.sessionProjections.register(sideQaSessionsProjection)
      },
    })
    await stateOwner
    this.ownerFiber.assertActive()
    this.projection = projection
    ctx.effect(function* () {
      yield stateOwner.dispose
    }, 'side-qa: release sideQaSessions projection')
  }

  /**
   * Create one blank side Q&A Session under the source Session with no seed.
   * @param request - source Session and optional title prefix.
   * @returns the created child Session identity and non-fatal setup warnings.
   */
  @Remote('create')
  async create(request: SideQaCreateRequest): Promise<SideQaCreateValue> {
    if (this.ownerFiber.state !== FiberState.ACTIVE) {
      throw new RemoteError('gateway/cancelled', 'sideQa service is unloading', {})
    }
    const ctx = this.ctx
    const parent = await this.resolveParent(request.parentSession)
    const { header } = parent
    if (header.origin === 'subagent') {
      throw new RemoteError('gateway/bad-request', 'a subagent Session cannot own a side Q&A session', {})
    }
    if (header.origin === 'side') {
      throw new RemoteError('gateway/bad-request', 'a side Session cannot own another side Q&A session', {})
    }
    const cwd = header.cwd
    if (cwd === undefined || cwd === '') {
      throw new RemoteError('gateway/bad-request', 'the source Session has no working directory', {})
    }

    const sessionId = brandString<SessionId>(`session-${randomUUID()}`)
    const initialTitle = this.initialTitle(parent, request.titlePrefix)
    const presets = ctx.get('agentPresets')
    let agentPreset: string | undefined
    let mountPreset: ((agentCtx: Context, agent: Agent) => Promise<void>) | undefined
    if (presets !== undefined) {
      const resolved = await presets.resolve(undefined)
      agentPreset = resolved.id
      mountPreset = async (agentCtx) => { await presets.mount(agentCtx, resolved.id) }
    }

    const configured = this.configuredSelection()
    let selection: ModelSelection | undefined
    let defaultModelError: string | undefined
    if (configured.kind === 'invalid') {
      defaultModelError = configured.message
      ctx.logger.warn(`side-qa: ${configured.message}`)
    } else if (configured.kind === 'selection') {
      try {
        await ctx.llm.resolveCallConfig(configured.selection)
        selection = configured.selection
      } catch (error) {
        defaultModelError = `default model "${configured.selection.provider}/${configured.selection.model}" is unavailable: ${errorMessage(error)}`
        ctx.logger.warn(`side-qa: ${defaultModelError}`)
      }
    }

    const setup: AgentSetup = async (agentCtx, agent) => {
      if (mountPreset !== undefined) await mountPreset(agentCtx, agent)
      applyInitialTitle(agentCtx, agent, initialTitle)
      if (selection !== undefined) agent.model.select(selection)
    }

    const created = await ctx.agents.create({
      sessionId,
      agentOptions: this.agentOptions(),
      meta: {
        cwd,
        origin: 'side',
        parentSession: header.id,
        ...(agentPreset === undefined ? {} : { agentPreset }),
      },
      setup,
    })
    const child = created.agent

    let workspaceAttachError: string | undefined
    try {
      const workspace = ctx.workspaceRegistry.list().find(candidate => candidate.sessionIds.includes(header.id))
        ?? await ctx.workspaceRegistry.resolveByPath(cwd)
      if (workspace !== undefined) {
        await workspace.attachSession(child.id)
        // attachSession prepends; keep the side child after its source so a fresh client restores the main Session.
        await workspace.insertSessionBefore(child.id)
      }
    } catch (error) {
      workspaceAttachError = errorMessage(error)
      ctx.logger.warn(`side-qa: attaching side session "${child.id}" to its Workspace failed: ${workspaceAttachError}`)
    }

    recordSideQaSession(parent, child.session.header)
    ctx.logger.info(`side-qa: created blank side session "${child.id}" under "${header.id}"`)
    return {
      sessionId: child.id,
      ...(defaultModelError === undefined ? {} : { defaultModelError }),
      ...(workspaceAttachError === undefined ? {} : { workspaceAttachError }),
    }
  }

  /**
   * Silently archive a side Q&A Session when it has no usage event in its log.
   * @param request - the side Session whose last visible tab closed.
   * @returns whether the Host archived it.
   */
  @Remote('archiveUnused')
  archiveUnused(request: SideQaArchiveUnusedRequest): Promise<SideQaArchiveUnusedValue> {
    if (this.ownerFiber.state !== FiberState.ACTIVE) {
      return Promise.reject(new RemoteError('gateway/cancelled', 'sideQa service is unloading', {}))
    }
    return archiveUnusedSideQaSession(this.ctx, request.sessionId)
  }

  /**
   * Record a plugin-local model selection on one side Session. Unlike the
   * generic `session.selectModel` Remote, this never writes the deployment
   * default, so no failure path can leave the global default on the side model.
   * @param request - side Session identity and requested route/effort.
   * @returns the normalized selection recorded on the side Session.
   */
  @Remote('selectModel')
  async selectModel(request: SideQaSelectModelRequest): Promise<SideQaSelectModelValue> {
    if (this.ownerFiber.state !== FiberState.ACTIVE) {
      throw new RemoteError('gateway/cancelled', 'sideQa service is unloading', {})
    }
    const provider = request.provider.trim()
    const model = request.model.trim()
    const effort = request.reasoningEffort?.trim() ?? ''
    if (provider === '' || model === '') {
      throw new RemoteError('gateway/bad-request', 'provider and model are required', {})
    }
    const resolved = await this.ctx.sessionController.resolveAgent(request.sessionId)
    if ('error' in resolved) throw resolved.error
    const agent = resolved.agent
    if (agent.session.header.origin !== 'side') {
      throw new RemoteError('gateway/bad-request', 'sideQa.selectModel only accepts side Q&A sessions', {})
    }
    const selected: ModelSelection = {
      provider,
      model,
      ...(effort === '' ? {} : { reasoningEffort: brandString<ReasoningEffortId>(effort) }),
    }
    let available: boolean
    try {
      available = await this.ctx.llm.isModelInCatalog(provider, model)
    } catch (error) {
      throw new RemoteError('session/model-unavailable', errorMessage(error), { provider, model })
    }
    if (!available) {
      throw new RemoteError('session/model-unavailable', 'Select an available model before sending a message.', {
        provider,
        model,
      })
    }
    try {
      await this.ctx.llm.resolveCallConfig(selected)
    } catch (error) {
      throw new RemoteError('session/model-unavailable', errorMessage(error), { provider, model })
    }
    agent.model.select(selected)
    return { selected: { provider, model, ...(effort === '' ? {} : { reasoningEffort: effort }) } }
  }

  private async resolveParent(sessionId: SessionId): Promise<Session> {
    const resident = this.ctx.sessions.get(sessionId)
    if (resident !== undefined) return resident
    const resolved = await this.ctx.sessionController.resolveAgent(sessionId)
    if ('error' in resolved) throw resolved.error
    return resolved.agent.session
  }

  private initialTitle(parent: Session, requestedPrefix: string | undefined): string {
    const prefix = titlePrefixOf(requestedPrefix ?? this.config.tabTitle.get())
    const archived = new Set<SessionId>(this.ctx.workspaceRegistry.archivedSessionIds)
    const siblings = new Set<SessionId>(this.projection.stateOf(parent).ids)
    for (const resident of this.ctx.sessions.list()) {
      if (resident.header.origin === 'side' && resident.header.parentSession === parent.id && !archived.has(resident.id)) {
        siblings.add(resident.id)
      }
    }
    return siblings.size === 0 ? prefix : `${prefix} (${siblings.size})`
  }

  private configuredSelection():
    | { readonly kind: 'none' }
    | { readonly kind: 'selection'; readonly selection: ModelSelection }
    | { readonly kind: 'invalid'; readonly message: string } {
    const provider = this.config.defaultProvider.get() ?? ''
    const model = this.config.defaultModel.get() ?? ''
    const effort = this.config.defaultReasoningEffort.get() ?? ''
    if (provider === '' && model === '') return { kind: 'none' }
    if (provider === '' || model === '') {
      return { kind: 'invalid', message: 'defaultProvider and defaultModel must be configured together' }
    }
    return {
      kind: 'selection',
      selection: {
        provider,
        model,
        ...(effort === '' ? {} : { reasoningEffort: brandString<ReasoningEffortId>(effort) }),
      },
    }
  }

  private agentOptions() {
    const defaults = this.ctx.agentDefaultModel
    return {
      get provider() { return defaults.currentSelection().provider },
      get model() { return defaults.currentSelection().model },
      get reasoningEffort() { return defaults.currentSelection().reasoningEffort },
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Append or rename the child's initial title before publication. */
function applyInitialTitle(agentCtx: Context, agent: Agent, title: string): void {
  const titles = agentCtx.get('sessionTitle')
  if (titles === undefined) {
    agent.session.append('session/title', { title, messageSeqs: [], source: { kind: 'user' } })
    return
  }
  try {
    titles.rename(agent.session, title)
  } catch (error) {
    agentCtx.logger.warn(`side-qa: initial title for "${agent.session.id}" rejected: ${errorMessage(error)}`)
  }
}
