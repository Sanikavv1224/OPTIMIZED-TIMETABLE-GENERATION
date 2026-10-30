import { useState } from 'react';
import { BarChart3, Building2, DoorClosed, DoorOpen, Save } from 'lucide-react';
import { useAsync } from '../hooks/useAsync.js';
import { getUtilization, getUtilizationHistory, listResource, listTimetable, saveUtilizationSnapshot } from '../api/index.js';
import { Alert, Badge, Button, Card, EmptyState, ErrorAlert, LoadingBlock, PageHeader, ProgressBar, StatCard, useToast } from '../components/ui/index.js';
import UtilizationBarChart from '../components/charts/UtilizationBarChart.jsx';
import PeriodsStackedChart from '../components/charts/PeriodsStackedChart.jsx';
import RoomsInUseChart from '../components/charts/RoomsInUseChart.jsx';
import { DAY_ORDER, ROOM_TYPE_LABELS, errorMessage, formatDateTime, formatPercent, shortDay } from '../utils/format.js';

const load = () =>
  Promise.all([getUtilization(), listResource('classrooms'), listTimetable(), getUtilizationHistory(300), listResource('timeslots')]).then(
    ([utilization, classrooms, entries, history, timeSlots]) => ({ utilization, classrooms, entries, history, timeSlots })
  );

