import { config } from '../config'
import { authHeader } from './account'

/**
 * Client for the DataOps orchestrator's /users endpoints.
 *
 * The portal has no backend and no Keycloak admin rights of its own. The
 * orchestrator holds the service-account client, decides who may call (the
 * user-admin realm role), limits which realm roles can be assigned, and logs
 * every change. This file only sends the signed-in user's access token and
 * turns the answers into something the pages can show.
 *
 * Needs VITE_ORCHESTRATOR_URL, and the portal origin allowed by the
 * orchestrator's CORS settings.
 */

const BASE = config.orchestratorUrl.replace(/\/+$/, '')

export interface AdminUser {
  id: string
  username: string
  firstName?: string | null
  lastName?: string | null
  email?: string | null
  emailVerified?: boolean
  enabled: boolean
  createdTimestamp?: number | null
}

export interface RealmRole {
  id: string
  name: string
  description?: string | null
  composite?: boolean
}

export interface NewUser {
  username: string
  firstName: string
  lastName: string
  email: string
}

export class AdminApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'AdminApiError'
    this.status = status
  }
}

/** The orchestrator answers errors as { detail: string } (FastAPI), or a list for body validation. */
async function readError(response: Response): Promise<AdminApiError> {
  if (response.status === 401) {
    return new AdminApiError('Your session has expired. Reload the page to sign in again.', 401)
  }
  let detail = ''
  try {
    const body = await response.json() as { detail?: unknown }
    if (typeof body.detail === 'string') detail = body.detail
    else if (Array.isArray(body.detail)) detail = 'Some values are not valid.'
  } catch {
    // No JSON body.
  }
  if (response.status === 403) {
    return new AdminApiError(detail || 'You are not allowed to do this.', 403)
  }
  return new AdminApiError(detail || `The orchestrator returned ${response.status}.`, response.status)
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(await authHeader()),
      },
    })
  } catch {
    throw new AdminApiError(
      'Could not reach the orchestrator. Check VITE_ORCHESTRATOR_URL and that this origin '
      + 'is in the orchestrator\'s CORS_ORIGINS.',
      0,
    )
  }
  if (!response.ok) throw await readError(response)
  return response
}

const userPath = (id: string) => `/users/${encodeURIComponent(id)}`

export interface UserPage {
  users: AdminUser[]
  total: number
}

export async function listUsers(search: string, first: number, max: number): Promise<UserPage> {
  const query = new URLSearchParams({ first: String(first), max: String(max) })
  if (search.trim()) query.set('search', search.trim())
  return (await request(`/users?${query}`)).json() as Promise<UserPage>
}

export async function getUser(id: string): Promise<AdminUser> {
  return (await request(userPath(id))).json() as Promise<AdminUser>
}

export interface CreatedUser extends AdminUser {
  /** False when the invitation e-mail could not be sent (the user exists regardless). */
  inviteSent: boolean
}

export async function createUser(user: NewUser, sendInvite: boolean): Promise<CreatedUser> {
  const response = await request('/users', {
    method: 'POST',
    body: JSON.stringify({ ...user, sendInvite }),
  })
  return response.json() as Promise<CreatedUser>
}

export async function updateUser(
  id: string,
  patch: Partial<Pick<AdminUser, 'firstName' | 'lastName' | 'email' | 'enabled' | 'emailVerified'>>,
): Promise<AdminUser> {
  const response = await request(userPath(id), { method: 'PATCH', body: JSON.stringify(patch) })
  return response.json() as Promise<AdminUser>
}

export interface UserRoles {
  assigned: RealmRole[]
  available: RealmRole[]
}

export async function getUserRoles(id: string): Promise<UserRoles> {
  return (await request(`${userPath(id)}/roles`)).json() as Promise<UserRoles>
}

/** Grants and revokes realm roles by name in one call; the server refuses the whole request if any is not allowed. */
export async function changeUserRoles(id: string, add: string[], remove: string[]): Promise<UserRoles> {
  const response = await request(`${userPath(id)}/roles`, {
    method: 'PUT',
    body: JSON.stringify({ add, remove }),
  })
  return response.json() as Promise<UserRoles>
}

export type UserAction = 'UPDATE_PASSWORD' | 'VERIFY_EMAIL'

