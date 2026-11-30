import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, RefreshCw, Download, FileDown, FileSpreadsheet, FileText, CheckCircle2 } from 'lucide-react';
import { useAsync } from '../hooks/useAsync.js';
import { listResource, listTimetable, validateTimetable } from '../api/index.js';
import { Alert, Badge, Button, Card, EmptyState, ErrorAlert, Field, LoadingBlock, PageHeader, useToast } from '../components/ui/index.js';
import TimetableGrid from '../components/timetable/TimetableGrid.jsx';
import { exportTimetableToPdf, exportTimetableToExcel } from '../utils/timetableExport.js';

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
  const [selectedSemester, setSelectedSemester] = useState('5');
  const [selectedId, setSelectedId] = useState('');
  const [downloading, setDownloading] = useState(false);
  const toast = useToast();

  // Dynamic sections filtered by selected semester
  const semesterSections = useMemo(() => {
    const allSecs = lookups.data?.lists?.sections || [];
    if (!selectedSemester || selectedSemester === 'all') return allSecs;
    return allSecs.filter((s) => Number(s.semester) === Number(selectedSemester));
  }, [lookups.data?.lists?.sections, selectedSemester]);

  const options = lookups.data
    ? mode === 'section'
      ? semesterSections
      : lookups.data.lists[MODES[mode].resource]
    : EMPTY_LIST;

  // Pick the first item automatically when the list or the mode changes.
  useEffect(() => {
    if (!options.length) {
      setSelectedId('');
    } else if (selectedId === 'all' && mode === 'section') {
      // Keep 'all' if in section mode
    } else if (!options.some((o) => o._id === selectedId)) {
      setSelectedId(options[0]._id);
    }
  }, [options, selectedId, mode]);

  const entriesState = useAsync(
    () => {
      if (!selectedId) return Promise.resolve([]);
      if (mode === 'section' && selectedId === 'all') {
        return listTimetable({}); // Complete timetable across all sections
      }
      return listTimetable({ [MODES[mode].query]: selectedId });
    },
    [mode, selectedId]
  );

  const reloadAll = () => {
    lookups.reload();
    entriesState.reload();
  };

  const selected = options.find((o) => o._id === selectedId);

  const handleDownload = async (format, forceAll = false) => {
    try {
      setDownloading(true);
      const isAll = forceAll || selectedId === 'all';
      let exportEntries = entriesState.data || [];

      // If downloading all sections but current view only has one section loaded, fetch full timetable
      if (isAll && (selectedId !== 'all' || mode !== 'section')) {
        exportEntries = await listTimetable({});
      }

      const allSecs = lookups.data?.lists?.sections || [];
      const sectionsList = isAll
        ? (semesterSections.length > 0 ? semesterSections : allSecs)
        : (selected ? [selected] : allSecs);

      const targetSec = isAll ? null : (selected || sectionsList[0] || null);
      const sem = targetSec?.semester || (selectedSemester !== 'all' ? selectedSemester : '5');
      const year = targetSec?.academicYear || '2026-2027';

      if (format === 'pdf') {
        const fname = exportTimetableToPdf({
          sections: sectionsList,
          entries: exportEntries,
          timeSlots: lookups.data.timeSlots,
          targetSection: targetSec,
          semester: sem,
          academicYear: year,
        });
        toast.success(`Downloaded ${fname}`);
      } else {
        const fname = exportTimetableToExcel({
          sections: sectionsList,
          entries: exportEntries,
          timeSlots: lookups.data.timeSlots,
          targetSection: targetSec,
          semester: sem,
          academicYear: year,
        });
        toast.success(`Downloaded ${fname}`);
      }
    } catch (err) {
      toast.error(err?.message || 'Download failed');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      <PageHeader
        title="View Timetable"
        subtitle="Weekly grid of the saved timetable with break timings. Choose a section, teacher or classroom."
        actions={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button variant="secondary" icon={RefreshCw} onClick={reloadAll}>
              Refresh
            </Button>
            <Button
              variant="primary"
              icon={FileText}
              loading={downloading}
              onClick={() => handleDownload('pdf', false)}
              title="Download timetable as PDF"
            >
              Download PDF
            </Button>
            <Button
              variant="secondary"
              icon={FileSpreadsheet}
              loading={downloading}
              onClick={() => handleDownload('excel', false)}
              title="Download timetable as Excel (.xlsx)"
            >
              Download Excel
            </Button>
          </div>
        }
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

              {mode === 'section' && (
                <Field label="Semester" htmlFor="select-view-sem">
                  <select
                    id="select-view-sem"
                    className="select"
                    value={selectedSemester}
                    onChange={(e) => {
                      setSelectedSemester(e.target.value);
                      setSelectedId('');
                    }}
                    style={{ minWidth: 160, background: '#ffffff' }}
                  >
                    <option value="5">5th Semester (CSE)</option>
                    <option value="3">3rd Semester (CSE)</option>
                    <option value="7">7th Semester (CSE)</option>
                    <option value="all">All Semesters</option>
                  </select>
                </Field>
              )}

              <Field label={MODES[mode].label} htmlFor="who" className="grow">
                <select id="who" className="select" value={selectedId} onChange={(e) => setSelectedId(e.target.value)} disabled={!options.length} style={{ minWidth: 280 }}>
                  {!options.length && <option value="">No {MODES[mode].label.toLowerCase()} records</option>}
                  {mode === 'section' && options.length > 1 && (
                    <option value="all">
                      ★ All Sections ({selectedSemester === 'all' ? 'All Semesters' : `Sem ${selectedSemester}`} — {options.length} sections)
                    </option>
                  )}
                  {options.map((o) => <option key={o._id} value={o._id}>{MODES[mode].option(o)}</option>)}
                </select>
              </Field>
              <div style={{ paddingBottom: 6 }}>
                {lookups.data.validation.totalEntries === 0 ? (
                  <Badge tone="warning">0 periods saved in database</Badge>
                ) : lookups.data.validation.isValid ? (
                  <Badge tone="success">{lookups.data.validation.totalEntries} periods saved (0 violations)</Badge>
                ) : (
                  <Badge tone="danger">{lookups.data.validation.violationCount} rule violation(s) in the saved timetable</Badge>
                )}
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
              title={
                selectedId === 'all' && mode === 'section'
                  ? `All Sections Timetable (${selectedSemester === 'all' ? 'All Semesters' : `Semester ${selectedSemester}`})`
                  : selected
                  ? MODES[mode].option(selected)
                  : 'Timetable'
              }
              subtitle={
                entriesState.data
                  ? `${entriesState.data.length} scheduled period${entriesState.data.length === 1 ? '' : 's'} (${lookups.data?.validation?.totalEntries ?? 0} total saved in database)`
                  : undefined
              }
            >
              {/* Prominent Download Bar */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                  padding: '12px 16px',
                  background: 'var(--accent-soft, #e8f0fe)',
                  borderRadius: 'var(--radius-sm, 8px)',
                  border: '1px solid rgba(59, 130, 246, 0.25)',
                  marginBottom: 16,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Download size={18} style={{ color: 'var(--accent, #3b82f6)' }} />
                  <div>
                    <strong style={{ fontSize: '0.92rem', color: 'var(--text)' }}>Download Timetable</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                      Malnad College of Engineering, Hassan · Department of CSE · Includes breaks, rooms & faculty details
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Button
                    variant="primary"
                    size="sm"
                    icon={FileText}
                    loading={downloading}
                    onClick={() => handleDownload('pdf', false)}
                  >
                    {mode === 'section' && selectedId !== 'all' && selected
                      ? `PDF (${selected.sectionId})`
                      : selectedSemester === 'all'
                      ? 'PDF (All Semesters)'
                      : `PDF (All Sem ${selectedSemester})`}
                  </Button>
                  {mode === 'section' && selectedId !== 'all' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={FileDown}
                      loading={downloading}
                      onClick={() => handleDownload('pdf', true)}
                      title="Download PDF containing all sections of this semester"
                    >
                      {selectedSemester === 'all' ? 'PDF (All Sections)' : `PDF (All Sem ${selectedSemester})`}
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={FileSpreadsheet}
                    loading={downloading}
                    onClick={() => handleDownload('excel', false)}
                  >
                    {mode === 'section' && selectedId !== 'all' && selected
                      ? `Excel (${selected.sectionId})`
                      : selectedSemester === 'all'
                      ? 'Excel (All Semesters)'
                      : `Excel (All Sem ${selectedSemester})`}
                  </Button>
                  {mode === 'section' && selectedId !== 'all' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={FileSpreadsheet}
                      loading={downloading}
                      onClick={() => handleDownload('excel', true)}
                      title="Download Excel containing all sections as separate sheets"
                    >
                      {selectedSemester === 'all' ? 'Excel (All Sections)' : `Excel (All Sem ${selectedSemester})`}
                    </Button>
                  )}
                </div>
              </div>

              {entriesState.loading && <LoadingBlock label="Loading timetable..." />}
              {entriesState.error && <ErrorAlert error={entriesState.error} onRetry={entriesState.reload} />}
              {entriesState.data && !entriesState.loading && (
                <TimetableView
                  mode={mode}
                  selected={selected}
                  selectedId={selectedId}
                  entries={entriesState.data}
                  timeSlots={lookups.data.timeSlots}
                  subjects={lookups.data.subjects}
                  sections={mode === 'section' ? semesterSections : lookups.data.lists.sections}
                  validation={lookups.data.validation}
                  onSelectSection={setSelectedId}
                />
              )}
            </Card>
          )}
        </div>
      )}
    </>
  );
}

