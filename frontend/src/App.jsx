import { BrowserRouter, HashRouter, Navigate, Routes, Route } from 'react-router-dom';
import AuthProvider from './components/AuthProvider';
import Layout     from './components/Layout';
import Dashboard  from './pages/Dashboard';
import ManagerReport from './pages/ManagerReport';
import StaffPage  from './pages/StaffPage';
import ShiftsPage from './pages/ShiftsPage';
import AssignmentPage from './pages/AssignmentPage';
import AbsencePage    from './pages/AbsencePage';
import CertificationsPage from './pages/CertificationsPage';
import PlanningPage from './pages/PlanningPage';
import AccountsPage from './pages/AccountsPage';
import TrainingsPage from './pages/TrainingsPage';
import AttestationPage from './pages/AttestationPage';
import { isDemo, useAuth } from './hooks/useAuth';

function AppRoutes() {
  const { isAdmin, isManager } = useAuth();
  return (
    <Routes>
      <Route path="/"              element={<Dashboard />} />
      <Route path="/certifications" element={<CertificationsPage />} />
      <Route path="/gardes"        element={<ShiftsPage />} />
      {isManager && <Route path="/chiffres" element={<ManagerReport />} />}
      {isManager && <Route path="/affectations"  element={<AssignmentPage />} />}
      <Route path="/absences"      element={<AbsencePage />} />
      {!isDemo && <Route path="/formations" element={<TrainingsPage />} />}
      {!isDemo && <Route path="/attestations/:id" element={<AttestationPage />} />}
      {isManager && <Route path="/soignants" element={<StaffPage />} />}
      {isManager && <Route path="/planning"  element={<PlanningPage />} />}
      {isAdmin && !isDemo && <Route path="/comptes" element={<AccountsPage />} />}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  const Router = isDemo ? HashRouter : BrowserRouter;
  return (
    <Router>
      <AuthProvider>
        <Layout><AppRoutes /></Layout>
      </AuthProvider>
    </Router>
  );
}