/** Emails the user a link to complete the given actions. Needs SMTP on the realm. */
export async function sendActionEmail(id: string, actions: UserAction[]): Promise<void> {
  await request(`${userPath(id)}/actions`, { method: 'POST', body: JSON.stringify({ actions }) })
}

export interface UserGroup {
  id: string
  name: string
  path: string
}

export interface UserGroups {
  assigned: UserGroup[]
  available: UserGroup[]
  /** Groups the user is in that cannot be changed here; shown for information. */
  other: UserGroup[]
}

export async function getUserGroups(id: string): Promise<UserGroups> {
  return (await request(`${userPath(id)}/groups`)).json() as Promise<UserGroups>
}

export type CatalogueLevel = 'reader' | 'contributor' | 'publisher'

export interface TestbedAccess {
  slug: string
  name: string
  /** Registry status, e.g. draft, requested, provisioned. */
  status: string
  /** Member of the testbed's Keycloak group: works with the testbed in DataOps. */
  administrator: boolean
  /** Access to the testbed's catalogue, or null for none. */
  catalogueLevel: CatalogueLevel | null
  /** False until the testbed has a catalogue: the catalogue level cannot be set. */
  hasCatalogue: boolean
}

/** What a user can reach, derived by the orchestrator from their roles and groups. */
export interface UserAccess {
  /** Realm role testbed-admin: every testbed and the registry. */
  testbedAdmin: boolean
  /** Realm role user-admin: may manage users. */
  userAdmin: boolean
  /** One entry per service panel (DataOps, MLOps): the roles and groups that grant access to it. */
  services: ServiceAccess[]
  /** Testbeds where the user is an administrator or holds catalogue access. */
  testbeds: TestbedAccess[]
  /** Testbed groups the user is in that match no registered testbed (typo, deregistered). */
  orphanGroups: string[]
  /** Registered testbeds the user has no access to yet: what the "add testbed" picker offers. */
  availableTestbeds: TestbedRef[]
}

export interface TestbedRef {
  slug: string
  name: string
  status: string
  /** False until the testbed has a catalogue (provisioning creates it): there is no catalogue access to give. */
  hasCatalogue: boolean
}

/** One testbed's change. A field left out is kept; catalogueLevel null removes catalogue access. */
export interface TestbedAccessChange {
  slug: string
  administrator?: boolean
  catalogueLevel?: CatalogueLevel | null
}

/** A service the portal shows access for, e.g. DataOps or MLOps. */
export interface ServiceAccess {
  key: string
  title: string
  /** One sentence under the title; empty for the default "what this user may do in X". */
  description?: string
  items: AccessItem[]
}

/** One Keycloak role or group that grants something in a service, described in plain words. */
export interface AccessItem {
  kind: 'role' | 'group'
  /** The realm role name, or the group path. */
  id: string
  label: string
  description?: string
  granted: boolean
  /** Set when the user holds it through a group (or composite role) rather than directly: it is removed there. */
  viaGroup?: string | null
  /** False for items that cannot be changed from the portal. */
  editable: boolean
}

/** One role or group to grant (true) or revoke (false). */
export interface ItemChange {
  kind: 'role' | 'group'
  id: string
  granted: boolean
}

/** What a save sends: testbed changes and/or service role and group changes. */
export interface AccessChanges {
  testbeds?: TestbedAccessChange[]
  items?: ItemChange[]
}

export async function getUserAccess(id: string): Promise<UserAccess> {
  return (await request(`${userPath(id)}/access`)).json() as Promise<UserAccess>
}

/** Applies access changes in one call and returns the user's access as it is afterwards. */
export async function changeUserAccess(id: string, changes: AccessChanges): Promise<UserAccess> {
  const response = await request(`${userPath(id)}/access`, {
    method: 'PUT',
    body: JSON.stringify(changes),
  })
  return response.json() as Promise<UserAccess>
}

/** Joins and leaves groups by path in one call; the server refuses the whole request if any is not allowed. */
export async function changeUserGroups(id: string, add: string[], remove: string[]): Promise<UserGroups> {
  const response = await request(`${userPath(id)}/groups`, {
    method: 'PUT',
    body: JSON.stringify({ add, remove }),
  })
  return response.json() as Promise<UserGroups>
}
