import { createBrowserRouter } from 'react-router'
import { GuestOnly, RequireAdmin, RequireAuth } from './auth/routes.jsx'
import Spinner from './components/ui/Spinner.jsx'
import AppLayout from './layouts/AppLayout.jsx'
import RootLayout from './layouts/RootLayout.jsx'
import AccountPage from './pages/AccountPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import HomePage from './pages/HomePage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import OpportunitiesPage from './pages/OpportunitiesPage.jsx'
import OpportunityDetailPage from './pages/OpportunityDetailPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import SavedPage from './pages/SavedPage.jsx'

// Loads a route's component on demand, keeping it out of the main bundle.
const lazyPage = (load) => async () => ({ Component: (await load()).default })

const pageFallback = (
  <div className="flex justify-center py-16">
    <Spinner className="size-6 text-brand-600" />
  </div>
)

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { index: true, element: <HomePage /> },
      {
        element: <GuestOnly />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: 'dashboard', element: <DashboardPage /> },
          { path: 'opportunities', element: <OpportunitiesPage /> },
          { path: 'opportunities/:id', element: <OpportunityDetailPage /> },
          { path: 'saved', element: <SavedPage /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'account', element: <AccountPage /> },
          {
            path: 'admin',
            element: <RequireAdmin />,
            hydrateFallbackElement: pageFallback,
            children: [
              {
                lazy: lazyPage(() => import('./layouts/AdminLayout.jsx')),
                children: [
                  {
                    index: true,
                    lazy: lazyPage(() => import('./pages/admin/AdminOverviewPage.jsx')),
                  },
                  {
                    path: 'users',
                    lazy: lazyPage(() => import('./pages/admin/AdminUsersPage.jsx')),
                  },
                  {
                    path: 'ai-usage',
                    lazy: lazyPage(() => import('./pages/admin/AdminAiUsagePage.jsx')),
                  },
                  { path: 'data', lazy: lazyPage(() => import('./pages/admin/AdminDataPage.jsx')) },
                  {
                    path: 'errors',
                    lazy: lazyPage(() => import('./pages/admin/AdminErrorsPage.jsx')),
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
])
