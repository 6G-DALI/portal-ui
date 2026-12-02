import { useEffect, useState } from 'react'
import { FiLock } from 'react-icons/fi'
import Layout from './components/Layout'
import DashboardPage from './pages/DashboardPage'
import AccountPage from './pages/AccountPage'
import UsersPage from './pages/UsersPage'
import UserDetailPage from './pages/UserDetailPage'
import { canManageUsers } from './auth/permissions'
import type { Route, View } from './types'

const VIEWS: View[] = ['overview', 'account', 'users']

function parseHash(): Route {
  const [head, id] = window.location.hash.replace(/^#\/?/, '').split('/')
  const view = (VIEWS as string[]).includes(head) ? (head as View) : 'overview'
  return view === 'users' && id
    ? { view, userId: decodeURIComponent(id) }
    : { view }
}

/**
 * Hash routing, the same approach dataops-ui uses, so both apps behave
 * identically in the address bar. Three views is still not worth React Router;
 * when the portal grows, both apps should migrate together (guidelines §9).
 */
export default function App() {
  const [route, setRoute] = useState<Route>(parseHash)

  useEffect(() => {
    const onHashChange = () => setRoute(parseHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  function navigate(next: View) {
    window.location.hash = `#/${next}`
  }

  function page() {
    if (route.view === 'account') return <AccountPage />
    if (route.view === 'users') {
      // The orchestrator enforces this too; the check keeps non-admins from seeing a
      // page that can only show them a 403.
      if (!canManageUsers()) {
        return (
          <div className="card state-panel" role="alert">
            <div className="card-body text-center">
              <FiLock className="state-panel-icon" aria-hidden="true" />
              <h2 className="state-panel-title">Not available</h2>
              <p className="state-panel-text">User management requires the user-admin role.</p>
            </div>
          </div>
        )
      }
      return route.userId ? <UserDetailPage userId={route.userId} /> : <UsersPage />
    }
    return <DashboardPage />
  }

  return (
    <>
      {/* §22: skip-to-content must be the first focusable element. */}
      <a className="skip-to-content" href="#main">Skip to content</a>
      <Layout view={route.view} userId={route.userId} onNavigate={navigate}>
        {page()}
      </Layout>
    </>
  )
}
