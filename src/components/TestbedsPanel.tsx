import { useMemo, useState } from 'react'
import { FiAlertTriangle, FiCheck } from 'react-icons/fi'
import type {
  AccessChanges,
  CatalogueLevel,
  TestbedAccess,
  TestbedAccessChange,
  UserAccess,
} from '../api/admin'

/**
 * The user's access to testbeds, edited per testbed: whether they administer
 * it (membership of its Keycloak group) and their catalogue level. Changes are
 * collected and saved together, after a summary of what will change.
 */

const LEVELS: { value: CatalogueLevel; label: string; help: string }[] = [
  { value: 'reader', label: 'Reader', help: 'sees the datasets' },
  { value: 'contributor', label: 'Contributor', help: 'creates and edits datasets' },
  { value: 'publisher', label: 'Publisher', help: 'publishes and deletes datasets' },
]
const levelLabel = (l: CatalogueLevel | null) => LEVELS.find(x => x.value === l)?.label ?? 'None'

interface Draft {
  administrator?: boolean
  catalogueLevel?: CatalogueLevel | null
}

interface Change extends TestbedAccessChange {
  name: string
  from: { administrator: boolean; catalogueLevel: CatalogueLevel | null }
}

interface Props {
  access: UserAccess
  canEdit: boolean
  onApply: (changes: AccessChanges) => Promise<void>
}

