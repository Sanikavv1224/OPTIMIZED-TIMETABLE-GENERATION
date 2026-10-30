import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, RefreshCw } from 'lucide-react';
import { useAsync } from '../hooks/useAsync.js';
import { listResource, listTimetable, validateTimetable } from '../api/index.js';
import { Alert, Badge, Button, Card, EmptyState, ErrorAlert, Field, LoadingBlock, PageHeader } from '../components/ui/index.js';
import TimetableGrid from '../components/timetable/TimetableGrid.jsx';

const MODES = {
  section: { label: 'Section', resource: 'sections', query: 'section', option: (s) => `${s.sectionId} - Sem ${s.semester} (${s.studentCount} students)` },
  faculty: { label: 'Faculty', resource: 'faculty', query: 'faculty', option: (f) => `${f.name} (${f.facultyId})` },
  classroom: { label: 'Classroom', resource: 'classrooms', query: 'classroom', option: (c) => `${c.roomId} - ${c.roomName}` },
};

const EMPTY_LIST = []; // a stable empty array, so effects do not re-run on every render

// Everything that does not depend on the selected section/faculty/room.
const loadLookups = () =>
  Promise.all([
    listResource('sections'),
    listResource('faculty'),
    listResource('classrooms'),
    listResource('subjects'),
    listResource('timeslots'),
    validateTimetable(),
  ]).then(([sections, faculty, classrooms, subjects, timeSlots, validation]) => ({
    lists: { sections, faculty, classrooms },
    subjects,
    timeSlots,
    validation,
  }));

export default function ViewTimetablePage() {
  const lookups = useAsync(loadLookups, []);
  const [mode, setMode] = useState('section');
  const [selectedId, setSelectedId] = useState('');

  const options = lookups.data ? lookups.data.lists[MODES[mode].resource] : EMPTY_LIST;

  // Pick the first item automatically when the list or the mode changes.
  useEffect(() => {
    if (!options.length) setSelectedId('');
    else if (!options.some((o) => o._id === selectedId)) setSelectedId(options[0]._id);
  }, [options, selectedId]);

  const entriesState = useAsync(
    () => (selectedId ? listTimetable({ [MODES[mode].query]: selectedId }) : Promise.resolve([])),
    [mode, selectedId]
  );

  const reloadAll = () => {
    lookups.reload();
    entriesState.reload();
  };

  const selected = options.find((o) => o._id === selectedId);

  return (
    <>
      <PageHeader
        title="View Timetable"
        subtitle="Weekly grid of the saved timetable. Choose a section, a teacher or a room."
        actions={<Button variant="secondary" icon={RefreshCw} onClick={reloadAll}>Refresh</Button>}
      />

      {lookups.loading && <LoadingBlock label="Loading..." />}
      {lookups.error && <ErrorAlert error={lookups.error} title="Could not load timetable data" onRetry={lookups.reload} />}

      {lookups.data && (
        <div className="stack">
          <Card>
            <div className="toolbar">
              <Field label="View by" htmlFor="mode">
                <select id="mode" className="select" value={mode} onChange={(e) => { setMode(e.target.value); setSelectedId(''); }}>
                  {Object.entries(MODES).map(([key, m]) => <option key={key} value={key}>{m.label}</option>)}
                </select>
              </Field>
              <Field label={MODES[mode].label} htmlFor="who" className="grow">
                <select id="who" className="select" value={selectedId} onChange={(e) => setSelectedId(e.target.value)} disabled={!options.length} style={{ minWidth: 280 }}>
                  {!options.length && <option value="">No {MODES[mode].label.toLowerCase()} records</option>}
                  {options.map((o) => <option key={o._id} value={o._id}>{MODES[mode].option(o)}</option>)}
                </select>
              </Field>
              <div style={{ paddingBottom: 6 }}>
                {lookups.data.validation.isValid
                  ? <Badge tone="success">No rule violations in the saved timetable</Badge>
                  : <Badge tone="danger">{lookups.data.validation.violationCount} rule violation(s) in the saved timetable</Badge>}
              </div>
            </div>
          </Card>

          {options.length === 0 ? (
            <Card>
              <EmptyState icon={CalendarDays} title={`No ${MODES[mode].label.toLowerCase()} records yet`}>
                Create them under <Link to="/manage">Manage Data</Link> first.
              </EmptyState>
            </Card>
          ) : (
            <Card
              title={selected ? MODES[mode].option(selected) : 'Timetable'}
              subtitle={entriesState.data ? `${entriesState.data.length} scheduled period${entriesState.data.length === 1 ? '' : 's'}` : undefined}
            >
              {entriesState.loading && <LoadingBlock label="Loading timetable..." />}
              {entriesState.error && <ErrorAlert error={entriesState.error} onRetry={entriesState.reload} />}
              {entriesState.data && !entriesState.loading && (
                <TimetableView
                  mode={mode}
                  selected={selected}
                  entries={entriesState.data}
                  timeSlots={lookups.data.timeSlots}
                  subjects={lookups.data.subjects}
                  validation={lookups.data.validation}
                />
              )}
            </Card>
          )}
        </div>
      )}
    </>
  );
}

