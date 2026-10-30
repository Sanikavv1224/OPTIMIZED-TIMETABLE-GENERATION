import { useEffect, useState } from 'react';
import { GitCompare, Play } from 'lucide-react';
import { useAsync } from '../hooks/useAsync.js';
import { generateTimetable, listResource } from '../api/index.js';
import { Alert, Button, Card, EmptyState, ErrorAlert, LoadingBlock, PageHeader, SectionPicker } from '../components/ui/index.js';
import ComparisonBarChart from '../components/charts/ComparisonBarChart.jsx';
import { countTeachingSlots, summarizeRun } from '../utils/timetable.js';
import { formatMs, formatNumber } from '../utils/format.js';

const load = () => Promise.all([listResource('sections'), listResource('timeslots')]).then(([sections, timeSlots]) => ({ sections, timeSlots }));

// One row of the table. `better` says which direction is better ('higher' | 'lower' | null = just information).
const ROWS = [
  { key: 'sessionsScheduled', label: 'Sessions scheduled', better: 'higher' },
  { key: 'periodsScheduled', label: 'Periods scheduled', better: 'higher' },
  { key: 'sessionsUnscheduled', label: 'Unscheduled sessions', better: 'lower' },
  { key: 'hardViolations', label: 'Hard-constraint violations', better: 'lower', fmt: (v) => (v >= 20 ? '20+' : String(v)) },
  { key: 'roomsUsed', label: 'Rooms used', better: 'lower' },
  { key: 'meanUsedRoomUtil', label: 'Utilization of used rooms', better: 'higher', fmt: (v) => `${formatNumber(v)}%` },
  { key: 'unusedSeatPct', label: 'Unused seats', better: 'lower', fmt: (v) => `${formatNumber(v)}%` },
  { key: 'idlePeriods', label: 'Idle periods between classes', better: 'lower' },
  { key: 'repeatedSubjectDays', label: 'Same 1-period subject twice a day', better: 'lower' },
  { key: 'requestMs', label: 'Execution time (request round trip)', better: null, fmt: (v) => formatMs(v) },
];

export default function ComparisonPage() {
  const { data, loading, error, reload } = useAsync(load, []);
  const [selected, setSelected] = useState([]);
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState('');
  const [runError, setRunError] = useState(null);
  const [runs, setRuns] = useState(null); // { greedy, genetic, sectionCount, teachingSlots }

  useEffect(() => {
    if (data) setSelected(data.sections.map((s) => s._id));
  }, [data]);

  const run = async () => {
    setRunning(true);
    setRunError(null);
    setRuns(null);
    const teachingSlots = countTeachingSlots(data.timeSlots);
    // Same input for both: same sections, same database snapshot. dryRun = nothing is saved.
    // replaceExisting is needed only so the backend does not refuse because a timetable exists;
    // with dryRun it deletes nothing.
    const base = { dryRun: true, replaceExisting: true };
    if (selected.length !== data.sections.length) base.sectionIds = selected;
    try {
      const out = {};
      for (const strategy of ['greedy', 'genetic']) {
        setPhase(strategy === 'greedy' ? 'Running Greedy...' : 'Running Genetic Algorithm (up to ~10 s)...');
        const started = performance.now();
        const response = await generateTimetable({ ...base, strategy }); // one after the other, never in parallel
        out[strategy] = summarizeRun(response, teachingSlots, performance.now() - started);
      }
      setRuns({ ...out, sectionCount: selected.length, teachingSlots });
    } catch (err) {
      setRunError(err);
    } finally {
      setRunning(false);
      setPhase('');
    }
  };

  return (
    <>
      <PageHeader
        title="Algorithm Comparison"
        subtitle="Runs Greedy and the Genetic Algorithm on the same data (preview mode, nothing is saved) and shows the real results side by side."
      />
      {loading && <LoadingBlock />}
      {error && <ErrorAlert error={error} onRetry={reload} />}

      {data && (
        <div className="stack">
          <Alert type="info" title="Where these numbers come from">
            Every number is returned live by your backend for the data currently in your database (if you loaded it with <code>npm run seed</code>, that is
            the sample data). Nothing on this page is pre-filled. For a repeatable offline benchmark with several random seeds, run <code>npm run compare</code> in the
            backend folder.
          </Alert>

          <Card title="Sections to include" subtitle="Sections you do not select keep their saved timetable, and both algorithms must respect it.">
            {data.sections.length === 0 ? (
              <EmptyState icon={GitCompare} title="No sections yet">Add data under Manage Data first.</EmptyState>
            ) : (
              <SectionPicker sections={data.sections} value={selected} onChange={setSelected} disabled={running} />
            )}
          </Card>

          <div className="btn-row">
            <Button icon={Play} loading={running} disabled={running || selected.length === 0} onClick={run}>
              Run comparison
            </Button>
            {phase && <span className="muted">{phase}</span>}
          </div>

          {runError && <ErrorAlert error={runError} title="Comparison failed" />}
          {runs && <Results runs={runs} />}
        </div>
      )}
    </>
  );
}

