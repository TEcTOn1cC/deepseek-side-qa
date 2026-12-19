/** Localized `/sideqa` command, tab text, model selector, context bar, and operation feedback. */
export const NS = 'sideqa'

/** Chinese side Q&A copy. */
export const zh = {
  'title': '侧边提问',
  'command': '侧边提问',
  'command.description': '在右侧栏打开一个独立的侧边提问',
  'guide.description': '开启独立侧边会话并在插件内切换模型',
  'shortcut.noSession': '请先打开一个会话',
  'loading': '正在打开侧边提问…',
  'openFailed': '无法打开侧边提问',
  'createFailed': '无法创建侧边提问，请稍后再试',
  'createFromSideForbidden': '侧边会话内不能再创建侧边提问，请返回主会话后再试',
  'createFromSubagentForbidden': '子代理会话内不能创建侧边提问，请返回主会话后再试',
  'noSession': '当前没有打开的会话',
  'defaultModelFallback': '配置的默认模型不可用，已回退到系统默认模型',
  'workspaceAttachFailed': '侧边会话未能加入当前工作区',
  'model.label': '模型',
  'model.loading': '正在加载模型目录…',
  'model.retry': '重试',
  'model.unavailable': '模型目录不可用',
  'model.switchFailed': '模型切换失败',
  'model.switched': '模型已切换（下一轮生效）',
  'model.nextTurn': '当前回合仍在运行，模型切换将在下一轮生效',
  'model.defaultTag': '系统默认',
  'model.effortDefault': '默认思考强度',
  'context.label': '上下文',
  'context.selection': '引用选区',
  'context.file': '添加当前文件',
  'context.filePlaceholder': '工作区相对路径，如 src/app.ts',
  'context.fileAdd': '添加',
  'context.fileInvalid': '请输入工作区内相对路径（不能是绝对路径或包含 ..）',
  'context.emptySelection': '未检测到选中文本，请先选中页面文字',
  'context.selectionAdded': '已添加选区',
  'context.fileAdded': '已添加文件路径',
  'context.truncated': '已截断',
  'context.remove': '移除',
  'context.hint': '上下文仅保存在当前页面内存，随提问发送并记录在会话日志中；刷新或关闭后清除',
  'context.limitFiles': '已达到文件数量上限',
  'context.selectionTag': '选区',
  'context.fileTag': '文件',
  'context.chars': '{n} 字符',
  'context.envelopeTitle': '侧边提问上下文',
}

/** English side Q&A copy. */
export const en: Record<keyof typeof zh, string> = {
  'title': 'Side Q&A',
  'command': 'Side Q&A',
  'command.description': 'Open an independent side question in the right sidebar',
  'guide.description': 'Start an independent side conversation and switch models in the plugin',
  'shortcut.noSession': 'Open a session first',
  'loading': 'Opening side Q&A…',
  'openFailed': 'Could not open side Q&A',
  'createFailed': 'Could not create the side Q&A session. Try again later.',
  'createFromSideForbidden': 'Cannot create another side Q&A from a side session. Return to the main session and try again.',
  'createFromSubagentForbidden': 'Cannot create a side Q&A from a subagent session. Return to the main session and try again.',
  'noSession': 'No session is open',
  'defaultModelFallback': 'The configured default model is unavailable; using the system default',
  'workspaceAttachFailed': 'The side session could not join the current workspace',
  'model.label': 'Model',
  'model.loading': 'Loading model catalog…',
  'model.retry': 'Retry',
  'model.unavailable': 'Model catalog unavailable',
  'model.switchFailed': 'Model switch failed',
  'model.switched': 'Model switched (next turn)',
  'model.nextTurn': 'This turn is still running; the model switch applies to the next turn',
  'model.defaultTag': 'System default',
  'model.effortDefault': 'Default reasoning effort',
  'context.label': 'Context',
  'context.selection': 'Quote selection',
  'context.file': 'Add current file',
  'context.filePlaceholder': 'Workspace-relative path, e.g. src/app.ts',
  'context.fileAdd': 'Add',
  'context.fileInvalid': 'Enter a workspace-relative path (not absolute, no ..)',
  'context.emptySelection': 'No selected text detected. Select text on the page first.',
  'context.selectionAdded': 'Selection added',
  'context.fileAdded': 'File path added',
  'context.truncated': 'truncated',
  'context.remove': 'Remove',
  'context.hint': 'Context stays in page memory only, is sent with the question into the session log, and is cleared on refresh',
  'context.limitFiles': 'File limit reached',
  'context.selectionTag': 'Selection',
  'context.fileTag': 'File',
  'context.chars': '{n} chars',
  'context.envelopeTitle': 'Side Q&A context',
}

/** Japanese copy falls back to English. */
export const ja = en
/** Spanish copy falls back to English. */
export const es = en
/** French copy falls back to English. */
export const fr = en
/** German copy falls back to English. */
export const de = en
/** Russian copy falls back to English. */
export const ru = en
/** Portuguese copy falls back to English. */
export const pt = en

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    [NS]: keyof typeof zh
  }
}
