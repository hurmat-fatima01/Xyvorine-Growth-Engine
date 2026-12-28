import { createBrowserRouter } from 'react-router'
import { GuestOnly, RequireAdmin, RequireAuth } from './auth/routes.jsx'
import RouteError from './components/RouteError.jsx'
import Spinner from './components/ui/Spinner.jsx'
import AppLayout from './layouts/AppLayout.jsx'
import RootLayout from './layouts/RootLayout.jsx'
import HomePage from './pages/HomePage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'

// Pages load on demand, so a visitor downloads only the code for the screens they open.
const page = (load) => async () => ({ Component: (await load()).default })

const pageFallback = (
  <div className="flex justify-center py-16">
    <Spinner className="size-6 text-brand-600" />
  </div>
)

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <HomePage /> },
      {
        element: <GuestOnly />,
        hydrateFallbackElement: pageFallback,
        children: [
          { path: 'login', lazy: page(() => import('./pages/LoginPage.jsx')) },
          { path: 'register', lazy: page(() => import('./pages/RegisterPage.jsx')) },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    element: <RequireAuth />,
    errorElement: <RouteError />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            // Holds the spinner shown while a page's code loads, below the app header.
            hydrateFallbackElement: pageFallback,
            errorElement: <RouteError />,
            children: [
              { path: 'dashboard', lazy: page(() => import('./pages/DashboardPage.jsx')) },
              { path: 'opportunities', lazy: page(() => import('./pages/OpportunitiesPage.jsx')) },
              {
                path: 'opportunities/:id',
                lazy: page(() => import('./pages/OpportunityDetailPage.jsx')),
              },
              { path: 'saved', lazy: page(() => import('./pages/SavedPage.jsx')) },
              { path: 'profile', lazy: page(() => import('./pages/ProfilePage.jsx')) },
              { path: 'account', lazy: page(() => import('./pages/AccountPage.jsx')) },
              {
                path: 'admin',
                element: <RequireAdmin />,
                children: [
                  {
                    lazy: page(() => import('./layouts/AdminLayout.jsx')),
                    children: [
                      {
                        index: true,
                        lazy: page(() => import('./pages/admin/AdminOverviewPage.jsx')),
                      },
                      {
                        path: 'users',
                        lazy: page(() => import('./pages/admin/AdminUsersPage.jsx')),
                      },
                      {
                        path: 'ai-usage',
                        lazy: page(() => import('./pages/admin/AdminAiUsagePage.jsx')),
                      },
                      { path: 'data', lazy: page(() => import('./pages/admin/AdminDataPage.jsx')) },
                      {
                        path: 'errors',
                        lazy: page(() => import('./pages/admin/AdminErrorsPage.jsx')),
                      },
                    ],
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
