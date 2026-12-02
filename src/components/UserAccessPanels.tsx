import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react'
import { FiAlertTriangle } from 'react-icons/fi'
import {
  AdminApiError,
  changeUserAccess,
  getUserAccess,
  type AccessChanges,
  type UserAccess,
} from '../api/admin'
import type { SampleKey } from '../lib/sampleAccess'
import ServicePanel from './ServicePanel'
import TestbedsPanel from './TestbedsPanel'

/**
 * What this user can reach, as tabs: Testbeds, then one for each service the
 * orchestrator reports (DataOps, MLOps, Platform administration), then any
 * tabs the page adds (Roles, Groups). One fetch feeds the access tabs; each
 * panel saves its own changes through the same call.
 *
 * Every tab stays mounted and the inactive ones are only hidden, so edits not
 * yet saved in one tab survive a visit to another.
 *
 * Until the orchestrator serves /users/{id}/access, the dev server falls back
 * to made-up data behind a visible banner so the layout and the flow can be
 * checked; saving then only changes the sample on screen. That branch sits
 * behind import.meta.env.DEV, so production builds drop it.
 */

export interface ExtraTab {
  key: string
  label: string
  content: ReactNode
}

interface Props {
  userId: string
  /** Whether the viewer may change anything. */
  editable: boolean
  /** Viewing your own account: editable too, except that you cannot remove your own user-administrator role. */
  isSelf: boolean
  /** Tabs the page adds after the access ones. */
  extraTabs?: ExtraTab[]
}

type Samples = typeof import('../lib/sampleAccess')

export default function UserAccessPanels({ userId, editable, isSelf, extraTabs = [] }: Props) {
  const [access, setAccess] = useState<UserAccess | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sample, setSample] = useState<SampleKey | null>(null)
  const [sampleMod, setSampleMod] = useState<Samples | null>(null)
  const [active, setActive] = useState('testbeds')

  useEffect(() => {
    let live = true
    setAccess(null)
    setError(null)
    setSample(null)
    getUserAccess(userId)
      .then(a => { if (live) setAccess(a) })
      .catch(async err => {
        if (!live) return
        // Endpoint not deployed yet: dev only, and labelled as sample data.
        if (import.meta.env.DEV && err instanceof AdminApiError && err.status === 404) {
          const mod = await import('../lib/sampleAccess')
          if (!live) return
          setSampleMod(mod)
          setSample('mixed')
          setAccess(structuredClone(mod.SAMPLES.mixed.access))
          return
        }
        setError(err instanceof Error ? err.message : 'Could not load access.')
      })
    return () => { live = false }
  }, [userId])

  function switchSample(key: SampleKey) {
    if (!sampleMod) return
    setSample(key)
    setAccess(structuredClone(sampleMod.SAMPLES[key].access))
  }

  /** Saves through the orchestrator, or, in sample mode, changes only the copy on screen. */
  async function apply(changes: AccessChanges): Promise<void> {
    if (sample && sampleMod && access) {
      setAccess(sampleMod.applyChanges(access, changes))
      return
    }
    setAccess(await changeUserAccess(userId, changes))
  }

  const loading = !access && !error
  const tabs: ExtraTab[] = [
    {
      key: 'testbeds',
      label: 'Testbeds',
      content: access
        ? <TestbedsPanel access={access} canEdit={editable} onApply={apply} />
        : loading
          ? <div className="card"><div className="card-body"><div className="skeleton" style={{ height: 60 }} aria-busy="true" /></div></div>
          : null,
    },
    ...(access?.services ?? []).map(service => ({
      key: service.key,
      label: service.title,
      content: <ServicePanel service={service} canEdit={editable} isSelf={isSelf} onApply={apply} />,
    })),
    ...extraTabs,
  ]
  const current = tabs.some(t => t.key === active) ? active : 'testbeds'

  /** Arrow keys, Home and End move between tabs, as in the ARIA tabs pattern. */
  function onKeyDown(event: KeyboardEvent) {
    const index = tabs.findIndex(t => t.key === current)
    const move: Record<string, number> = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }
    if (!(event.key in move)) return
    event.preventDefault()
    const next = tabs[move[event.key]].key
    setActive(next)
    document.getElementById(`access-tab-${next}`)?.focus()
  }

  return (
    <>
      {sample && sampleMod && (
        <div className="col-12">
          <div className="alert alert-warning d-flex flex-wrap align-items-center gap-2 mb-0" role="status">
            <strong>Sample data.</strong>
            <span>
              The orchestrator does not serve access yet: these tabs show made-up examples (the MLOps roles are
              placeholders), and saving changes only what is on screen.
            </span>
            <label className="ms-auto d-flex align-items-center gap-2 mb-0 small">
              Show
              <select className="form-select form-select-sm" value={sample}
                onChange={e => switchSample(e.target.value as SampleKey)}>
                {(Object.keys(sampleMod.SAMPLES) as SampleKey[]).map(k => (
                  <option key={k} value={k}>{sampleMod.SAMPLES[k].label}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}

      {error && (
        <div className="col-12">
          <div className="alert alert-danger d-flex align-items-center gap-2 mb-0" role="alert">
            <FiAlertTriangle aria-hidden="true" /> {error}
          </div>
        </div>
      )}

      <div className="col-12">
        <ul className="nav nav-tabs flex-nowrap overflow-auto" role="tablist" aria-label="Permissions"
          onKeyDown={onKeyDown}>
          {tabs.map(tab => (
            <li className="nav-item" role="presentation" key={tab.key}>
              <button type="button" role="tab" id={`access-tab-${tab.key}`}
                className={`nav-link text-nowrap${tab.key === current ? ' active' : ''}`}
                aria-selected={tab.key === current} aria-controls={`access-panel-${tab.key}`}
                tabIndex={tab.key === current ? 0 : -1} onClick={() => setActive(tab.key)}>
                {tab.label}
              </button>
            </li>
          ))}
        </ul>
        <div className="pt-3">
          {tabs.map(tab => (
            <div key={tab.key} role="tabpanel" id={`access-panel-${tab.key}`}
              aria-labelledby={`access-tab-${tab.key}`} hidden={tab.key !== current}>
              {tab.content}
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
