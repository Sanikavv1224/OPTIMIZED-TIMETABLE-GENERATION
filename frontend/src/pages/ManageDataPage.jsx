import { useState } from 'react';
import { Alert, PageHeader } from '../components/ui/index.js';
import ResourceManager from '../components/data/ResourceManager.jsx';
import FacultyAvailabilityManager from '../components/data/FacultyAvailabilityManager.jsx';
import { RESOURCE_TABS } from '../config/resources.jsx';

export default function ManageDataPage() {
  const [active, setActive] = useState(RESOURCE_TABS[0].key);
  const config = RESOURCE_TABS.find((t) => t.key === active);

  return (
    <>
      <PageHeader
        title="Manage Data"
        subtitle="Create, edit and delete the records the timetable is built from."
      />
      <div className="stack">
        <Alert type="info" title="All tabs use real backend endpoints">
          Every tab reads and writes your MongoDB data through the existing API, so no demo mode is needed. Suggested order:
          faculty, then subjects, sections, classrooms, time slots, and optionally availability.
          Records that are used by a timetable cannot be deleted until their timetable entries are removed.
        </Alert>

        <div className="tabs" role="tablist">
          {RESOURCE_TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={active === t.key} className={`tab ${active === t.key ? 'active' : ''}`} onClick={() => setActive(t.key)}>
              {t.title}
            </button>
          ))}
        </div>

        {/* Render specialized manager for faculty availability, and standard resource manager for other tabs */}
        {active === 'availability' ? (
          <FacultyAvailabilityManager key="availability" />
        ) : (
          <ResourceManager key={config.key} config={config} />
        )}
      </div>
    </>
  );
}
