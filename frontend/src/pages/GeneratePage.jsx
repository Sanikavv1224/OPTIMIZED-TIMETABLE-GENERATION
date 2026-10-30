import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Clock, Play, Sparkles, Zap } from 'lucide-react';
import { useAsync } from '../hooks/useAsync.js';
import { generateTimetable, listResource, listTimetable } from '../api/index.js';
import { Alert, Badge, Button, Card, EmptyState, ErrorAlert, LoadingBlock, PageHeader, SectionPicker, StatCard, useToast } from '../components/ui/index.js';
import { DAY_ORDER, formatNumber, formatMs, shortDay } from '../utils/format.js';

const STRATEGIES = [
  { value: 'greedy', title: 'Greedy', icon: Zap, desc: 'Fast. Builds a valid timetable by taking the first conflict-free option for each session.' },
  { value: 'genetic', title: 'Genetic Algorithm', icon: Sparkles, desc: 'Slower (can take up to about 10 s). Searches many timetables to use fewer rooms and reduce gaps.' },
];

const load = () =>
  Promise.all([listResource('sections'), listResource('timeslots'), listTimetable()]).then(([sections, timeSlots, entries]) => ({ sections, timeSlots, entries }));

export default function GeneratePage() {
  const { data, loading, error, reload } = useAsync(load, []);
  const toast = useToast();

  const [selected, setSelected] = useState([]);
  const [strategy, setStrategy] = useState('greedy');
  const [previewOnly, setPreviewOnly] = useState(true);
  const [replace, setReplace] = useState(false);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState(null);
  const [result, setResult] = useState(null); // { data, ms, saved }

  // Select every section when the list first arrives.
  useEffect(() => {
    if (!data) return;
    const all = data.sections.map((s) => s._id);
    // Keep the user's choice after a reload; only fall back to "all" when nothing valid is selected.
    setSelected((prev) => {
      const stillValid = prev.filter((id) => all.includes(id));
      return stillValid.length ? stillValid : all;
    });
  }, [data]);

  const existingCount = useMemo(() => {
    if (!data) return 0;
    const chosen = new Set(selected);
    return data.entries.filter((e) => e.section && chosen.has(e.section._id)).length;
  }, [data, selected]);

  const run = async () => {
    setRunning(true);
    setRunError(null);
    setResult(null);
    const started = performance.now();
    try {
      const body = { strategy, dryRun: previewOnly, replaceExisting: replace };
      // Leave sectionIds out when ALL sections are selected (the backend then uses all of them).
      if (selected.length !== data.sections.length) body.sectionIds = selected;
      const response = await generateTimetable(body);
      setResult({ data: response, ms: performance.now() - started, saved: !previewOnly });
      if (previewOnly) toast.info('Preview ready - nothing was saved');
      else if (response.stats.periodsCreated > 0) toast.success(`Timetable saved: ${response.stats.periodsCreated} periods`);
      else toast.error('No periods could be scheduled');
      if (!previewOnly) reload();
    } catch (err) {
      setRunError(err);
    } finally {
      setRunning(false);
    }
  };

  const noSections = data && data.sections.length === 0;
  const noSlots = data && data.timeSlots.filter((s) => (s.slotType || 'teaching') === 'teaching').length === 0;
  const canRun = data && !noSections && !noSlots && selected.length > 0 && !running;

  return (
    <>
      <PageHeader
        title="Generate Timetable"
        subtitle="Choose sections and an algorithm. Use Preview first: it shows the result without saving anything."
      />
      {loading && <LoadingBlock label="Loading sections..." />}
      {error && <ErrorAlert error={error} title="Could not load data" onRetry={reload} />}

      {data && (
        <div className="stack">
          <div className="grid cols-2">
            <Card title="1. Sections" subtitle="Which sections should be scheduled?">
              {noSections ? (
                <EmptyState icon={CalendarPlus} title="No sections yet">Create sections under <Link to="/manage">Manage Data</Link>.</EmptyState>
              ) : (
                <SectionPicker sections={data.sections} value={selected} onChange={setSelected} disabled={running} />
              )}
              {existingCount > 0 && (
                <div style={{ marginTop: 12 }}>
                  <Alert type="warning">
                    {existingCount} period{existingCount === 1 ? '' : 's'} already exist for the selected sections. To save a new timetable you must tick
                    "Replace existing timetable" below.
                  </Alert>
                </div>
              )}
            </Card>

            <Card title="2. Algorithm">
              <div className="choice-grid">
                {STRATEGIES.map(({ value, title, icon: Icon, desc }) => (
                  <button key={value} type="button" className={`choice ${strategy === value ? 'selected' : ''}`} onClick={() => setStrategy(value)} disabled={running}>
                    <div className="choice-title"><Icon size={17} />{title}</div>
                    <div className="choice-desc">{desc}</div>
                  </button>
                ))}
              </div>

              <h4 className="card-title" style={{ margin: '20px 0 10px' }}>3. Options</h4>
              <div className="stack" style={{ gap: 12 }}>
                <label className="toggle">
                  <input type="checkbox" checked={previewOnly} onChange={(e) => setPreviewOnly(e.target.checked)} disabled={running} />
                  <span><strong>Preview only</strong><div className="field-hint">Run the algorithm but do not save. Recommended before saving.</div></span>
                </label>
                <label className="toggle">
                  <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} disabled={running} />
                  <span><strong>Replace existing timetable</strong><div className="field-hint">Deletes the existing periods of the selected sections when saving.</div></span>
                </label>
              </div>
            </Card>
          </div>

          <Card title="Days and time slots" subtitle="Read-only: the backend always uses every teaching slot you have defined.">
            <TimeSlotSummary timeSlots={data.timeSlots} />
          </Card>

          {noSlots && (
            <Alert type="warning" title="No teaching time slots">
              Generation needs time slots. Add them under <Link to="/manage">Manage Data - Time slots</Link>.
            </Alert>
          )}

          <div className="btn-row">
            <Button icon={Play} loading={running} disabled={!canRun} onClick={run}>
              {previewOnly ? 'Preview timetable' : 'Generate and save'}
            </Button>
            {running && (
              <span className="muted">
                {strategy === 'genetic' ? 'Running the genetic algorithm - this can take up to about 10 seconds...' : 'Generating...'}
              </span>
            )}
          </div>

          {runError && (
            <ErrorAlert error={runError} title="Generation failed" />
          )}
          {runError && runError.status === 409 && (
            <Alert type="info">Tick "Replace existing timetable" to overwrite the existing periods, or use Preview only.</Alert>
          )}

          {result && <ResultPanel result={result} />}
        </div>
      )}
    </>
  );
}

