/** The portal's views. Hash-routed, mirroring dataops-ui's App.tsx. */
export type View = 'overview' | 'account' | 'users'

export type NavigateFn = (view: View) => void

/** Parsed location: the view plus, for `#/users/<id>`, the selected user. */
export interface Route {
  view: View
  userId?: string
}
