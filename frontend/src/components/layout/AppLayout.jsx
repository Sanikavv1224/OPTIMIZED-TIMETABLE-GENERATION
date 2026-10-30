import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BarChart3,
  CalendarDays,
  CalendarPlus,
  Database,
  GitCompare,
  GraduationCap,
  LayoutDashboard,
  Menu,
} from 'lucide-react';
import { checkHealth } from '../../api/index.js';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/generate', label: 'Generate Timetable', icon: CalendarPlus },
  { to: '/timetable', label: 'View Timetable', icon: CalendarDays },
  { to: '/utilization', label: 'Classroom Utilization', icon: BarChart3 },
  { to: '/compare', label: 'Algorithm Comparison', icon: GitCompare },
  { to: '/manage', label: 'Manage Data', icon: Database },
];

// Asks the backend /api/health every 20 seconds so you can see if it is running.
function useBackendStatus() {
  const [status, setStatus] = useState('checking'); // checking | online | offline
  useEffect(() => {
    let active = true;
    const check = () =>
      checkHealth()
        .then(() => active && setStatus('online'))
        .catch(() => active && setStatus('offline'));
    check();
    const timer = setInterval(check, 20000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  return status;
}

export default function AppLayout() {
  const [open, setOpen] = useState(false);
  const status = useBackendStatus();
  const location = useLocation();

  // Close the mobile menu after navigating.
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-icon">
            <GraduationCap size={21} color="#fff" />
          </div>
          <div>
            <div className="brand-title">Timetable Manager</div>
            <div className="brand-sub">Classroom utilization</div>
          </div>
        </div>
        <nav className="nav" aria-label="Main">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon size={19} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div>
            <span className={`status-dot ${status === 'online' ? 'online' : status === 'offline' ? 'offline' : ''}`} />
            Backend {status === 'checking' ? 'checking...' : status}
          </div>
          {status === 'offline' && (
            <div style={{ color: '#8fa3cc', marginTop: 6 }}>Start it with npm start in the backend folder.</div>
          )}
        </div>
      </aside>
      <div className={`backdrop ${open ? 'show' : ''}`} onClick={() => setOpen(false)} />

      <div className="main">
        <div className="topbar">
          <button className="menu-btn" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu size={20} />
          </button>
          <strong style={{ color: 'var(--navy-900)' }}>Timetable Manager</strong>
        </div>
        <main className="page">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
