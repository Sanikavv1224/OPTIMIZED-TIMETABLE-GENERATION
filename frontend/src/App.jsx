import { Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import GeneratePage from './pages/GeneratePage.jsx';
import ViewTimetablePage from './pages/ViewTimetablePage.jsx';
import UtilizationPage from './pages/UtilizationPage.jsx';
import ComparisonPage from './pages/ComparisonPage.jsx';
import ManageDataPage from './pages/ManageDataPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<DashboardPage />} />
        <Route path="generate" element={<GeneratePage />} />
        <Route path="timetable" element={<ViewTimetablePage />} />
        <Route path="utilization" element={<UtilizationPage />} />
        <Route path="compare" element={<ComparisonPage />} />
        <Route path="manage" element={<ManageDataPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
