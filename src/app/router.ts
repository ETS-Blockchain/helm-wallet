export const VIEW_IDS = [
  'home',
  'send',
  'receive',
  'activity',
  'accounts',
  'settings',
  'node',
] as const

export type ViewId = (typeof VIEW_IDS)[number]

export interface ViewMeta {
  id: ViewId
  path: string
  label: string
  title: string
  description: string
}

export const VIEWS: readonly ViewMeta[] = [
  {
    id: 'home',
    path: '#/',
    label: 'Home',
    title: 'Home',
    description: 'Your balance and recent activity.',
  },
  {
    id: 'send',
    path: '#/send',
    label: 'Send',
    title: 'Send',
    description: 'Send ɛ to an address.',
  },
  {
    id: 'receive',
    path: '#/receive',
    label: 'Receive',
    title: 'Receive',
    description: 'Share the selected account address.',
  },
  {
    id: 'activity',
    path: '#/activity',
    label: 'Activity',
    title: 'Activity',
    description: 'Payments sent and incoming funds seen by this wallet.',
  },
  {
    id: 'accounts',
    path: '#/accounts',
    label: 'Accounts',
    title: 'Accounts',
    description: 'Independent keys held in the encrypted vault.',
  },
  {
    id: 'settings',
    path: '#/settings',
    label: 'Settings',
    title: 'Settings',
    description: 'Backup, units, appearance, and local data.',
  },
  {
    id: 'node',
    path: '#/node',
    label: 'Node',
    title: 'Node',
    description: 'Connection diagnostics, only shown in Advanced mode.',
  },
] as const

const VIEW_BY_ID = new Map<ViewId, ViewMeta>(VIEWS.map((view) => [view.id, view]))

export function isViewId(value: unknown): value is ViewId {
  return typeof value === 'string' && VIEW_BY_ID.has(value as ViewId)
}

export function viewMeta(id: ViewId): ViewMeta {
  return VIEW_BY_ID.get(id) ?? VIEW_BY_ID.get('home')!
}

export function parseViewHash(hash: string): ViewId {
  const withoutHash = hash.startsWith('#') ? hash.slice(1) : hash
  const withoutQuery = withoutHash.split('?')[0] ?? ''
  const withoutSlash = withoutQuery.replace(/^\/+/, '').replace(/\/+$/, '')
  if (withoutSlash === '') {
    return 'home'
  }
  return isViewId(withoutSlash) ? withoutSlash : 'home'
}

export function viewPath(id: ViewId): string {
  return viewMeta(id).path
}
