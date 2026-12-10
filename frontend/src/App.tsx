import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DashboardLayout } from './layouts/DashboardLayout';
import { EmailListPage } from './pages/EmailListPage';
import { OverviewPage } from './pages/OverviewPage';
import { ScheduleEmailPage } from './pages/ScheduleEmailPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<DashboardLayout />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/schedule" element={<ScheduleEmailPage />} />
          <Route
            path="/scheduled"
            element={
              <EmailListPage
                mode="scheduled"
                title="Scheduled Emails"
                subtitle="Pending BullMQ delayed jobs awaiting their scheduled delivery timestamp."
              />
            }
          />
          <Route
            path="/sent"
            element={
              <EmailListPage
                mode="sent"
                title="Sent Emails"
                subtitle="Emails processed through Ethereal fake SMTP with preview links (not delivered to real inboxes)."
              />
            }
          />
          <Route
            path="/failed"
            element={
              <EmailListPage
                mode="failed"
                title="Failed Emails"
                subtitle="Jobs that exhausted automatic retries. Inspect the failure reason or trigger a manual retry."
              />
            }
          />
          <Route
            path="/emails"
            element={
              <EmailListPage
                mode="all"
                title="All Emails"
                subtitle="Complete email audit log across all statuses."
              />
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
