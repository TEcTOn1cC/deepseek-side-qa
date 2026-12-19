/** SideqaControl keeps creation refusals precise and delegates model switches to the plugin Remote. */
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { SideqaControl } from '../src/client/control.ts'
import { en, zh } from '../src/client/locales.ts'

const MAIN = 'session-main' as SessionId
const SIDE = 'session-side' as SessionId
const SUBAGENT = 'session-subagent' as SessionId

function makeControl(origins: Record<string, string | undefined>) {
  const create = vi.fn()
  const selectModel = vi.fn()
  const openResourceIn = vi.fn()
  const ctx = {
    sidebarRight: {
      mounted: { getSnapshot: () => MAIN },
      openResourceIn,
    },
    sessions: {
      list: {
        getSnapshot: () => ({
          byId: Object.fromEntries(Object.entries(origins).map(([id, origin]) => [id, { origin }])),
        }),
      },
    },
    remote: { sideQa: { create, selectModel } },
    logger: { error: vi.fn(), warn: vi.fn() },
  }
  const config = {
    includeSelection: { get: () => true },
    includeCurrentFile: { get: () => true },
    maxContextFiles: { get: () => 5 },
    maxContextChars: { get: () => 8000 },
    autoArchiveUnused: { get: () => true },
    tabTitle: { get: () => undefined },
  }
  return {
    control: new SideqaControl(ctx as never, config as never),
    create,
    selectModel,
    openResourceIn,
  }
}

describe('SideqaControl.create refusal notices', () => {
  it('reports a side session cannot own another side Q&A instead of a retry hint', () => {
    const { control, create } = makeControl({ [SIDE]: 'side' })
    expect(control.create(SIDE)).toBe(false)
    expect(create).not.toHaveBeenCalled()
    expect(control.notice.getSnapshot()?.key).toBe('createFromSideForbidden')
    expect(zh.createFromSideForbidden).toContain('侧边会话内不能再创建侧边提问')
    expect(zh.createFromSideForbidden).not.toContain('稍后再试')
    expect(en.createFromSideForbidden).not.toContain('later')
  })

  it('reports a subagent session cannot own a side Q&A', () => {
    const { control } = makeControl({ [SUBAGENT]: 'subagent' })
    expect(control.create(SUBAGENT)).toBe(false)
    expect(control.notice.getSnapshot()?.key).toBe('createFromSubagentForbidden')
  })
})

describe('SideqaControl.selectModel', () => {
  it('delegates only to sideQa.selectModel and reports its result', async () => {
    const { control, selectModel } = makeControl({ [SIDE]: 'side' })
    selectModel.mockResolvedValue({ ok: true, value: { selected: { provider: 'p', model: 'm' } } })
    await expect(control.selectModel({ sessionId: SIDE, provider: 'p', model: 'm' })).resolves.toEqual({ ok: true })
    expect(selectModel).toHaveBeenCalledWith({ sessionId: SIDE, provider: 'p', model: 'm' })
  })

  it('returns the Remote failure message when selection is rejected', async () => {
    const { control, selectModel } = makeControl({ [SIDE]: 'side' })
    selectModel.mockResolvedValue({
      ok: false,
      error: { code: 'session/model-unavailable', message: 'model is not available' },
    })
    await expect(control.selectModel({ sessionId: SIDE, provider: 'p', model: 'bad' }))
      .resolves.toEqual({ ok: false, message: 'session/model-unavailable: model is not available' })
  })

  it('returns a transport failure without attempting any fallback write', async () => {
    const { control, selectModel } = makeControl({ [SIDE]: 'side' })
    selectModel.mockRejectedValue(new Error('network down'))
    await expect(control.selectModel({ sessionId: SIDE, provider: 'p', model: 'm' }))
      .resolves.toEqual({ ok: false, message: 'network down' })
  })
})