function TimetableView({ mode, selected, selectedId, entries, timeSlots, subjects, sections, validation, onSelectSection }) {
  const isAllSections = mode === 'section' && selectedId === 'all';

  // Compute entry counts per section to show badges and guide users
  const sectionEntryCounts = useMemo(() => {
    const counts = {};
    (sections || []).forEach((s) => (counts[String(s._id)] = 0));
    (entries || []).forEach((e) => {
      const sId = typeof e.section === 'object' && e.section !== null ? String(e.section._id) : String(e.section);
      if (counts[sId] !== undefined) counts[sId] += 1;
    });
    return counts;
  }, [sections, entries]);

  // Identify sections that currently have saved periods
  const sectionsWithEntries = useMemo(() => {
    return (sections || []).filter((s) => (sectionEntryCounts[String(s._id)] || 0) > 0);
  }, [sections, sectionEntryCounts]);

  const [activeTabSectionId, setActiveTabSectionId] = useState(() => {
    if (!sections || sections.length === 0) return '';
    const firstWithPeriods = sections.find((s) => (sectionEntryCounts[String(s._id)] || 0) > 0);
    return firstWithPeriods ? firstWithPeriods._id : sections[0]._id;
  });

  // Sync activeTabSectionId when sections list changes, preferring sections with saved periods
  useEffect(() => {
    if (sections.length > 0) {
      const hasCurrent = sections.some((s) => s._id === activeTabSectionId);
      const currentHasPeriods = (sectionEntryCounts[String(activeTabSectionId)] || 0) > 0;
      if (!hasCurrent || !currentHasPeriods) {
        const firstWithPeriods = sections.find((s) => (sectionEntryCounts[String(s._id)] || 0) > 0);
        if (firstWithPeriods) {
          setActiveTabSectionId(firstWithPeriods._id);
        } else if (!hasCurrent) {
          setActiveTabSectionId(sections[0]._id);
        }
      }
    }
  }, [sections, activeTabSectionId, sectionEntryCounts]);

  const currentSection = isAllSections
    ? sections.find((s) => s._id === activeTabSectionId) || sections[0] || null
    : selected;

  // Filter entries to display in grid for the currently active section
  const displayEntries = useMemo(() => {
    if (!isAllSections) return entries;
    if (!currentSection) return entries;
    const targetId = String(currentSection._id);
    const targetCode = currentSection.sectionId;
    return entries.filter((e) => {
      const secId = typeof e.section === 'object' && e.section !== null ? String(e.section._id) : String(e.section);
      const secCode = typeof e.section === 'object' && e.section !== null ? e.section.sectionId : '';
      return secId === targetId || secCode === targetCode;
    });
  }, [entries, isAllSections, currentSection]);

  const otherSectionsWithEntries = useMemo(() => {
    if (!currentSection) return [];
    return sectionsWithEntries.filter((s) => s._id !== currentSection._id);
  }, [sectionsWithEntries, currentSection]);

  const ids = useMemo(() => new Set(displayEntries.map((e) => String(e._id))), [displayEntries]);
  const myViolations = validation.violations.filter((v) => ids.has(String(v.entryId)));
  const conflictIds = useMemo(() => new Set(myViolations.map((v) => String(v.entryId))), [myViolations]);

  // Missing periods (required vs scheduled) only make sense for one section.
  const shortfalls =
    mode === 'section' && currentSection
      ? validation.shortfalls.filter((s) => s.sectionId === currentSection.sectionId)
      : [];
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
      {/* Section Switcher when in 'All Sections' view */}
      {isAllSections && sections.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            padding: '10px 14px',
            background: 'var(--card)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-sm, 6px)',
          }}
        >
          <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--muted)' }}>
            Viewing Section:
          </span>
          {sections.map((s) => {
            const count = sectionEntryCounts[String(s._id)] || 0;
            return (
              <Button
                key={s._id}
                type="button"
                variant={activeTabSectionId === s._id ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setActiveTabSectionId(s._id)}
              >
                {s.sectionId} ({count > 0 ? `${count} periods` : '0 periods'} · {s.studentCount} students)
              </Button>
            );
          })}
        </div>
      )}

      {displayEntries.length === 0 && (
        <Alert
          type="info"
          title={`No periods currently saved for ${currentSection ? currentSection.sectionId : 'this section'}`}
        >
          {mode === 'section' ? (
            <div>
              <p>
                No timetable periods are currently saved in MongoDB for <strong>{currentSection?.sectionId}</strong>.
              </p>
              {otherSectionsWithEntries.length > 0 && (
                <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.88rem', fontWeight: 500 }}>
                    Sections with saved schedules available to view:
                  </span>
                  {otherSectionsWithEntries.map((sec) => (
                    <Button
                      key={sec._id}
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        if (isAllSections) {
                          setActiveTabSectionId(sec._id);
                        } else if (onSelectSection) {
                          onSelectSection(sec._id);
                        }
                      }}
                    >
                      View {sec.sectionId} ({sectionEntryCounts[String(sec._id)]} periods)
                    </Button>
                  ))}
                </div>
              )}
              <div style={{ marginTop: 12 }}>
                <Link to="/generate" className="btn btn-primary btn-sm">
                  Generate Timetable for {currentSection?.sectionId || 'this section'}
                </Link>
              </div>
            </div>
          ) : (
            'No periods are assigned for this resource.'
          )}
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

      {mode === 'section' && displayEntries.length > 0 && myViolations.length === 0 && shortfalls.length === 0 && (
        <Alert type="success" title="Complete and conflict-free">All required periods are scheduled and no rule is broken.</Alert>
      )}

      <TimetableGrid timeSlots={timeSlots} entries={displayEntries} mode={mode} conflictIds={conflictIds} />
    </div>
  );
}
