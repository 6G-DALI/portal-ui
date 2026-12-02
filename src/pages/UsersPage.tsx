import { useCallback, useEffect, useState } from 'react'
import { FiAlertTriangle, FiPlus, FiRefreshCw, FiSearch } from 'react-icons/fi'
import { createUser, listUsers, type AdminUser, type NewUser } from '../api/admin'
import { canManageUsers } from '../auth/permissions'

/**
 * User directory: search, page through, and create users in the realm.
 * Everything else about a user lives on the detail page (#/users/<id>).
 */

const PAGE_SIZE = 20
const EMPTY_NEW: NewUser = { username: '', firstName: '', lastName: '', email: '' }

export function openUser(id: string) {
  window.location.hash = `#/users/${encodeURIComponent(id)}`
}

function displayName(user: AdminUser): string {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || '—'
}

export default function UsersPage() {
  const manage = canManageUsers()
  const [search, setSearch] = useState('')
  const [applied, setApplied] = useState('')
  const [page, setPage] = useState(0)
  const [users, setUsers] = useState<AdminUser[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState<NewUser>(EMPTY_NEW)
  const [sendInvite, setSendInvite] = useState(true)
  const [createError, setCreateError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await listUsers(applied, page * PAGE_SIZE, PAGE_SIZE)
      setUsers(result.users)
      setTotal(result.total)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load users.')
    } finally {
      setLoading(false)
    }
  }, [applied, page])

  useEffect(() => { load() }, [load])

  function submitSearch(event: React.FormEvent) {
    event.preventDefault()
    setPage(0)
    setApplied(search)
  }

  async function submitCreate(event: React.FormEvent) {
    event.preventDefault()
    setCreateError(null)
    if (!form.username.trim() || !form.email.trim()) {
      setCreateError('Username and email are required.')
      return
    }
    setSaving(true)
    try {
      // The orchestrator sends the invitation itself and reports whether it
      // went. The user exists either way, and the detail page can resend.
      const created = await createUser({
        username: form.username.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
      }, sendInvite)
      openUser(created.id)
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create the user.')
    } finally {
      setSaving(false)
    }
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="row g-3">
      <div className="col-12">
        <div className="card">
          <div className="card-header d-flex flex-wrap align-items-center gap-2">
            <span className="me-auto">Users</span>
            <form className="d-flex gap-2" onSubmit={submitSearch} role="search">
              <input
                className="form-control form-control-sm"
                type="search"
                placeholder="Search name, username, email"
                aria-label="Search users"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              <button type="submit" className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1">
                <FiSearch aria-hidden="true" /> Search
              </button>
            </form>
            {manage && (
              <button
                type="button"
                className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1"
                onClick={() => setCreating(c => !c)}
                aria-expanded={creating}
              >
                <FiPlus aria-hidden="true" /> New user
              </button>
            )}
          </div>

          {creating && manage && (
            <form className="card-body border-bottom" onSubmit={submitCreate} noValidate>
              {createError && <div className="alert alert-danger" role="alert">{createError}</div>}
              <div className="row g-2">
                <div className="col-md-3">
                  <label className="form-label small" htmlFor="new-username">Username *</label>
                  <input id="new-username" className="form-control" value={form.username}
                    onChange={e => setForm({ ...form, username: e.target.value })} />
                </div>
                <div className="col-md-3">
                  <label className="form-label small" htmlFor="new-first">First name</label>
                  <input id="new-first" className="form-control" value={form.firstName}
                    onChange={e => setForm({ ...form, firstName: e.target.value })} />
                </div>
                <div className="col-md-3">
                  <label className="form-label small" htmlFor="new-last">Last name</label>
                  <input id="new-last" className="form-control" value={form.lastName}
                    onChange={e => setForm({ ...form, lastName: e.target.value })} />
                </div>
                <div className="col-md-3">
                  <label className="form-label small" htmlFor="new-email">Email *</label>
                  <input id="new-email" type="email" className="form-control" value={form.email}
                    onChange={e => setForm({ ...form, email: e.target.value })} />
                </div>
              </div>
              <div className="form-check mt-3">
                <input id="new-invite" type="checkbox" className="form-check-input" checked={sendInvite}
                  onChange={e => setSendInvite(e.target.checked)} />
                <label className="form-check-label small" htmlFor="new-invite">
                  Email the user a link to set a password and verify their address
                </label>
              </div>
              <div className="mt-3 d-flex gap-2">
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                  {saving && <span className="spinner-border spinner-border-sm me-1" />}
                  {saving ? 'Creating…' : 'Create user'}
                </button>
                <button type="button" className="btn btn-outline-secondary btn-sm" disabled={saving}
                  onClick={() => { setCreating(false); setForm(EMPTY_NEW); setCreateError(null) }}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          {error ? (
            <div className="card-body text-center" role="alert">
              <FiAlertTriangle className="state-panel-icon text-danger" aria-hidden="true" />
              <h2 className="state-panel-title">Users unavailable</h2>
              <p className="state-panel-text">{error}</p>
              <button type="button" className="btn btn-primary btn-sm" onClick={load}>
                <FiRefreshCw className="me-1" aria-hidden="true" /> Retry
              </button>
            </div>
          ) : (
            <div className="table-responsive" aria-busy={loading}>
              <table className="table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th scope="col">Username</th>
                    <th scope="col">Name</th>
                    <th scope="col">Email</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && users.length === 0 && [0, 1, 2, 3, 4].map(i => (
                    <tr key={i}><td colSpan={4}><div className="skeleton" style={{ height: 20 }} /></td></tr>
                  ))}
                  {!loading && users.length === 0 && (
                    <tr><td colSpan={4} className="text-center text-muted py-4">
                      {applied ? 'No users match that search.' : 'No users found.'}
                    </td></tr>
                  )}
                  {users.map(user => (
                    <tr key={user.id}>
                      <td>
                        <a href={`#/users/${encodeURIComponent(user.id)}`} className="font-monospace">
                          {user.username}
                        </a>
                      </td>
                      <td>{displayName(user)}</td>
                      <td>{user.email ?? '—'}</td>
                      <td>
                        <span className={`badge ${user.enabled ? 'text-bg-success' : 'text-bg-secondary'}`}>
                          {user.enabled ? 'Enabled' : 'Disabled'}
                        </span>
                        {user.email && !user.emailVerified && (
                          <span className="badge text-bg-warning ms-1">Email unverified</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!error && (
            <div className="card-footer d-flex align-items-center gap-2">
              <span className="form-text mb-0 me-auto">
                {total} {total === 1 ? 'user' : 'users'} · page {page + 1} of {pages}
              </span>
              <button type="button" className="btn btn-outline-secondary btn-sm"
                disabled={page === 0 || loading} onClick={() => setPage(p => p - 1)}>
                Previous
              </button>
              <button type="button" className="btn btn-outline-secondary btn-sm"
                disabled={page + 1 >= pages || loading} onClick={() => setPage(p => p + 1)}>
                Next
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