function TimeSlotSummary({ timeSlots }) {
  const teaching = timeSlots.filter((s) => (s.slotType || 'teaching') === 'teaching');
  if (teaching.length === 0) return <p className="muted">No teaching slots defined.</p>;
  const days = DAY_ORDER.filter((d) => teaching.some((s) => s.dayOfWeek === d));
  return (
    <div className="btn-row" style={{ gap: 8 }}>
      {days.map((day) => {
        const list = teaching.filter((s) => s.dayOfWeek === day).sort((a, b) => a.startTime.localeCompare(b.startTime));
        return (
          <Badge key={day} tone="info">
            <Clock size={12} /> {shortDay(day)}: {list.length} periods ({list[0].startTime}-{list[list.length - 1].endTime})
          </Badge>
        );
      })}
      <Link to="/manage" className="muted">Edit time slots</Link>
    </div>
  );
}

function ResultPanel({ result }) {
  const { data, ms, saved } = result;
  const { stats } = data;
  const [sectionFilter, setSectionFilter] = useState('all');
  const preview = data.preview || [];
  const sectionIds = [...new Set(preview.map((p) => p.sectionId))].sort();
  const rows = preview
    .filter((p) => sectionFilter === 'all' || p.sectionId === sectionFilter)
    .sort((a, b) => DAY_ORDER.indexOf(a.dayOfWeek) - DAY_ORDER.indexOf(b.dayOfWeek) || a.startTime.localeCompare(b.startTime));

  return (
    <div className="stack">
      {saved ? (
        stats.periodsCreated > 0 ? (
          <Alert type="success" title="Timetable saved">
            {stats.periodsCreated} periods were written to the database. <Link to="/timetable">View the timetable</Link>
          </Alert>
        ) : (
          <Alert type="warning" title="Nothing was saved">No period could be scheduled - see the reasons below.</Alert>
        )
      ) : (
        <Alert type="info" title="Preview only - nothing was saved">Untick "Preview only" and run again to save this timetable.</Alert>
      )}

      <div className="grid cols-4">
        <StatCard tone="green" label="Sessions scheduled" value={`${stats.sessionsScheduled} / ${stats.sessionsRequested}`} hint={`${stats.periodsCreated} periods`} />
        <StatCard tone={stats.sessionsUnscheduled ? 'amber' : 'blue'} label="Unscheduled sessions" value={stats.sessionsUnscheduled} />
        <StatCard tone={data.validation.isValid ? 'blue' : 'amber'} label="Rule violations" value={data.validation.violations.length} hint={data.validation.isValid ? 'All hard constraints satisfied' : 'See below'} />
        <StatCard tone="purple" label="Time taken" value={formatMs(ms)} hint="Browser request time" />
      </div>

      <Alert type="info" title="Not claimed as optimized">
        {data.note} The numbers below measure this result only; use Algorithm Comparison to compare algorithms.
      </Alert>

      {!data.validation.isValid && (
        <ErrorAlert error={{ message: 'The generated timetable breaks hard constraints.', details: data.validation.violations }} title="Violations found" />
      )}

      {data.unscheduled.length > 0 && (
        <Card title="Unscheduled sessions" subtitle="These sessions could not be placed. Reasons come from the backend.">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Section</th><th>Subject</th><th className="num">Periods</th><th>Reason</th></tr></thead>
              <tbody>
                {data.unscheduled.map((u, i) => (
                  <tr key={i}>
                    <td><strong>{u.sectionId}</strong></td>
                    <td>{u.subjectCode}</td>
                    <td className="num">{u.periodsInSession}</td>
                    <td>{u.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card title="Quality measures of this result" subtitle="Lower is better for all except 'periods scheduled'">
        <dl className="kv">
          <dt>Idle periods between classes</dt><dd>{formatNumber(data.objectiveMetrics.idlePeriodsBetweenClasses)}</dd>
          <dt>Same 1-period subject twice on a day</dt><dd>{formatNumber(data.objectiveMetrics.sameSubjectRepeatedOnDay)}</dd>
          <dt>Average unused seats</dt><dd>{formatNumber(data.objectiveMetrics.averageUnusedSeatPercent)}%</dd>
          <dt>Strategy used</dt><dd>{data.strategy}</dd>
        </dl>
      </Card>

      {preview.length > 0 && (
        <Card
          title="Preview of generated periods"
          subtitle={`${rows.length} period${rows.length === 1 ? '' : 's'} shown`}
          actions={
            <select className="select" style={{ width: 'auto' }} value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} aria-label="Filter by section">
              <option value="all">All sections</option>
              {sectionIds.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          }
        >
          <div className="table-wrap" style={{ maxHeight: 420, overflow: 'auto' }}>
            <table className="table">
              <thead><tr><th>Section</th><th>Subject</th><th>Faculty</th><th>Room</th><th>Day</th><th>Time</th></tr></thead>
              <tbody>
                {rows.map((p, i) => (
                  <tr key={i}>
                    <td><strong>{p.sectionId}</strong></td>
                    <td>{p.subjectCode}</td>
                    <td>{p.facultyId}</td>
                    <td>{p.roomId}</td>
                    <td>{p.dayOfWeek}</td>
                    <td className="nowrap mono">{p.startTime} - {p.endTime}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
