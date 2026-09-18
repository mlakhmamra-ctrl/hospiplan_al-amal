import { BrowserRouter, HashRouter, Routes, Route } from 'react-router-dom';
import Layout     from './components/Layout';
import Dashboard  from './pages/Dashboard';
import StaffPage  from './pages/StaffPage';
import ShiftsPage from './pages/ShiftsPage';
import AssignmentPage from './pages/AssignmentPage';
import AbsencePage    from './pages/AbsencePage';
import CertificationsPage from './pages/CertificationsPage';
import PlanningPage from './pages/PlanningPage';

export default function App() {
  const Router = import.meta.env.VITE_DEMO_MODE === 'true' ? HashRouter : BrowserRouter;
  return (
    <Router>
      <Layout>
        <Routes>
          <Route path="/"              element={<Dashboard />} />
          <Route path="/soignants"     element={<StaffPage />} />
          <Route path="/certifications" element={<CertificationsPage />} />
          <Route path="/gardes"        element={<ShiftsPage />} />
          <Route path="/affectations"  element={<AssignmentPage />} />
          <Route path="/absences"      element={<AbsencePage />} />
          <Route path="/planning"      element={<PlanningPage />} />
        </Routes>
      </Layout>
    </Router>
  );
}
