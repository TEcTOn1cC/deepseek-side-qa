/** Browser plugin: `/sideqa` creates a blank side Q&A Session in the right Sidebar. */
import type { Context } from '@deepseek-ai/cordis'
import type { SyncedConfig } from '@deepseek-ai/dsh-client-config/types'
import remote from '@deepseek-ai/dsh-client-ui-side-qa/remote'
import type { SideQaConfig } from '../types.ts'
import { mountSideqa } from './mount.ts'

export { inject } from './mount.ts'
export type { SideqaPanelInjected, SideqaToastInjected } from './views.tsx'
export type {} from './locales.ts'
export type {} from './resource.ts'
export type {} from '../types.ts'

/**
 * Mount the `sideQa` Remote and the side Q&A UI for this plugin's lifetime.
 * @param ctx - Client root.
 * @param config - synced plugin configuration.
 * @returns the disposer that withdraws the UI, then the Remote.
 */
export async function apply(ctx: Context, config: SyncedConfig<SideQaConfig>): Promise<() => Promise<void>> {
  return await mountSideqa(ctx, remote, config)
}