// Which of two numbers is better for a row: 'a', 'b' or 'tie'.
function winner(row, a, b) {
  if (!row.better || a === b) return 'tie';
  const aBetter = row.better === 'higher' ? a > b : a < b;
  return aBetter ? 'a' : 'b';
}

function Results({ runs }) {
  const { greedy, genetic } = runs;
  const nothingScheduled = greedy.periodsScheduled === 0 && genetic.periodsScheduled === 0;

  // Plain-language facts from the real numbers (no claims beyond what the table shows).
  const facts = ROWS.filter((r) => r.better).map((row) => {
    const w = winner(row, genetic[row.key], greedy[row.key]);
    return { row, w };
  });
  const geneticBetter = facts.filter((f) => f.w === 'a').map((f) => f.row.label.toLowerCase());
  const greedyBetter = facts.filter((f) => f.w === 'b').map((f) => f.row.label.toLowerCase());

  const percentData = [
    { metric: 'Utilization of used rooms', Greedy: round(greedy.meanUsedRoomUtil), Genetic: round(genetic.meanUsedRoomUtil) },
    { metric: 'Unused seats', Greedy: round(greedy.unusedSeatPct), Genetic: round(genetic.unusedSeatPct) },
  ];
  const countData = [
    { metric: 'Rooms used', Greedy: greedy.roomsUsed, Genetic: genetic.roomsUsed },
    { metric: 'Idle periods', Greedy: greedy.idlePeriods, Genetic: genetic.idlePeriods },
    { metric: 'Repeated subjects', Greedy: greedy.repeatedSubjectDays, Genetic: genetic.repeatedSubjectDays },
    { metric: 'Unscheduled', Greedy: greedy.sessionsUnscheduled, Genetic: genetic.sessionsUnscheduled },
  ];

  return (
    <div className="stack">
      {nothingScheduled && (
        <Alert type="warning" title="Neither algorithm scheduled anything">
          Check that sections, subjects with faculty, suitable classrooms and teaching time slots exist.
        </Alert>
      )}

      <Card title="Results" subtitle={`${runs.sectionCount} section(s), ${runs.teachingSlots} teaching periods per week. Green = the better value in that row.`}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Metric</th><th className="num">Greedy</th><th className="num">Genetic Algorithm</th></tr>
            </thead>
            <tbody>
              {ROWS.map((row) => {
                const g = greedy[row.key];
                const ga = genetic[row.key];
                const fmt = row.fmt || ((v) => formatNumber(v));
                const w = winner(row, g, ga);
                return (
                  <tr key={row.key}>
                    <td>{row.label}</td>
                    <td className={`num ${w === 'a' ? 'better' : ''}`}>{fmt(g)}</td>
                    <td className={`num ${w === 'b' ? 'better' : ''}`}>{fmt(ga)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="field-hint" style={{ marginTop: 10 }}>
          "Rooms used" and "utilization of used rooms" are computed in your browser from the generated periods of this run
          (periods / (rooms used x teaching periods per week)). Execution time includes network time and is not a precise benchmark.
        </p>
      </Card>

      <div className="grid cols-2">
        <Card title="Percentages"><ComparisonBarChart data={percentData} unit="%" /></Card>
        <Card title="Counts (lower is better)"><ComparisonBarChart data={countData} /></Card>
      </div>

      <Card title="What this run shows">
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          <li>
            Genetic Algorithm was better on: {geneticBetter.length ? geneticBetter.join(', ') : 'nothing'}.
          </li>
          <li>
            Greedy was better on: {greedyBetter.length ? greedyBetter.join(', ') : 'nothing'}.
          </li>
          <li>
            Both produced {greedy.valid && genetic.valid ? 'valid timetables (no hard-constraint violations)' : 'results - check the violation counts above'}.
          </li>
        </ul>
        <div style={{ marginTop: 12 }}>
          <Alert type="warning" title="Be careful with conclusions">
            This is one run on one dataset. The Genetic Algorithm uses a fixed random seed, so repeating gives the same result unless its time limit cuts the
            search short. Do not describe the timetable as "optimized" in your report unless a repeated, multi-seed comparison (<code>npm run compare</code>)
            on data like yours supports it. The backend itself still reports <code>optimized: {String(genetic.optimizedFlag)}</code>.
          </Alert>
        </div>
      </Card>
    </div>
  );
}

const round = (v) => Math.round(v * 100) / 100;