export default function UtilizationPage() {
  const { data, loading, error, reload } = useAsync(load, []);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const saveSnapshot = async () => {
    setSaving(true);
    try {
      const result = await saveUtilizationSnapshot();
      toast.success(`Snapshot saved for ${result.results.length} classroom(s)`);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Classroom Utilization"
        subtitle="How much of the weekly teaching time each room is used. Calculated by the backend from the saved timetable."
        actions={
          <Button icon={Save} loading={saving} onClick={saveSnapshot} disabled={!data}>
            Save snapshot
          </Button>
        }
      />
      {loading && <LoadingBlock label="Calculating utilization..." />}
      {error && <ErrorAlert error={error} title="Could not load utilization" onRetry={reload} />}
      {data && <Content data={data} />}
    </>
  );
}

function Content({ data }) {
  const { utilization, classrooms, entries, history, timeSlots } = data;
  const rows = utilization.results;
  const typeById = new Map(classrooms.map((c) => [c._id, c]));

  const inUse = rows.filter((r) => r.occupiedPeriods > 0);
  const unused = rows.length - inUse.length;
  const noSlots = rows.length > 0 && rows[0].totalAvailablePeriods === 0;

  // Room x day occupancy (number of occupied periods), from the timetable entries.
  const days = DAY_ORDER.filter((d) => timeSlots.some((s) => s.dayOfWeek === d && (s.slotType || 'teaching') === 'teaching'));
  const perDay = new Map(); // roomId -> day -> count
  entries.forEach((e) => {
    if (!e.classroom) return;
    const key = e.classroom.roomId;
    if (!perDay.has(key)) perDay.set(key, {});
    perDay.get(key)[e.dayOfWeek] = (perDay.get(key)[e.dayOfWeek] || 0) + 1;
  });
  const slotsPerDay = (day) => new Set(timeSlots.filter((s) => s.dayOfWeek === day && (s.slotType || 'teaching') === 'teaching').map((s) => s.startTime)).size;

  // Saved snapshots grouped by date.
  const snapshots = [];
  const byDate = new Map();
  history.forEach((h) => {
    if (!byDate.has(h.evaluationDate)) byDate.set(h.evaluationDate, []);
    byDate.get(h.evaluationDate).push(h);
  });
  byDate.forEach((list, date) => {
    const total = list.reduce((s, r) => s + r.totalAvailablePeriods, 0);
    const occ = list.reduce((s, r) => s + r.occupiedPeriods, 0);
    snapshots.push({ date, rooms: list.length, occupied: occ, total, pct: total ? (occ / total) * 100 : 0 });
  });
  snapshots.sort((a, b) => new Date(b.date) - new Date(a.date));

  if (rows.length === 0) {
    return (
      <Card>
        <EmptyState icon={Building2} title="No classrooms yet">Add classrooms under Manage Data, then generate a timetable.</EmptyState>
      </Card>
    );
  }

  return (
    <div className="stack">
      {noSlots && (
        <Alert type="warning" title="No teaching time slots defined">
          Utilization is reported as 0% because there are no teaching slots. Add them under Manage Data - Time slots.
        </Alert>
      )}

      <div className="grid cols-4">
        <StatCard icon={BarChart3} tone="amber" label="Overall utilization" value={formatPercent(utilization.overall.utilizationPercentage)} hint={`${utilization.overall.occupiedPeriods} of ${utilization.overall.totalAvailablePeriods} room-periods`} />
        <StatCard icon={Building2} tone="blue" label="Total rooms" value={rows.length} />
        <StatCard icon={DoorOpen} tone="green" label="Rooms in use" value={inUse.length} hint="At least one class per week" />
        <StatCard icon={DoorClosed} tone="purple" label="Unused rooms" value={unused} hint="No classes at all" />
      </div>

      <div className="grid cols-3-2">
        <Card title="Utilization per room" subtitle="Occupied periods divided by all teaching periods in the week">
          <UtilizationBarChart rows={rows} />
        </Card>
        <Card title="Rooms in use vs unused">
          <RoomsInUseChart inUse={inUse.length} unused={unused} />
        </Card>
      </div>

      <Card title="Occupied vs available periods" subtitle="Dark = periods with a class, light = periods still free">
        <PeriodsStackedChart rows={rows} />
      </Card>

      <Card title="Room-wise statistics">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Room</th>
                <th>Type</th>
                <th className="num">Capacity</th>
                <th className="num">Occupied</th>
                <th className="num">Available</th>
                <th style={{ minWidth: 180 }}>Utilization</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const room = typeById.get(r.classroom);
                return (
                  <tr key={r.roomId}>
                    <td>
                      <strong>{r.roomId}</strong>
                      <div className="muted">{r.roomName}</div>
                    </td>
                    <td>{room ? ROOM_TYPE_LABELS[room.roomType] || room.roomType : '-'}</td>
                    <td className="num">{room ? room.capacity : '-'}</td>
                    <td className="num">{r.occupiedPeriods}</td>
                    <td className="num">{r.totalAvailablePeriods - r.occupiedPeriods}</td>
                    <td><ProgressBar value={r.utilizationPercentage} /></td>
                    <td>{r.occupiedPeriods > 0 ? <Badge tone="success">In use</Badge> : <Badge>Unused</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {days.length > 0 && (
        <Card title="Weekly occupancy by day" subtitle="Occupied periods / teaching periods per day">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Room</th>
                  {days.map((d) => <th key={d} className="num">{shortDay(d)}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.roomId}>
                    <td><strong>{r.roomId}</strong></td>
                    {days.map((d) => {
                      const count = (perDay.get(r.roomId) || {})[d] || 0;
                      const total = slotsPerDay(d);
                      const pct = total ? count / total : 0;
                      return (
                        <td key={d} className="num" style={{ background: `rgba(59,130,246,${(pct * 0.35).toFixed(2)})` }}>
                          {count} / {total}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="grid cols-2">
        <Card title="How this is calculated">
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {utilization.assumptions.map((a) => <li key={a}>{a}</li>)}
          </ul>
        </Card>
        <Card title="Saved snapshots" subtitle="Created with the Save snapshot button">
          {snapshots.length === 0 ? (
            <p className="muted">No snapshots saved yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table" style={{ minWidth: 0 }}>
                <thead><tr><th>Saved at</th><th className="num">Rooms</th><th className="num">Utilization</th></tr></thead>
                <tbody>
                  {snapshots.slice(0, 8).map((s) => (
                    <tr key={s.date}>
                      <td>{formatDateTime(s.date)}</td>
                      <td className="num">{s.rooms}</td>
                      <td className="num">{formatPercent(s.pct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
