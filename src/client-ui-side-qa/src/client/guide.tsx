/** Right-Sidebar Start (guide) entry card and artwork for side Q&A. */
import { useCallback, type ReactNode } from 'react'
import type { ShortcutCatalogEntry, ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { ShortcutKeys, type IconProps } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SidebarRightPlacement } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import css from './views.module.css'

/** Global shortcut command identifier for opening a side Q&A session. */
export const SIDEQA_SHORTCUT_ID = 'sideqa.new' as ShortcutCommandId

/**
 * Fixed-palette 36×36 blue question-bubble artwork for the right-Sidebar Start page card.
 * @param props - canvas size and optional layout class supplied by the guide.
 * @returns ornamental SVG hidden from assistive technology.
 */
export function SideqaGuideArtwork({ size = 36, className }: IconProps): ReactNode {
  return (
    <svg width={size} height={size} className={className} aria-hidden="true" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M7.5646 22.9322C6.2086 20.5832 5.7469 17.8234 6.2644 15.161C6.782 12.4986 8.2439 10.1128 10.3812 8.4428C12.5184 6.7729 15.187 5.9313 17.8955 6.0731C20.6041 6.2148 23.1703 7.3303 25.1216 9.2141C27.073 11.0982 28.278 13.6241 28.5146 16.3264C28.7512 19.0287 28.0033 21.7255 26.4089 23.9201C24.8144 26.1147 22.4808 27.6593 19.8376 28.2693C17.6308 28.7787 15.3324 28.6079 13.2398 27.7963C12.4113 27.4751 11.7162 26.8146 10.8434 26.6474C9.8202 26.4517 8.5713 26.9299 6.9883 28.2693"
        stroke="#708FF8"
        strokeWidth="2"
      />
      <path d="M15.2 14.3C15.2 13.0 16.2 12 17.5 12C18.8 12 19.8 13 19.8 14.2C19.8 15.2 19.2 15.8 18.3 16.4C17.6 16.9 17.2 17.4 17.2 18.4" stroke="#708FF8" strokeWidth="2" strokeLinecap="round" />
      <circle cx="17.2" cy="21.3" r="1.1" fill="#708FF8" />
    </svg>
  )
}

/** Shortcut catalog observable and launcher injected into {@link SideqaGuideEntry}. */
export interface SideqaGuideInjected {
  readonly hooks: {
    readonly shortcuts: ObservableSnapshot<readonly ShortcutCatalogEntry[]>
  }
  readonly openFromGuide: (sessionId: SessionId, placement: SidebarRightPlacement) => void
}

/**
 * Right-Sidebar Start card that creates a blank side Q&A session in the guide's place.
 * @param props - Session identity, guide copy, enclosing tab info, shortcut catalog selector, and launcher.
 * @returns the Start page button with its effective shortcut keys.
 */
export function SideqaGuideEntry({
  sessionId, kind, title, description, useTabInfo, useShortcuts, openFromGuide,
}: PropsRuntime<'sidebar.right.tab.guide.entry'> & InjectFace<SideqaGuideInjected>): ReactNode {
  const shortcut = useShortcuts(entries => entries.find(entry => entry.id === SIDEQA_SHORTCUT_ID))
  const { tab } = useTabInfo()
  const onPick = useCallback((): void => {
    openFromGuide(sessionId, { replaceTab: tab.id })
  }, [openFromGuide, sessionId, tab.id])
  return (
    <button
      type="button"
      className={css.guideEntry}
      data-sidebar-right-guide-entry={kind}
      aria-keyshortcuts={shortcut?.aria}
      onClick={onPick}
    >
      <span className={css.guideIcon} aria-hidden="true">
        <SideqaGuideArtwork size={description === undefined ? 22 : 26} />
      </span>
      <span className={css.guideText}>
        <span className={css.guideTitle}>{title}</span>
        {description !== undefined && <span className={css.guideDescription}>{description}</span>}
      </span>
      {shortcut !== undefined && shortcut.keys.length > 0 && <ShortcutKeys keys={shortcut.keys} />}
    </button>
  )
}
