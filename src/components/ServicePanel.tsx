import { useMemo, useState } from 'react'
import { FiAlertTriangle, FiCheck } from 'react-icons/fi'
import type { AccessChanges, AccessItem, ServiceAccess } from '../api/admin'
import { USER_ADMIN_ROLE } from '../auth/permissions'

/**
 * The roles and groups that grant access to one service (DataOps, MLOps), in
 * plain words, with a switch for each. What appears here is decided by the
 * orchestrator, not the browser: it only offers items it is configured to
 * manage, and refuses anything else on save.
 *
 * An item the user holds through a group is shown as on and locked, with the
 * group named: it has to be removed there, since switching it off here would
 * change nothing.
 */

interface Props {
  service: ServiceAccess
  canEdit: boolean
  isSelf: boolean
  onApply: (changes: AccessChanges) => Promise<void>
}

const keyOf = (i: AccessItem) => `${i.kind}:${i.id}`

export default function ServicePanel({ service, canEdit, isSelf, onApply }: Props) {
  // Edits not yet saved, keyed by item.
  const [draft, setDraft] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const changes = useMemo(
    () => service.items.filter(i => keyOf(i) in draft && draft[keyOf(i)] !== i.granted),
    [service.items, draft],
  )
  const dirty = changes.length > 0
  const editableItems = service.items.some(i => i.editable)

  async function save() {
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      await onApply({ items: changes.map(i => ({ kind: i.kind, id: i.id, granted: draft[keyOf(i)] })) })
      setDraft({})
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the changes.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card">
      <div className="card-body">
        {error && (
          <div className="alert alert-danger d-flex align-items-center gap-2" role="alert">
            <FiAlertTriangle aria-hidden="true" /> {error}
          </div>
        )}
        {saved && !dirty && (
          <div className="alert alert-success d-flex align-items-center gap-2" role="status">
            <FiCheck aria-hidden="true" /> {service.title} access updated.
          </div>
        )}

        <p className="form-text">
          {service.description || `What this user may do in ${service.title}.`}
        </p>

        {service.items.length === 0 ? (
          <p className="text-muted small mb-0">
            No access roles are set up for {service.title}. An administrator defines them in the orchestrator.
          </p>
        ) : (
          <ul className="list-unstyled mb-0">
            {service.items.map(item => {
              const checked = draft[keyOf(item)] ?? item.granted
              // Your own user-administrator role stays: losing it would lock you out of this page.
              const ownAdminRole = isSelf && item.kind === 'role' && item.id === USER_ADMIN_ROLE && item.granted
              const locked = !canEdit || !item.editable || busy || ownAdminRole
              return (
                <li key={keyOf(item)} className="form-check form-switch mb-3">
                  <input id={`svc-${service.key}-${keyOf(item)}`} type="checkbox" role="switch"
                    className="form-check-input" checked={checked} disabled={locked}
                    onChange={e => setDraft(prev => ({ ...prev, [keyOf(item)]: e.target.checked }))} />
                  <label className="form-check-label" htmlFor={`svc-${service.key}-${keyOf(item)}`}>
                    <strong>{item.label}</strong>
                    {item.viaGroup && (
                      <span className="badge text-bg-secondary ms-2">
                        through group <span className="font-monospace">{item.viaGroup}</span>
                      </span>
                    )}
                    {item.description && <span className="d-block text-muted small">{item.description}</span>}
                    {item.viaGroup && (
                      <span className="d-block text-muted small">
                        Remove the user from that group to take this away.
                      </span>
                    )}
                    {ownAdminRole && (
                      <span className="d-block text-muted small">
                        You cannot remove your own user-administrator role. Another user administrator can.
                      </span>
                    )}
                  </label>
                </li>
              )
            })}
          </ul>
        )}

        {dirty && (
          <div className="border rounded p-2 small mt-2" aria-live="polite">
            <strong>Will change:</strong>
            <ul className="mb-0 ps-3">
              {changes.map(i => (
                <li key={keyOf(i)}>{i.label}: {draft[keyOf(i)] ? 'granted' : 'removed'}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {canEdit && editableItems && (
        <div className="card-footer d-flex align-items-center gap-2">
          <button type="button" className="btn btn-primary btn-sm" disabled={!dirty || busy} onClick={save}>
            {busy && <span className="spinner-border spinner-border-sm me-1" />}
            Save {service.title} access
          </button>
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={!dirty || busy}
            onClick={() => setDraft({})}>
            Discard
          </button>
          {!dirty && !busy && <span className="form-text mb-0">No changes to save.</span>}
        </div>
      )}
    </div>
  )
}
