import keycloak from './keycloak'
import { config } from '../config'

/**
 * Whether to offer user management. It needs the user-admin realm role, which
 * the orchestrator checks again on every request (its USER_ADMIN_ROLE). This
 * only decides what the UI shows; hiding a control here is a convenience and
 * never the security boundary.
 *
 * The role arrives in the access token's realm_access claim. The page is also
 * hidden when no orchestrator URL is configured, since it would have nothing
 * to talk to.
 */
export const USER_ADMIN_ROLE = 'user-admin'

export function canManageUsers(): boolean {
  return Boolean(config.orchestratorUrl) && keycloak.hasRealmRole(USER_ADMIN_ROLE)
}

/** The Keycloak user id of whoever is signed in (the token sub claim). */
export function currentUserId(): string | undefined {
  return keycloak.tokenParsed?.sub
}
