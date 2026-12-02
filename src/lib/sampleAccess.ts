import type { AccessChanges, AccessItem, ServiceAccess, UserAccess } from '../api/admin'

/**
 * Made-up access data for checking the access panels before the orchestrator
 * serves GET/PUT /users/{id}/access. Loaded only by the dev server (see
 * UserAccessPanels) and always shown under a "sample data" banner, so it can
 * never pass for a real user's permissions. The MLOps roles in particular are
 * placeholders: the real ones are not defined anywhere in this repository.
 */
export type SampleKey = 'mixed' | 'platform' | 'none'

const ALL_TESTBEDS = [
  { slug: 'kul', name: 'KU Leuven', status: 'provisioned', hasCatalogue: true },
  { slug: 'isi', name: 'ISI Athens', status: 'provisioned', hasCatalogue: true },
  { slug: 'eur', name: 'Eurecom', status: 'requested', hasCatalogue: false },
  { slug: 'new', name: 'New testbed', status: 'draft', hasCatalogue: true },
  { slug: 'lab', name: 'Sparkworks lab', status: 'provisioned', hasCatalogue: true },
]

/** The registered testbeds a sample user has no access to. */
export function availableFor(access: UserAccess): UserAccess['availableTestbeds'] {
  const have = new Set(access.testbeds.map(t => t.slug))
  return ALL_TESTBEDS.filter(t => !have.has(t.slug))
}

const item = (i: Omit<AccessItem, 'editable'> & { editable?: boolean }): AccessItem => ({ editable: true, ...i })

function services(
  dataops: 0 | 1 | 2 | 3, // 0 none, 1 viewer, 2 operator, 3 manager
  mlopsUser: string | boolean,
  mlopsAdmin: boolean,
  testbedAdmin = false,
  userAdmin = false,
): ServiceAccess[] {
  return [
    {
      key: 'dataops',
      title: 'DataOps',
      items: [
        item({
          kind: 'group', id: '/dataops-viewers', label: 'Viewer', granted: dataops === 1,
          description: 'Sees DAGs, runs and datasets; cannot start or change anything. Each level includes the ones before it, so one is enough.',
        }),
        item({
          kind: 'group', id: '/dataops-operators', label: 'Operator', granted: dataops === 2,
          description: 'Also starts and re-runs DAGs and submits and deletes datasets. Each level includes the ones before it, so one is enough.',
        }),
        item({
          kind: 'group', id: '/dataops-managers', label: 'Manager', granted: dataops === 3,
          description: 'Also pauses and unpauses DAGs, creates DAGs and tasks, and registers services. Each level includes the ones before it, so one is enough.',
        }),
      ],
    },
    {
      key: 'mlops',
      title: 'MLOps',
      items: [
        item({
          kind: 'role', id: 'mlops-user', label: 'User (placeholder)', granted: Boolean(mlopsUser),
          viaGroup: typeof mlopsUser === 'string' ? mlopsUser : null, editable: typeof mlopsUser !== 'string',
          description: 'Placeholder: trains and registers models.',
        }),
        item({
          kind: 'role', id: 'mlops-admin', label: 'Administrator (placeholder)', granted: mlopsAdmin,
          description: 'Placeholder: manages MLOps projects and who can use them.',
        }),
      ],
    },
    {
      key: 'platform',
      title: 'Platform administration',
      description: 'Platform-wide roles. They give control over every testbed or over all users, so grant them '
        + 'sparingly. They are listed here, and can be changed, only by a user administrator.',
      items: [
        item({
          kind: 'role', id: 'testbed-admin', label: 'Testbed administrator', granted: testbedAdmin,
          description: 'Manages every testbed and the registry.',
        }),
        item({
          kind: 'role', id: 'user-admin', label: 'User administrator', granted: userAdmin,
          description: 'Manages users, roles and groups, including these two roles.',
        }),
      ],
    },
  ]
}

export const SAMPLES: Record<SampleKey, { label: string; access: UserAccess }> = {
  mixed: {
    label: 'Testbed owner, several levels',
    access: {
      testbedAdmin: false,
      userAdmin: false,
      services: services(2, '/6g-dali', false),
      testbeds: [
        { ...ALL_TESTBEDS[0], administrator: true, catalogueLevel: 'publisher' },
        { ...ALL_TESTBEDS[1], administrator: false, catalogueLevel: 'contributor' },
        { ...ALL_TESTBEDS[2], administrator: true, catalogueLevel: null },
        { ...ALL_TESTBEDS[3], administrator: false, catalogueLevel: 'reader' },
      ],
      orphanGroups: ['/testbeds/old-lab'],
      availableTestbeds: [ALL_TESTBEDS[4]],
    },
  },
  platform: {
    label: 'Platform administrator',
    access: {
      testbedAdmin: true,
      userAdmin: true,
      services: services(3, true, true, true, true),
      testbeds: [],
      orphanGroups: [],
      availableTestbeds: ALL_TESTBEDS,
    },
  },
  none: {
    label: 'No special access',
    access: {
      testbedAdmin: false,
      userAdmin: false,
      services: services(0, false, false),
      testbeds: [],
      orphanGroups: [],
      availableTestbeds: ALL_TESTBEDS,
    },
  },
}

/** What saving does in sample mode: change the copy on screen, nothing else. */
export function applyChanges(access: UserAccess, changes: AccessChanges): UserAccess {
  const next = structuredClone(access)
  for (const c of changes.testbeds ?? []) {
    let tb = next.testbeds.find(t => t.slug === c.slug)
    if (!tb) {
      const ref = ALL_TESTBEDS.find(t => t.slug === c.slug)
      if (!ref) continue
      tb = { ...ref, administrator: false, catalogueLevel: null }
      next.testbeds.push(tb)
    }
    if (c.administrator !== undefined) tb.administrator = c.administrator
    if (c.catalogueLevel !== undefined) tb.catalogueLevel = c.catalogueLevel
  }
  next.testbeds = next.testbeds.filter(t => t.administrator || t.catalogueLevel)
  next.availableTestbeds = availableFor(next)
  for (const c of changes.items ?? []) {
    for (const service of next.services) {
      const found = service.items.find(i => i.kind === c.kind && i.id === c.id)
      if (found) found.granted = c.granted
    }
  }
  return next
}
