import { Link } from 'react-router-dom';
import { Activity, Building2, CalendarCheck, CalendarPlus, Gauge, Users, BarChart3 } from 'lucide-react';
import { useAsync } from '../hooks/useAsync.js';
import { getUtilization, getUtilizationHistory, listResource, listTimetable } from '../api/index.js';
import { Alert, Badge, Button, Card, EmptyState, ErrorAlert, LoadingBlock, PageHeader, StatCard } from '../components/ui/index.js';
import UtilizationBarChart from '../components/charts/UtilizationBarChart.jsx';
import { buildActivity } from '../utils/activity.js';
import { formatDateTime, formatPercent } from '../utils/format.js';

// Loads everything the dashboard needs in parallel. If one call fails the whole page shows
// the error (with a retry button), instead of showing misleading partial numbers.
function loadDashboard() {
  return Promise.all([
    listResource('classrooms'),
    listResource('sections'),
    listTimetable(),
    getUtilization(),
    getUtilizationHistory(200),
  ]).then(([classrooms, sections, entries, utilization, history]) => ({
    classrooms,
    sections,
    entries,
    utilization,
    history,
  }));
}

export default function DashboardPage() {
  const { data, loading, error, reload } = useAsync(loadDashboard, []);

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Live overview of your timetable data, read from the backend."
        actions={
          <Link to="/generate">
            <Button icon={CalendarPlus}>Generate timetable</Button>
          </Link>
        }
      />

      {loading && <LoadingBlock label="Loading dashboard..." />}
      {error && <ErrorAlert error={error} title="Could not load the dashboard" onRetry={reload} />}

      {data && <DashboardContent data={data} />}
    </>
  );
}

function DashboardContent({ data }) {
  const { classrooms, sections, entries, utilization, history } = data;
  const overall = utilization.overall;
  const activity = buildActivity(entries, history).slice(0, 7);
  const hasEntries = entries.length > 0;

  return (
    <div className="stack">
      <div className="grid cols-4">
        <StatCard icon={Building2} tone="blue" label="Total classrooms" value={classrooms.length} hint="Classrooms, labs and lecture halls" />
        <StatCard icon={Users} tone="purple" label="Total sections" value={sections.length} />
        <StatCard
          icon={CalendarCheck}
          tone="green"
          label="Scheduled periods"
          value={entries.length}
          hint="A 2-period lab counts as 2 periods"
        />
        <StatCard
          icon={Gauge}
          tone="amber"
          label="Classroom utilization"
          value={formatPercent(overall.utilizationPercentage)}
          hint={`${overall.occupiedPeriods} of ${overall.totalAvailablePeriods} room-periods per week`}
        />
      </div>

      {!hasEntries && (
        <Alert type="info" title="No timetable has been generated yet">
          Utilization shows 0% until periods are scheduled. Go to <Link to="/generate">Generate Timetable</Link> to create one
          (make sure sections, subjects, faculty, classrooms and time slots exist first).
        </Alert>
      )}

      <div className="grid cols-3-2">
        <Card
          title="Classroom utilization"
          subtitle="Share of weekly teaching periods in which each room is occupied"
          actions={<Link to="/utilization"><Button variant="secondary" size="sm" icon={BarChart3}>Details</Button></Link>}
        >
          {utilization.results.length === 0 ? (
            <EmptyState title="No classrooms yet">Add classrooms under Manage Data.</EmptyState>
          ) : (
            <UtilizationBarChart rows={utilization.results} />
          )}
        </Card>

        <Card title="Recent timetable activity" subtitle="Built from record timestamps (the backend keeps no activity log)">
          {activity.length === 0 ? (
            <EmptyState icon={Activity} title="Nothing yet">Generated timetables and saved utilization snapshots appear here.</EmptyState>
          ) : (
            <ul className="activity">
              {activity.map((item, i) => (
                <li key={i}>
                  <div className="activity-dot">{item.kind === 'timetable' ? <CalendarCheck size={17} /> : <Gauge size={17} />}</div>
                  <div className="activity-main">
                    {item.kind === 'timetable' ? (
                      <>
                        <strong>{item.data.count} period{item.data.count === 1 ? '' : 's'} scheduled</strong>
                        <div className="muted">Sections: {[...item.data.sections].sort().join(', ') || '-'}</div>
                      </>
                    ) : (
                      <>
                        <strong>Utilization snapshot saved</strong>
                        <div className="muted">{item.data.rooms} room{item.data.rooms === 1 ? '' : 's'} recorded</div>
                      </>
                    )}
                    <div className="activity-time">{formatDateTime(new Date(item.time).toISOString())}</div>
                  </div>
                  <Badge tone={item.kind === 'timetable' ? 'info' : 'default'}>{item.kind === 'timetable' ? 'Timetable' : 'Snapshot'}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
