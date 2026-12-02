import { useCallback, useEffect, useMemo, useState } from 'react'
import { FiCheck } from 'react-icons/fi'
import { changeUserGroups, getUserGroups, type UserGroups } from '../api/admin'

/**
 * Group membership of one user. Groups carry access (DataOps operators, a
 * testbed's owners), so the orchestrator only offers the ones it is configured
 * to (USER_ASSIGNABLE_GROUPS) and refuses the rest. Loads and saves on its own,
 * so a failure here leaves the profile and roles cards usable.
 */

interface Props {
  userId: string
  /** Whether the viewer may change anything. */
  editable: boolean
}

export default function UserGroupsCard({ userId, editable }: Props) {
  const [groups, setGroups] = useState<UserGroups | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)

  const apply = useCallback((g: UserGroups) => {
    setGroups(g)
    setSelected(new Set(g.assigned.map(x => x.path)))
  }, [])

  useEffect(() => {
    let live = true
    getUserGroups(userId)
      .then(g => { if (live) apply(g) })
      .catch(err => { if (live) setError(err instanceof Error ? err.message : 'Could not load groups.') })
    return () => { live = false }
  }, [userId, apply])

  const all = useMemo(
    () => groups ? [...groups.assigned, ...groups.available].sort((a, b) => a.path.localeCompare(b.path)) : [],
    [groups],
  )
  const assigned = useMemo(() => new Set(groups?.assigned.map(g => g.path)), [groups])
  const toAdd = all.filter(g => selected.has(g.path) && !assigned.has(g.path)).map(g => g.path)
  const toRemove = all.filter(g => !selected.has(g.path) && assigned.has(g.path)).map(g => g.path)
  const dirty = toAdd.length > 0 || toRemove.length > 0

  async function save() {
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      apply(await changeUserGroups(userId, toAdd, toRemove))
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save groups.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card">
      <div className="card-body">
        <p className="form-text">
          Groups give access, for example to DataOps or to a testbed. Only the groups the
          orchestrator is set to allow are listed. Changes reach a signed-in user at their next
          token refresh.
        </p>

        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        {saved && !dirty && (
          <div className="alert alert-success d-flex align-items-center gap-2" role="status">
            <FiCheck aria-hidden="true" /> Groups updated.
          </div>
        )}

        {!groups && !error && <div className="skeleton" style={{ height: 34 }} aria-busy="true" />}

        {groups && all.length === 0 && (
          <p className="text-muted mb-0">
            No groups can be changed here. An administrator sets which ones in the
            orchestrator&apos;s USER_ASSIGNABLE_GROUPS.
          </p>
        )}

        {all.length > 0 && (
          <ul className="list-unstyled mb-0">
            {all.map(group => (
              <li key={group.id} className="form-check mb-2">
                <input
                  id={`group-${group.id}`}
                  type="checkbox"
                  className="form-check-input"
                  checked={selected.has(group.path)}
                  disabled={!editable || busy}
                  onChange={e => setSelected(prev => {
                    const next = new Set(prev)
                    if (e.target.checked) next.add(group.path)
                    else next.delete(group.path)
                    return next
                  })}
                />
                <label className="form-check-label font-monospace" htmlFor={`group-${group.id}`}>
                  {group.path}
                </label>
              </li>
            ))}
          </ul>
        )}

        {groups && groups.other.length > 0 && (
          <p className="form-text mt-3 mb-0">
            Also a member of (not changeable here):{' '}
            {groups.other.map(g => <span key={g.id} className="badge text-bg-secondary me-1 font-monospace">{g.path}</span>)}
          </p>
        )}
      </div>
      {editable && all.length > 0 && (
        <div className="card-footer d-flex align-items-center gap-2">
          <button type="button" className="btn btn-primary btn-sm" disabled={!dirty || busy} onClick={save}>
            {busy && <span className="spinner-border spinner-border-sm me-1" />}
            Save groups
          </button>
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={!dirty || busy}
            onClick={() => groups && setSelected(new Set(groups.assigned.map(g => g.path)))}>
            Discard
          </button>
          {dirty && (
            <span className="form-text mb-0">
              {toAdd.length > 0 && `+${toAdd.length} to join`}
              {toAdd.length > 0 && toRemove.length > 0 && ', '}
              {toRemove.length > 0 && `${toRemove.length} to leave`}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
