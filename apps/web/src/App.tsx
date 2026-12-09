
import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';

import { AppLayout, PagePlaceholder } from '@/components/layout/app-layout';

const DashboardPage = lazy(
  () => import('@/features/dashboard/dashboard-page'),
);
const JobsPage = lazy(() => import('@/features/jobs/jobs-page'));

function App() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <div className="text-sm text-muted-foreground">
            Loading TaskFlow...
          </div>
        </div>
      }
    >
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="jobs" element={<JobsPage />} />
          <Route
            path="workers"
            element={
              <PagePlaceholder
                title="Workers"
                description="Monitor registered workers, heartbeats, and workload."
              />
            }
          />
          <Route
            path="schedules"
            element={
              <PagePlaceholder
                title="Schedules"
                description="Manage delayed jobs and recurring schedules."
              />
            }
          />
          <Route
            path="monitoring"
            element={
              <PagePlaceholder
                title="Monitoring"
                description="Track processing rates, failures, and queue health."
              />
            }
          />
          <Route
            path="settings"
            element={
              <PagePlaceholder
                title="Settings"
                description="Manage your TaskFlow workspace configuration."
              />
            }
          />
          <Route
            path="*"
            element={
              <PagePlaceholder
                title="Page not found"
                description="The page you're looking for doesn't exist."
              />
            }
          />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default App;