function TimetableView({ mode, selected, entries, timeSlots, subjects, validation }) {
  const ids = useMemo(() => new Set(entries.map((e) => String(e._id))), [entries]);
  const myViolations = validation.violations.filter((v) => ids.has(String(v.entryId)));
  const conflictIds = useMemo(() => new Set(myViolations.map((v) => String(v.entryId))), [myViolations]);

  // Missing periods (required vs scheduled) only make sense for one section.
  const shortfalls = mode === 'section' && selected ? validation.shortfalls.filter((s) => s.sectionId === selected.sectionId) : [];
  const subjectName = (code) => (subjects.find((s) => s.subjectCode === code) || {}).subjectName || '';

  if (timeSlots.length === 0) {
    return (
      <Alert type="warning" title="No time slots defined">
        The grid is built from your time slots. Add them under <Link to="/manage">Manage Data</Link>.
      </Alert>
    );
  }

  return (
    <div className="stack">
      {entries.length === 0 && (
        <Alert type="info" title="Nothing scheduled here yet">
          {mode === 'section' ? <>Use <Link to="/generate">Generate Timetable</Link> to create a timetable for this section.</> : 'No periods are assigned.'}
        </Alert>
      )}

      {myViolations.length > 0 && (
        <Alert type="danger" title={`${myViolations.length} rule violation${myViolations.length === 1 ? '' : 's'} in this timetable`}>
          Entries with a violation are outlined in red in the grid.
          <ul>
            {myViolations.slice(0, 6).map((v, i) => <li key={i}><strong>{v.type}:</strong> {v.message}</li>)}
            {myViolations.length > 6 && <li>...and {myViolations.length - 6} more</li>}
          </ul>
        </Alert>
      )}

      {shortfalls.length > 0 && (
        <Alert type="warning" title="Missing periods (unscheduled)">
          These subjects have fewer periods than required per week:
          <ul>
            {shortfalls.map((s) => (
              <li key={s.subjectCode}>
                <strong>{s.subjectCode}</strong> {subjectName(s.subjectCode)}: {s.scheduled} of {s.required} periods scheduled
              </li>
            ))}
          </ul>
          Reasons are only reported when you run a generation (see Generate Timetable).
        </Alert>
      )}

      {mode === 'section' && entries.length > 0 && myViolations.length === 0 && shortfalls.length === 0 && (
        <Alert type="success" title="Complete and conflict-free">All required periods are scheduled and no rule is broken.</Alert>
      )}

      <TimetableGrid timeSlots={timeSlots} entries={entries} mode={mode} conflictIds={conflictIds} />
    </div>
  );
}
