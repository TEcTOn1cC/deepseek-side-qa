/** The side Q&A tab: retained child reference, model toolbar, context bar, and embedded Conversation. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-settings-controller/types'
import type { ModelSelection } from '@deepseek-ai/dsh-api-remotes/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Toast } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-agent'
import type { InjectFace, PropsLocale, PropsRenderFactories, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ConversationViewsProps, WorkspaceSelectedHandler } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SideqaCatalogResult, SideqaNotice, SideqaRuntimeConfig } from './control.ts'
import {
  CONTEXT_END, CONTEXT_START, composeContextSubmission, scrubPersistedConversationContext, stripContextEnvelope,
} from './context-persistence.ts'
import { ModelSelector } from './model-selector.tsx'
import type { NS } from './locales.ts'
import css from './views.module.css'

/** Fixed embedded Chat selection. */
function SideqaChatView({ renderSlot }: ConversationViewsProps) {
  return <>{renderSlot('conversation.session', { view: 'chat' })}</>
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    /** Replace the embedded child Conversation; receives its Session scope and no owner data. */
    'sideqa.panel': { kind: 'single'; scope: 'session' }
  }
}

/** A blank side Q&A session never shows the Hero; a pick resolves without adoption. */
const ignoreWorkspacePick: WorkspaceSelectedHandler = () => Promise.resolve()

/** Verbs injected into {@link SideqaPanel}. */
export interface SideqaPanelInjected {
  readonly loadCatalog: () => Promise<SideqaCatalogResult>
  readonly selectModel: (request: ModelSelection & { readonly sessionId: SessionId }) => Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }>
  readonly readConfig: () => SideqaRuntimeConfig
}

/**
 * Bind a retained child reference around the shared Conversation, with loading and failure feedback.
 * @param props - tab info, resource hook, Session scope provider, child slot renderer, and translator.
 * @returns tab body element.
 */
export function SideqaTab({ useResource, useTabInfo, SessionProvider, renderSlot, t }:
  PropsRuntime<'sidebar.right.pane.tab'> & PropsRenderSlots<'sideqa.panel'> & PropsLocale<typeof NS>) {
  const { tab } = useTabInfo()
  const resource = useResource<'sideqa'>(tab.contentId)
  return <div className={css.root} data-sideqa="" data-sidebar-chat="">
    {resource.value === undefined
      ? <p className={css.notice} role={resource.status === 'failed' ? 'alert' : 'status'}>{t(resource.status === 'failed' ? 'openFailed' : 'loading')}</p>
      : <SessionProvider session={resource.value}>{renderSlot('sideqa.panel', {})}</SessionProvider>}
  </div>
}

// ---------------------------------------------------------------------------
// Context envelope: workspace path plus bounded selection text in the draft.
// ---------------------------------------------------------------------------

interface ContextItem {
  readonly id: number
  readonly kind: 'selection' | 'file'
  readonly label: string
  readonly text: string
  readonly truncated: boolean
}

function serializeEnvelope(items: readonly ContextItem[], t: PropsLocale<typeof NS>['t']): string {
  const lines: string[] = [CONTEXT_START]
  for (const item of items) {
    if (item.kind === 'selection') {
      const meta = [`${t('context.selectionTag')}`, `${t('context.chars').replace('{n}', String(item.text.length))}`]
      if (item.truncated) meta.push(t('context.truncated'))
      lines.push(`[${meta.join(' · ')}]`, item.text)
    } else {
      lines.push(`[${t('context.fileTag')}] ${item.label}`)
    }
  }
  lines.push(CONTEXT_END)
  return lines.join('\n')
}

function readBrowserSelection(): string {
  const active = document.activeElement
  if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) {
    const start = active.selectionStart ?? 0
    const end = active.selectionEnd ?? 0
    if (end > start) return active.value.slice(start, end)
  }
  return window.getSelection()?.toString() ?? ''
}

