/** Plugin-local session model selector: provider, model, and reasoning effort from `models.catalog`. */
import type { ReactNode } from 'react'
import type { ModelCatalog, ModelCatalogModel, ModelProviderGroup } from '@deepseek-ai/dsh-api-settings-controller/types'
import type { ModelSelection } from '@deepseek-ai/dsh-api-remotes/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { NS } from './locales.ts'
import css from './views.module.css'

/** Props of {@link ModelSelector}. */
export interface ModelSelectorProps {
  readonly catalog: ModelCatalog | null
  readonly loading: boolean
  readonly selecting: boolean
  readonly error: string | null
  readonly message: string | null
  readonly running: boolean
  readonly current: ModelSelection | undefined
  readonly onRefresh: () => void
  readonly onSelect: (selection: ModelSelection) => void
  readonly t: PropsLocale<typeof NS>['t']
}

type Effort = NonNullable<ModelSelection['reasoningEffort']>

function effortOf(value: string | undefined | null): Effort | undefined {
  return value === undefined || value === null || value === '' ? undefined : value as Effort
}

function modelOf(catalog: ModelCatalog | null, provider: string, model: string): ModelCatalogModel | undefined {
  return catalog?.groups.find(group => group.id === provider)?.models.find(entry => entry.id === model)
}

/**
 * Render inline provider/model/effort selects. Selecting calls `sideQa.selectModel` on the
 * side Session only without writing the deployment default; the embedded Conversation's own
 * model seat stays synchronized through the same Session projection.
 * @param props - catalog state, current selection, callbacks, and translator.
 * @returns the model toolbar.
 */
export function ModelSelector({
  catalog, loading, selecting, error, message, running, current, onRefresh, onSelect, t,
}: ModelSelectorProps): ReactNode {
  const provider = current?.provider ?? ''
  const model = current?.model ?? ''
  const reasoningEffort = effortOf(current?.reasoningEffort)
  const selectedGroup = catalog?.groups.find(group => group.id === provider)
  const selectedModel = modelOf(catalog, provider, model)
  const efforts = selectedModel?.reasoning?.efforts ?? []
  const disabled = loading || selecting || catalog === null

  const pickModel = (group: ModelProviderGroup, next: ModelCatalogModel): void => {
    const defaultEffort = effortOf(next.reasoning?.defaultEffort)
    onSelect({ provider: group.id, model: next.id, ...(defaultEffort === undefined ? {} : { reasoningEffort: defaultEffort }) })
  }

  return (
    <div className={css.modelBar} data-sideqa-model-bar="">
      <span className={css.barLabel}>{t('model.label')}</span>
      {catalog === null
        ? (
          <span className={css.statusText} role="status">
            {loading ? t('model.loading') : `${t('model.unavailable')}${error === null ? '' : `: ${error}`}`}
          </span>
        )
        : (
          <>
            <select
              className={css.select}
              aria-label={t('model.label')}
              value={provider}
              disabled={disabled}
              onChange={(event) => {
                const group = catalog.groups.find(candidate => candidate.id === event.currentTarget.value)
                const next = group?.models[0]
                if (group !== undefined && next !== undefined) pickModel(group, next)
              }}
            >
              {provider === '' && <option value="">{t('model.defaultTag')}</option>}
              {provider !== '' && selectedGroup === undefined && <option value={provider}>{provider}</option>}
              {catalog.groups.map(group => (
                <option key={group.id} value={group.id}>{group.name}</option>
              ))}
            </select>
            <select
              className={css.select}
              aria-label={t('model.label')}
              value={model}
              disabled={disabled || selectedGroup === undefined}
              onChange={(event) => {
                const next = selectedGroup?.models.find(candidate => candidate.id === event.currentTarget.value)
                if (selectedGroup !== undefined && next !== undefined) pickModel(selectedGroup, next)
              }}
            >
              {model === '' && <option value="">{catalog.default.model}</option>}
              {model !== '' && selectedModel === undefined && <option value={model}>{model}</option>}
              {(selectedGroup?.models ?? []).map(entry => (
                <option key={entry.id} value={entry.id}>{entry.name}</option>
              ))}
            </select>
            {efforts.length > 0 && (
              <select
                className={css.select}
                aria-label={t('model.effortDefault')}
                value={reasoningEffort ?? ''}
                disabled={disabled}
                onChange={(event) => {
                  if (provider === '' || model === '') return
                  const next = effortOf(event.currentTarget.value)
                  onSelect({ provider, model, ...(next === undefined ? {} : { reasoningEffort: next }) })
                }}
              >
                <option value="">{t('model.effortDefault')}</option>
                {efforts.map(effort => (
                  <option key={effort.id} value={effort.id}>{effort.name}</option>
                ))}
              </select>
            )}
          </>
        )}
      <button type="button" className={css.textButton} onClick={onRefresh} disabled={loading}>
        {t('model.retry')}
      </button>
      {catalog !== null && catalog.failures.length > 0 && (
        <span className={css.warnText} title={catalog.failures.map(failure => `${failure.name}: ${failure.message}`).join('\n')}>
          {catalog.failures.map(failure => failure.name).join(', ')}
        </span>
      )}
      {(message ?? error) !== null && (
        <span className={css.statusText} role={error === null ? 'status' : 'alert'}>
          {message ?? `${t('model.unavailable')}: ${error ?? ''}`}
        </span>
      )}
      {running && <span className={css.hintText}>{t('model.nextTurn')}</span>}
    </div>
  )
}
