import { useCallback, useEffect, useMemo, useState } from 'react'
import { FiAlertTriangle, FiCheck, FiRefreshCw } from 'react-icons/fi'
import {
  changeUserRoles,
  getUser,
  getUserRoles,
  sendActionEmail,
  updateUser,
  type AdminUser,
  type RealmRole,
  type UserAction,
} from '../api/admin'
import { canManageUsers, currentUserId } from '../auth/permissions'
import UserAccessPanels from '../components/UserAccessPanels'
import UserGroupsCard from '../components/UserGroupsCard'

/**
 * One user: profile, enabled state, realm-role assignment, and the emails an
 * administrator can trigger. Only realm roles are assignable here (see
 * api/admin.ts for why that keeps this page from being an escalation path).
 *
 * An administrator cannot disable their own account or change their own roles
 * from this page. Locking yourself out of the only admin account is easy and
 * Keycloak would allow it.
 */

interface Props {
  userId: string
}

export default function UserDetailPage({ userId }: Props) {
  const manage = canManageUsers()
  const isSelf = userId === currentUserId()

  const [user, setUser] = useState<AdminUser | null>(null)
  const [roles, setRoles] = useState<{ assigned: RealmRole[]; available: RealmRole[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [profile, setProfile] = useState({ firstName: '', lastName: '', email: '' })
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ kind: 'success' | 'danger'; text: string } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [u, r] = await Promise.all([getUser(userId), getUserRoles(userId)])
      setUser(u)
      setProfile({ firstName: u.firstName ?? '', lastName: u.lastName ?? '', email: u.email ?? '' })
      setRoles(r)
      setSelected(new Set(r.assigned.map(role => role.id)))
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load this user.')
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => { load() }, [load])

  const allRoles = useMemo(() => {
    if (!roles) return []
    return [...roles.assigned, ...roles.available].sort((a, b) => a.name.localeCompare(b.name))
  }, [roles])

  const assignedIds = useMemo(() => new Set(roles?.assigned.map(r => r.id)), [roles])
  const toAdd = allRoles.filter(r => selected.has(r.id) && !assignedIds.has(r.id))
  const toRemove = allRoles.filter(r => !selected.has(r.id) && assignedIds.has(r.id))
  const rolesDirty = toAdd.length > 0 || toRemove.length > 0

  const profileDirty = user !== null
    && (profile.firstName !== (user.firstName ?? '')
      || profile.lastName !== (user.lastName ?? '')
      || profile.email !== (user.email ?? ''))

  async function run(label: string, action: () => Promise<void>, success: string) {
    setBusy(label)
    setNotice(null)
    try {
      await action()
      setNotice({ kind: 'success', text: success })
      await load()
    } catch (err) {
      setNotice({ kind: 'danger', text: err instanceof Error ? err.message : 'The action failed.' })
    } finally {
      setBusy(null)
    }
  }

  const saveProfile = (event: React.FormEvent) => {
    event.preventDefault()
    if (!user) return
    void run('profile', async () => { await updateUser(userId, {
      firstName: profile.firstName.trim(),
      lastName: profile.lastName.trim(),
      email: profile.email.trim(),
    }) }, 'Profile saved.')
  }

  const toggleEnabled = () => {
    if (!user) return
    void run('enabled', async () => { await updateUser(userId, { enabled: !user.enabled }) },
      user.enabled ? 'User disabled. They can no longer sign in.' : 'User enabled.')
  }

  const saveRoles = () => {
    void run('roles', async () => {
      await changeUserRoles(userId, toAdd.map(r => r.name), toRemove.map(r => r.name))
    },'Roles updated. They apply from the user\'s next sign-in or token refresh.')
  }

  const markVerified = () => {
    void run('email', async () => { await updateUser(userId, { emailVerified: true }) }, 'Email marked as verified.')
  }

  const sendEmail =(actions: UserAction[], label: string) => {
    void run('email', () => sendActionEmail(userId, actions), `${label} email sent.`)
  }

  if (loading && !user) {
    return (
      <div className="card" aria-busy="true">
        <div className="card-body">
          {[0, 1, 2].map(i => <div key={i} className="skeleton mb-3" style={{ height: 34 }} />)}
        </div>
      </div>
    )
  }

  if (loadError && !user) {
    return (
      <div className="card state-panel" role="alert">
        <div className="card-body text-center">
          <FiAlertTriangle className="state-panel-icon text-danger" aria-hidden="true" />
          <h2 className="state-panel-title">User unavailable</h2>
          <p className="state-panel-text">{loadError}</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={load}>
            <FiRefreshCw className="me-1" aria-hidden="true" /> Retry
          </button>
        </div>
      </div>
    )
  }

  if (!user) return null

  const rolesPanel = (
        <div className="card">
          <div className="card-body">
            <p className="form-text">
              Realm roles granted to this user. Keycloak&apos;s built-in roles and the
              administration roles are not listed, unless the orchestrator is set to allow them.
              Changes reach a signed-in user at their next token refresh.
            </p>
            {allRoles.length === 0 ? (
              <p className="text-muted mb-0">The realm defines no assignable roles.</p>
            ) : (
              <ul className="list-unstyled mb-0">
                {allRoles.map(role => (
                  <li key={role.id} className="form-check mb-2">
                    <input
                      id={`role-${role.id}`}
                      type="checkbox"
                      className="form-check-input"
                      checked={selected.has(role.id)}
                      disabled={!manage || busy !== null}
                      onChange={e => setSelected(prev => {
                        const next = new Set(prev)
                        if (e.target.checked) next.add(role.id)
                        else next.delete(role.id)
                        return next
                      })}
                    />
                    <label className="form-check-label" htmlFor={`role-${role.id}`}>
                      <span className="font-monospace">{role.name}</span>
                      {role.composite && <span className="badge text-bg-info ms-2">Composite</span>}
                      {role.description && <span className="d-block form-text mb-0">{role.description}</span>}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {manage && (
            <div className="card-footer d-flex align-items-center gap-2">
              <button type="button" className="btn btn-primary btn-sm" disabled={!rolesDirty || busy !== null}
                onClick={saveRoles}>
                {busy === 'roles' && <span className="spinner-border spinner-border-sm me-1" />}
                Save roles
              </button>
              <button type="button" className="btn btn-outline-secondary btn-sm" disabled={!rolesDirty || busy !== null}
                onClick={() => setSelected(new Set(roles?.assigned.map(r => r.id)))}>
                Discard
              </button>
              {rolesDirty && (
                <span className="form-text mb-0">
                  {toAdd.length > 0 && `+${toAdd.length} to add`}
                  {toAdd.length > 0 && toRemove.length > 0 && ', '}
                  {toRemove.length > 0 && `${toRemove.length} to remove`}
                </span>
              )}
            </div>
          )}
        </div>
  )

  return (
    <div className="row g-3">
      {notice && (
        <div className="col-12">
          <div className={`alert alert-${notice.kind} d-flex align-items-center gap-2 mb-0`}
            role={notice.kind === 'danger' ? 'alert' : 'status'}>
            {notice.kind === 'success' && <FiCheck aria-hidden="true" />} {notice.text}
          </div>
        </div>
      )}

      <div className="col-12 col-lg-7">
        <form className="card" onSubmit={saveProfile} noValidate>
          <div className="card-header d-flex align-items-center gap-2">
            <span className="me-auto">Profile</span>
            <span className={`badge ${user.enabled ? 'text-bg-success' : 'text-bg-secondary'}`}>
              {user.enabled ? 'Enabled' : 'Disabled'}
            </span>
          </div>
          <div className="card-body">
            <div className="mb-3">
              <label className="form-label small" htmlFor="u-username">Username</label>
              <input id="u-username" className="form-control font-monospace" value={user.username} disabled readOnly />
            </div>
            <div className="row">
              <div className="col-md-6 mb-3">
                <label className="form-label small" htmlFor="u-first">First name</label>
                <input id="u-first" className="form-control" value={profile.firstName} readOnly={!manage}
                  onChange={e => setProfile({ ...profile, firstName: e.target.value })} />
              </div>
              <div className="col-md-6 mb-3">
                <label className="form-label small" htmlFor="u-last">Last name</label>
                <input id="u-last" className="form-control" value={profile.lastName} readOnly={!manage}
                  onChange={e => setProfile({ ...profile, lastName: e.target.value })} />
              </div>
            </div>
            <div className="mb-2">
              <label className="form-label small" htmlFor="u-email">Email</label>
              <input id="u-email" type="email" className="form-control" value={profile.email} readOnly={!manage}
                onChange={e => setProfile({ ...profile, email: e.target.value })} />
            </div>
            {user.email && (
              <span className={`badge ${user.emailVerified ? 'text-bg-success' : 'text-bg-warning'}`}>
                {user.emailVerified ? 'Email verified' : 'Email not verified'}
              </span>
            )}
          </div>
          {manage && (
            <div className="card-footer d-flex align-items-center gap-2">
              <button type="submit" className="btn btn-primary btn-sm" disabled={!profileDirty || busy !== null}>
                {busy === 'profile' && <span className="spinner-border spinner-border-sm me-1" />}
                Save profile
              </button>
              <button type="button" className="btn btn-outline-secondary btn-sm" disabled={!profileDirty || busy !== null}
                onClick={() => setProfile({ firstName: user.firstName ?? '', lastName: user.lastName ?? '', email: user.email ?? '' })}>
                Discard
              </button>
            </div>
          )}
        </form>
      </div>

      <div className="col-12 col-lg-5">
        <div className="card mb-3">
          <div className="card-header">Account</div>
          <div className="card-body">
            <p className="form-text">
              A disabled user cannot sign in to any DALI service that uses this realm.
              {isSelf && ' You cannot disable your own account.'}
            </p>
            <button type="button" className={`btn btn-sm ${user.enabled ? 'btn-outline-danger' : 'btn-outline-success'}`}
              onClick={toggleEnabled} disabled={!manage || isSelf || busy !== null}>
              {user.enabled ? 'Disable user' : 'Enable user'}
            </button>
            <hr />
            <p className="form-text">Send the user an email with a link to complete the action.</p>
            <div className="d-flex flex-wrap gap-2">
              <button type="button" className="btn btn-outline-secondary btn-sm"
                disabled={!manage || !user.email || busy !== null}
                onClick={() => sendEmail(['UPDATE_PASSWORD'], 'Password reset')}>
                Reset password
              </button>
              <button type="button" className="btn btn-outline-secondary btn-sm"
                disabled={!manage || !user.email || user.emailVerified || busy !== null}
                onClick={markVerified}>
                Mark email verified
              </button>
            </div>
          </div>
        </div>
      </div>

      <UserAccessPanels userId={userId} editable={manage} isSelf={isSelf} extraTabs={[
        { key: 'roles', label: 'Roles', content: rolesPanel },
        { key: 'groups', label: 'Groups', content: <UserGroupsCard userId={userId} editable={manage} /> },
      ]} />
    </div>
  )
}