function normalizeWorkspacePath(raw: string): string | undefined {
  const path = raw.trim().replaceAll('\\', '/').replace(/^\.\//u, '')
  if (path === '' || path.startsWith('/') || /^[A-Za-z]:\//u.test(path)) return undefined
  const segments = path.split('/')
  if (segments.some(segment => segment === '..' || segment === '')) return undefined
  return path
}

/** Toast overlay inputs injected into {@link SideqaToast}. */
export interface SideqaToastInjected {
  readonly hooks: {
    readonly notice: ObservableSnapshot<SideqaNotice | null>
  }
  readonly dismiss: () => void
}

/**
 * Render the active outcome Toast in `shell.overlay`.
 * @param props - notice hook, dismiss callback, and translator.
 * @returns overlay element, or null while idle.
 */
export function SideqaToast({ useNotice, dismiss, t }:
  PropsRuntime<'shell.overlay'> & InjectFace<SideqaToastInjected> & PropsLocale<typeof NS>): ReactNode {
  const notice = useNotice(value => value)
  if (notice === null) return null
  return (
    <Toast
      key={notice.serial}
      text={t(notice.key)}
      {...(notice.tone === undefined ? {} : { tone: notice.tone })}
      onDone={dismiss}
    />
  )
}

/**
 * Render the model toolbar, context bar, and shared Conversation content for one side Q&A child.
 * @param props - Session standard props, injected control verbs, factory renderer, and translator.
 * @returns panel tree.
 */
export function SideqaPanel({
  sessionId, useProjection, useSession, useInput, inputActions, renderFactorySlot, loadCatalog, selectModel, readConfig, t,
}: PropsRuntime<'sideqa.panel'> & PropsRenderFactories & InjectFace<SideqaPanelInjected> & PropsLocale<typeof NS>): ReactNode {
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null)
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [modelMessage, setModelMessage] = useState<string | null>(null)
  const [optimistic, setOptimistic] = useState<ModelSelection | undefined>(undefined)
  const selectSeq = useRef(0)

  const load = useCallback(async (): Promise<void> => {
    setCatalogLoading(true)
    setCatalogError(null)
    const result = await loadCatalog()
    setCatalogLoading(false)
    if (result.ok) setCatalog(result.value)
    else setCatalogError(result.message)
  }, [loadCatalog])

  useEffect(() => {
    void load()
  }, [load])

  const projection = useProjection('modelSelection')
  const projected = projection?.next ?? projection?.lastUsed ?? undefined
  const running = useSession(snapshot => snapshot.running)

  useEffect(() => {
    if (optimistic === undefined || projected === undefined) return
    if (projected.provider === optimistic.provider
      && projected.model === optimistic.model
      && projected.reasoningEffort === optimistic.reasoningEffort) {
      setOptimistic(undefined)
    }
  }, [projected, optimistic])

  const fallback = useMemo<ModelSelection | undefined>(() => {
    if (catalog === null) return undefined
    const effort = catalog.default.reasoningEffort
    return {
      provider: catalog.default.provider,
      model: catalog.default.model,
      ...(effort === undefined || effort === '' ? {} : { reasoningEffort: effort as NonNullable<ModelSelection['reasoningEffort']> }),
    }
  }, [catalog])
  const current = projected ?? optimistic ?? fallback

  const onSelectModel = useCallback((selection: ModelSelection): void => {
    const seq = ++selectSeq.current
    setSelecting(true)
    setModelMessage(null)
    void selectModel({ ...selection, sessionId }).then((result) => {
      if (seq !== selectSeq.current) return
      setSelecting(false)
      if (!result.ok) {
        setModelMessage(`${t('model.switchFailed')}: ${result.message}`)
        return
      }
      setOptimistic(selection)
      setModelMessage(t('model.switched'))
    })
  }, [selectModel, sessionId, t])

  // Context bar state: items live only in this component until the message is submitted.
  const [items, setItems] = useState<readonly ContextItem[]>([])
  const itemsRef = useRef(items)
  itemsRef.current = items
  const draft = useInput(state => state.draft)
  const phase = useInput(state => state.phase)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const submitLockRef = useRef(false)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const nextContextId = useRef(1)
  const [contextMessage, setContextMessage] = useState<string | null>(null)
  const [filePath, setFilePath] = useState('')

  const scrubPersisted = useCallback((): void => {
    scrubPersistedConversationContext(sessionId)
  }, [sessionId])

  useEffect(() => {
    if (phase === 'plain') submitLockRef.current = false
  }, [phase])

  const commitItems = useCallback((nextItems: readonly ContextItem[]): void => {
    setItems(nextItems)
    itemsRef.current = nextItems
  }, [])

  // Clear attached context after a successful send empties the draft, so it cannot leak into a later turn.
  const previousDraftRef = useRef(draft)
  useEffect(() => {
    if (itemsRef.current.length > 0 && draft === '' && previousDraftRef.current !== '') {
      itemsRef.current = []
      setItems([])
    }
    previousDraftRef.current = draft
  }, [draft])

  /**
   * Submit the current draft with the in-memory context envelope prepended.
   * The envelope reaches the composer only for this synchronous submit attempt;
   * the visible draft returns to the user's text and the persisted copy is scrubbed.
   */
  const submitWithContext = useCallback((): void => {
    const base = stripContextEnvelope(draftRef.current)
    if (itemsRef.current.length === 0 || phaseRef.current !== 'plain' || base.trim() === '') return
    submitLockRef.current = true
    const envelope = serializeEnvelope(itemsRef.current, t)
    inputActions.setDraft(composeContextSubmission(envelope, base))
    inputActions.submit()
    inputActions.setDraft(base)
    scrubPersisted()
    queueMicrotask(scrubPersisted)
  }, [inputActions, scrubPersisted, t])

  // Capture the composer's Enter and primary Send gestures when context is attached, because the
  // composer's store draft must never carry the selection envelope into persistent storage.
  useEffect(() => {
    const root = panelRef.current
    if (root === null) return
    const canSubmitWithContext = (): boolean => itemsRef.current.length > 0
      && !submitLockRef.current
      && phaseRef.current === 'plain'
      && stripContextEnvelope(draftRef.current).trim() !== ''
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Enter') return
      if (event.isComposing || event.keyCode === 229) return
      if (event.altKey || (event.ctrlKey && event.metaKey) || event.shiftKey) return
      if (event.getModifierState('AltGraph')) return
      if (event.repeat) return
      const target = event.target instanceof Element ? event.target : null
      if (target === null || target.closest('[data-composer-input]') === null) return
      if (document.querySelector('[data-trigger-menu]') !== null) return
      if (!canSubmitWithContext()) return
      event.preventDefault()
      event.stopPropagation()
      submitWithContext()
    }
    const onClick = (event: MouseEvent): void => {
      const target = event.target instanceof Element ? event.target : null
      const button = target?.closest('button[aria-busy]')
      if (!(button instanceof HTMLButtonElement) || button.disabled) return
      if (button.closest('[data-composer-card]') === null) return
      if (!canSubmitWithContext()) return
      event.preventDefault()
      event.stopPropagation()
      submitWithContext()
    }
    root.addEventListener('keydown', onKeyDown, true)
    root.addEventListener('click', onClick, true)
    return () => {
      root.removeEventListener('keydown', onKeyDown, true)
      root.removeEventListener('click', onClick, true)
    }
  }, [submitWithContext])

  // Remove persisted envelopes left by older drafts and scrub any transient write around submission.
  useEffect(() => {
    scrubPersisted()
    if (draftRef.current.includes(CONTEXT_START)) {
      try {
        inputActions.setDraft(stripContextEnvelope(draftRef.current))
      } catch (_disposed) {
        // The binding may already be released with the tab.
      }
      scrubPersisted()
    }
    const onPageHide = (): void => { scrubPersisted() }
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('beforeunload', onPageHide)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('beforeunload', onPageHide)
      scrubPersisted()
    }
  }, [inputActions, scrubPersisted])

  const addSelection = useCallback((): void => {
    const config = readConfig()
    if (!config.includeSelection) return
    const raw = readBrowserSelection()
    if (raw.trim() === '') {
      setContextMessage(t('context.emptySelection'))
      return
    }
    const truncated = raw.length > config.maxContextChars
    const text = truncated ? raw.slice(0, config.maxContextChars) : raw
    const item: ContextItem = {
      id: nextContextId.current++,
      kind: 'selection',
      label: t('context.selectionTag'),
      text,
      truncated,
    }
    commitItems([...itemsRef.current, item])
    setContextMessage(t('context.selectionAdded'))
  }, [commitItems, readConfig, t])

  const addFile = useCallback((): void => {
    const config = readConfig()
    if (!config.includeCurrentFile) return
    const path = normalizeWorkspacePath(filePath)
    if (path === undefined) {
      setContextMessage(t('context.fileInvalid'))
      return
    }
    if (itemsRef.current.filter(item => item.kind === 'file').length >= config.maxContextFiles) {
      setContextMessage(t('context.limitFiles'))
      return
    }
    const item: ContextItem = {
      id: nextContextId.current++,
      kind: 'file',
      label: path,
      text: path,
      truncated: false,
    }
    commitItems([...itemsRef.current, item])
    setFilePath('')
    setContextMessage(t('context.fileAdded'))
  }, [commitItems, filePath, readConfig, t])

  const removeItem = useCallback((id: number): void => {
    commitItems(itemsRef.current.filter(item => item.id !== id))
    setContextMessage(null)
  }, [commitItems])

  const config = readConfig()

  return (
    <div ref={panelRef} className={css.panel} data-sideqa-panel="">
      <div className={css.controls}>
        <ModelSelector
          catalog={catalog}
          loading={catalogLoading}
          selecting={selecting}
          error={catalogError}
          message={modelMessage}
          running={running}
          current={current}
          onRefresh={() => { void load() }}
          onSelect={onSelectModel}
          t={t}
        />
        <div className={css.contextBar} data-sideqa-context-bar="">
          <span className={css.barLabel}>{t('context.label')}</span>
          {config.includeSelection && (
            <button
              type="button"
              className={css.actionButton}
              onPointerDown={(event) => { event.preventDefault() }}
              onClick={addSelection}
            >
              {t('context.selection')}
            </button>
          )}
          {config.includeCurrentFile && (
            <form
              className={css.fileForm}
              onSubmit={(event) => { event.preventDefault(); addFile() }}
            >
              <input
                className={css.fileInput}
                value={filePath}
                placeholder={t('context.filePlaceholder')}
                aria-label={t('context.file')}
                onChange={(event) => { setFilePath(event.currentTarget.value) }}
              />
              <button type="submit" className={css.actionButton}>{t('context.fileAdd')}</button>
            </form>
          )}
          {contextMessage !== null && <span className={css.statusText} role="status">{contextMessage}</span>}
        </div>
        {items.length > 0 && (
          <div className={css.chips}>
            {items.map(item => (
              <span key={item.id} className={css.chip}>
                <span className={css.chipKind}>{item.kind === 'selection' ? t('context.selectionTag') : t('context.fileTag')}</span>
                <span className={css.chipLabel}>{item.kind === 'selection' ? `${item.label} · ${t('context.chars').replace('{n}', String(item.text.length))}${item.truncated ? ` · ${t('context.truncated')}` : ''}` : item.label}</span>
                <button type="button" className={css.chipRemove} aria-label={t('context.remove')} onClick={() => { removeItem(item.id) }}>×</button>
              </span>
            ))}
          </div>
        )}
        <div className={css.contextHint}>{t('context.hint')}</div>
      </div>
      <div className={css.conversation}>
        {renderFactorySlot('conversation.content', { variant: 'embedded', phase: 'active', hero: false, onWorkspaceSelected: ignoreWorkspacePick }, {
          slots: { views: SideqaChatView },
        })}
      </div>
    </div>
  )
}