export default function TestbedsPanel({ access, canEdit, onApply }: Props) {
  const [draft, setDraft] = useState<Record<string, Draft>>({})
  const [added, setAdded] = useState<string[]>([])
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  // Rows: what the user has now, plus testbeds added from the picker.
  const rows = useMemo(() => {
    const extra = access.availableTestbeds
      .filter(t => added.includes(t.slug))
      .map<TestbedAccess>(t => ({ ...t, administrator: false, catalogueLevel: null }))
    return [...access.testbeds, ...extra]
  }, [access, added])

  const now = (tb: TestbedAccess) => ({
    administrator: draft[tb.slug]?.administrator ?? tb.administrator,
    catalogueLevel: draft[tb.slug]?.catalogueLevel !== undefined ? draft[tb.slug].catalogueLevel! : tb.catalogueLevel,
  })

  const changes = useMemo(() => rows.flatMap<Change>(tb => {
    const was = { administrator: tb.administrator, catalogueLevel: tb.catalogueLevel }
    const cur = {
      administrator: draft[tb.slug]?.administrator ?? was.administrator,
      catalogueLevel: draft[tb.slug]?.catalogueLevel !== undefined ? draft[tb.slug].catalogueLevel! : was.catalogueLevel,
    }
    const change: Change = { slug: tb.slug, name: tb.name, from: was }
    if (cur.administrator !== was.administrator) change.administrator = cur.administrator
    if (cur.catalogueLevel !== was.catalogueLevel) change.catalogueLevel = cur.catalogueLevel
    return change.administrator !== undefined || change.catalogueLevel !== undefined ? [change] : []
  }), [rows, draft])

  const dirty = changes.length > 0
  const pickable = access.availableTestbeds.filter(t => !added.includes(t.slug))

  function edit(slug: string, patch: Draft) {
    setSaved(false)
    setDraft(prev => ({ ...prev, [slug]: { ...prev[slug], ...patch } }))
  }

  function discard() {
    setDraft({})
    setAdded([])
    setPick('')
  }

  async function save() {
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      await onApply({
        testbeds: changes.map(({ slug, administrator, catalogueLevel }) => ({
          slug,
          ...(administrator !== undefined ? { administrator } : {}),
          ...(catalogueLevel !== undefined ? { catalogueLevel } : {}),
        })),
      })
      discard()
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
            <FiCheck aria-hidden="true" /> Testbed access updated.
          </div>
        )}

        <p className="form-text">
          <strong>Administrator</strong> lets the user manage the testbed in DataOps: its connector, assets and
          catalogue access. <strong>Catalogue</strong> sets what they can do with the testbed&apos;s datasets.
        </p>
        {access.testbedAdmin && (
          <div className="alert alert-info small" role="status">
            <strong>Testbed administrator (platform role).</strong> This user can open every testbed and the
            registry, whether or not it is listed below. The role is granted in Keycloak.
          </div>
        )}

        {rows.length === 0 ? (
          <p className="text-muted small">Not an administrator of, and without catalogue access to, any testbed.</p>
        ) : (
          <div className="table-responsive">
            <table className="table table-sm align-middle">
              <thead>
                <tr>
                  <th scope="col">Testbed</th>
                  <th scope="col">Status</th>
                  <th scope="col">Administrator</th>
                  <th scope="col">Catalogue</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(tb => {
                  const cur = now(tb)
                  return (
                    <tr key={tb.slug} className={changes.some(c => c.slug === tb.slug) ? 'table-warning' : undefined}>
                      <td>
                        {tb.name}
                        <span className="d-block text-muted small font-monospace">{tb.slug}</span>
                      </td>
                      <td><span className="badge text-bg-secondary">{tb.status}</span></td>
                      <td>
                        <div className="form-check form-switch mb-0">
                          <input id={`adm-${tb.slug}`} type="checkbox" role="switch" className="form-check-input"
                            checked={cur.administrator} disabled={!canEdit || busy}
                            onChange={e => edit(tb.slug, { administrator: e.target.checked })} />
                          <label className="form-check-label small" htmlFor={`adm-${tb.slug}`}>
                            {cur.administrator ? 'Yes' : 'No'}
                          </label>
                        </div>
                      </td>
                      <td>
                        <label className="visually-hidden" htmlFor={`cat-${tb.slug}`}>Catalogue access to {tb.name}</label>
                        <select id={`cat-${tb.slug}`} className="form-select form-select-sm w-auto"
                          value={cur.catalogueLevel ?? ''}
                          disabled={!canEdit || busy || !tb.hasCatalogue}
                          onChange={e => edit(tb.slug, { catalogueLevel: (e.target.value || null) as CatalogueLevel | null })}>
                          <option value="">None</option>
                          {LEVELS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
                        </select>
                        <span className="d-block text-muted small">
                          {!tb.hasCatalogue
                            ? 'No catalogue yet: created when the testbed is provisioned.'
                            : LEVELS.find(l => l.value === cur.catalogueLevel)?.help ?? ''}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {canEdit && pickable.length > 0 && (
          <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
            <label className="visually-hidden" htmlFor="add-testbed">Add a testbed</label>
            <select id="add-testbed" className="form-select form-select-sm w-auto" value={pick}
              onChange={e => setPick(e.target.value)} disabled={busy}>
              <option value="">Add a testbed…</option>
              {pickable.map(t => <option key={t.slug} value={t.slug}>{t.name} ({t.slug})</option>)}
            </select>
            <button type="button" className="btn btn-outline-secondary btn-sm" disabled={!pick || busy}
              onClick={() => { setAdded(a => [...a, pick]); setPick('') }}>
              Add
            </button>
          </div>
        )}

        {access.orphanGroups.length > 0 && (
          <div className="alert alert-warning small" role="status">
            In testbed groups that match no registered testbed:{' '}
            {access.orphanGroups.map(g => <code key={g} className="me-1">{g}</code>)}
            The testbed may have been deregistered, or the group name has a typo. Remove them in Keycloak.
          </div>
        )}

        {dirty && (
          <div className="border rounded p-2 small" aria-live="polite">
            <strong>Will change:</strong>
            <ul className="mb-0 ps-3">
              {changes.map(c => (
                <li key={c.slug}>
                  {c.name}
                  {c.administrator !== undefined && (
                    <>: {c.administrator ? 'becomes an administrator' : 'stops being an administrator'}</>
                  )}
                  {c.catalogueLevel !== undefined && (
                    <>{c.administrator !== undefined ? '; ' : ': '}catalogue {levelLabel(c.from.catalogueLevel)} → {levelLabel(c.catalogueLevel)}</>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {canEdit && (
        <div className="card-footer d-flex align-items-center gap-2">
          <button type="button" className="btn btn-primary btn-sm" disabled={!dirty || busy} onClick={save}>
            {busy && <span className="spinner-border spinner-border-sm me-1" />}
            Save testbed access
          </button>
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={!dirty || busy} onClick={discard}>
            Discard
          </button>
          {!dirty && !busy && <span className="form-text mb-0">No changes to save.</span>}
        </div>
      )}
    </div>
  )
}
