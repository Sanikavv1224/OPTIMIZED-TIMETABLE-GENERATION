import { useMemo, useState, useCallback, useEffect } from 'react';
import { Plus, Search, Trash2, Clock, CheckCircle2, AlertTriangle, UserCheck, ShieldAlert } from 'lucide-react';
import { useAsync } from '../../hooks/useAsync.js';
import { createResource, deleteResource, listResource } from '../../api/index.js';
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorAlert,
  Field,
  LoadingBlock,
  Modal,
  useToast,
} from '../ui/index.js';
import { errorMessage } from '../../utils/format.js';

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function FacultyAvailabilityManager() {
  const toast = useToast();

  const loadData = useCallback(async () => {
    const [faculties, availability, timeslots] = await Promise.all([
      listResource('faculty'),
      listResource('availability'),
      listResource('timeslots'),
    ]);
    return {
      faculties: faculties || [],
      availability: availability || [],
      timeslots: timeslots || [],
    };
  }, []);

  const { data, loading, error, reload } = useAsync(loadData, []);

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all'); // 'all' | 'available' | 'restricted'
  const [modalState, setModalState] = useState(null); // null | { mode: 'create', facultyId?: string }
  const [deletingRecord, setDeletingRecord] = useState(null); // null | availability record
  const [busy, setBusy] = useState(false);

  // Map availability restrictions by faculty ID
  const availabilityByFaculty = useMemo(() => {
    const map = new Map();
    if (!data?.availability) return map;
    for (const record of data.availability) {
      const fid = String(record.faculty?._id || record.faculty);
      if (!map.has(fid)) map.set(fid, []);
      map.get(fid).push(record);
    }
    return map;
  }, [data?.availability]);

  // Sort faculties by institutional facultyId / name
  const sortedFaculties = useMemo(() => {
    if (!data?.faculties) return [];
    return [...data.faculties].sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''))
    );
  }, [data?.faculties]);

  // Filter faculties by search text and status filter
  const displayedFaculties = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedFaculties.filter((f) => {
      const fid = String(f._id);
      const restrictions = availabilityByFaculty.get(fid) || [];
      const isRestricted = restrictions.length > 0;

      if (filterStatus === 'available' && isRestricted) return false;
      if (filterStatus === 'restricted' && !isRestricted) return false;

      if (!q) return true;
      const matchName = (f.name || '').toLowerCase().includes(q);
      const matchId = (f.facultyId || '').toLowerCase().includes(q);
      const matchDept = (f.department || '').toLowerCase().includes(q);
      const matchDesig = (f.designation || '').toLowerCase().includes(q);
      const matchRestrictions = restrictions.some(
        (r) =>
          (r.dayOfWeek || '').toLowerCase().includes(q) ||
          (r.startTime || '').includes(q) ||
          (r.endTime || '').includes(q)
      );

      return matchName || matchId || matchDept || matchDesig || matchRestrictions;
    });
  }, [sortedFaculties, availabilityByFaculty, search, filterStatus]);

  // Overall statistics
  const totalFacultyCount = sortedFaculties.length;
  const restrictedFacultyCount = useMemo(() => {
    return sortedFaculties.filter((f) => (availabilityByFaculty.get(String(f._id)) || []).length > 0).length;
  }, [sortedFaculties, availabilityByFaculty]);
  const fullyAvailableCount = totalFacultyCount - restrictedFacultyCount;
  const totalRulesCount = data?.availability?.length || 0;

  // Confirm delete restriction
  const handleConfirmDelete = async () => {
    if (!deletingRecord) return;
    setBusy(true);
    try {
      await deleteResource('availability', deletingRecord._id);
      toast.success(
        `Restriction removed. Faculty member returned to default available status.`
      );
      setDeletingRecord(null);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
      setDeletingRecord(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Faculty Availability"
      subtitle="All 27 MCE CSE faculty members are available across all 39 weekly teaching periods by default. An empty collection represents full availability."
      actions={
        <Button
          icon={Plus}
          onClick={() => setModalState({ mode: 'create' })}
          disabled={loading || !data?.faculties?.length}
        >
          Mark Faculty Unavailable
        </Button>
      }
    >
      <div className="stack" style={{ gap: 16 }}>
        {/* Institutional notice explaining the default availability model */}
        <Alert type="info" title="Institutional Policy: 100% Default Weekly Availability">
          By default, all <strong>{totalFacultyCount || 27} MCE CSE faculty members</strong> are treated
          as available across all <strong>39 official weekly teaching slots</strong>. An empty availability
          collection signifies full availability, NOT missing faculty data. To restrict a faculty member&apos;s
          schedule (e.g. for administrative or research duties), click <strong>Mark Faculty Unavailable</strong>.
          Only explicitly configured restriction records are stored in MongoDB.
        </Alert>

        {/* High-level status overview cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 12,
          }}
        >
          <div
            style={{
              padding: '12px 16px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg)',
              border: '1px solid var(--border)',
            }}
          >
            <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600, textTransform: 'uppercase' }}>
              Total Faculty
            </div>
            <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--text)', marginTop: 2 }}>
              {totalFacultyCount}
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>MCE CSE Department</div>
          </div>

          <div
            style={{
              padding: '12px 16px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--success-bg)',
              border: '1px solid rgba(21, 128, 61, 0.2)',
            }}
          >
            <div style={{ fontSize: 12, color: 'var(--success)', fontWeight: 600, textTransform: 'uppercase' }}>
              Fully Available
            </div>
            <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--success)', marginTop: 2 }}>
              {fullyAvailableCount}
            </div>
            <div style={{ fontSize: 12, color: 'var(--success)', marginTop: 2 }}>All 39 periods open</div>
          </div>

          <div
            style={{
              padding: '12px 16px',
              borderRadius: 'var(--radius-sm)',
              background: restrictedFacultyCount > 0 ? 'var(--warning-bg)' : 'var(--bg)',
              border:
                restrictedFacultyCount > 0
                  ? '1px solid rgba(180, 83, 9, 0.2)'
                  : '1px solid var(--border)',
            }}
          >
            <div
              style={{
                fontSize: 12,
                color: restrictedFacultyCount > 0 ? 'var(--warning)' : 'var(--muted)',
                fontWeight: 600,
                textTransform: 'uppercase',
              }}
            >
              With Restrictions
            </div>
            <div
              style={{
                fontSize: 24,
                fontWeight: 700,
                color: restrictedFacultyCount > 0 ? 'var(--warning)' : 'var(--text)',
                marginTop: 2,
              }}
            >
              {restrictedFacultyCount}
            </div>
            <div
              style={{
                fontSize: 12,
                color: restrictedFacultyCount > 0 ? 'var(--warning)' : 'var(--muted)',
                marginTop: 2,
              }}
            >
              Specific periods blocked
            </div>
          </div>

          <div
            style={{
              padding: '12px 16px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg)',
              border: '1px solid var(--border)',
            }}
          >
            <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600, textTransform: 'uppercase' }}>
              Database Records
            </div>
            <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--text)', marginTop: 2 }}>
              {totalRulesCount}
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>Explicit restrictions in DB</div>
          </div>
        </div>

        {/* Search and filter controls */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ position: 'relative', width: '100%', maxWidth: 360 }}>
            <Search size={16} style={{ position: 'absolute', left: 11, top: 11, color: 'var(--muted)' }} />
            <input
              className="input"
              style={{ paddingLeft: 34 }}
              placeholder="Search by faculty name, ID, or designation..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search faculty availability"
            />
          </div>

          <div className="btn-row" style={{ gap: 6 }}>
            <button
              type="button"
              className={`btn btn-sm ${filterStatus === 'all' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilterStatus('all')}
            >
              All Faculty ({totalFacultyCount})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${filterStatus === 'available' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilterStatus('available')}
            >
              Fully Available ({fullyAvailableCount})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${filterStatus === 'restricted' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilterStatus('restricted')}
            >
              Has Restrictions ({restrictedFacultyCount})
            </button>
          </div>
        </div>

        {/* Loading and Error states */}
        {loading && <LoadingBlock />}
        {error && <ErrorAlert error={error} onRetry={reload} />}

        {/* Main Faculty Availability Table */}
        {!loading && !error && (
          <>
            {displayedFaculties.length === 0 ? (
              <EmptyState
                icon={UserCheck}
                title={search ? 'No matching faculty members' : 'No faculty records found'}
              >
                {search
                  ? 'Try searching by a different name, faculty ID, or clearing the filter.'
                  : 'Add faculty records first in the Faculty tab.'}
              </EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th style={{ minWidth: 220 }}>Faculty Member</th>
                      <th style={{ width: 140 }}>Department</th>
                      <th style={{ width: 160 }}>Weekly Status</th>
                      <th style={{ minWidth: 260 }}>Configured Restrictions</th>
                      <th style={{ width: 150, textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedFaculties.map((faculty) => {
                      const fid = String(faculty._id);
                      const restrictions = availabilityByFaculty.get(fid) || [];
                      const isFullyAvailable = restrictions.length === 0;

                      return (
                        <tr key={faculty._id}>
                          <td>
                            <div>
                              <strong style={{ display: 'block', fontSize: 14.5, color: 'var(--text)' }}>
                                {faculty.name}
                              </strong>
                              <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                                ID: <span style={{ fontFamily: 'monospace' }}>{faculty.facultyId}</span>
                                {faculty.designation ? ` · ${faculty.designation}` : ''}
                              </span>
                            </div>
                          </td>
                          <td>
                            <Badge tone="default">{faculty.department || 'CSE'}</Badge>
                          </td>
                          <td>
                            {isFullyAvailable ? (
                              <div>
                                <Badge tone="success">
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                    <CheckCircle2 size={12} />
                                    Available
                                  </span>
                                </Badge>
                                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                                  All 39 periods open
                                </div>
                              </div>
                            ) : (
                              <div>
                                <Badge tone="warning">
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                    <AlertTriangle size={12} />
                                    {restrictions.length} Restriction{restrictions.length > 1 ? 's' : ''}
                                  </span>
                                </Badge>
                                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                                  {39 - restrictions.length} of 39 periods open
                                </div>
                              </div>
                            )}
                          </td>
                          <td>
                            {isFullyAvailable ? (
                              <span
                                style={{
                                  fontSize: 13,
                                  color: 'var(--muted)',
                                  fontStyle: 'italic',
                                }}
                              >
                                Default: Available in all 39 periods
                              </span>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                {restrictions.map((r) => (
                                  <div
                                    key={r._id}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      background: 'var(--warning-bg)',
                                      border: '1px solid rgba(180, 83, 9, 0.25)',
                                      borderRadius: 'var(--radius-sm)',
                                      padding: '4px 8px',
                                      fontSize: 12.5,
                                      gap: 8,
                                    }}
                                  >
                                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                      <Clock size={13} style={{ color: 'var(--warning)' }} />
                                      <span style={{ fontWeight: 600, color: 'var(--text)' }}>
                                        {r.dayOfWeek}:
                                      </span>
                                      <span style={{ color: 'var(--text)' }}>
                                        {r.startTime} – {r.endTime}
                                      </span>
                                      <Badge tone="danger">Unavailable</Badge>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setDeletingRecord(r)}
                                      title="Remove restriction"
                                      aria-label={`Remove restriction for ${faculty.name} on ${r.dayOfWeek}`}
                                      style={{
                                        background: 'transparent',
                                        border: 'none',
                                        cursor: 'pointer',
                                        color: 'var(--danger)',
                                        padding: '2px 4px',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        borderRadius: 4,
                                      }}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={Plus}
                              onClick={() => setModalState({ mode: 'create', facultyId: faculty._id })}
                            >
                              Mark Unavailable
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal dialog: Mark Faculty Unavailable */}
      {modalState && (
        <MarkUnavailableModal
          faculties={sortedFaculties}
          timeslots={data?.timeslots || []}
          initialFacultyId={modalState.facultyId}
          onClose={() => setModalState(null)}
          onSaved={() => {
            setModalState(null);
            reload();
          }}
        />
      )}

      {/* Confirm removal dialog */}
      {deletingRecord && (
        <ConfirmDialog
          title="Remove Availability Restriction?"
          message={`Remove the unavailable restriction for ${
            deletingRecord.faculty?.name || 'this faculty member'
          } on ${deletingRecord.dayOfWeek} (${deletingRecord.startTime} - ${
            deletingRecord.endTime
          })? The faculty member will immediately revert to fully available for this period.`}
          busy={busy}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeletingRecord(null)}
        />
      )}
    </Card>
  );
}

function MarkUnavailableModal({ faculties, timeslots, initialFacultyId, onClose, onSaved }) {
  const toast = useToast();

  const defaultFacultyId =
    initialFacultyId || (faculties.length > 0 ? String(faculties[0]._id) : '');
  const [facultyId, setFacultyId] = useState(defaultFacultyId);
  const [dayOfWeek, setDayOfWeek] = useState('Monday');
  const [selectedSlotKey, setSelectedSlotKey] = useState('08:30-09:30');
  const [customStartTime, setCustomStartTime] = useState('08:30');
  const [customEndTime, setCustomEndTime] = useState('09:30');
  const [isCustomTime, setIsCustomTime] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  // Available teaching slots for the chosen day of week
  const dayTeachingSlots = useMemo(() => {
    return timeslots
      .filter((s) => s.dayOfWeek === dayOfWeek && (s.slotType || 'teaching') === 'teaching')
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [timeslots, dayOfWeek]);

  // Sync selectedSlotKey when day changes
  useEffect(() => {
    if (dayTeachingSlots.length > 0) {
      const first = dayTeachingSlots[0];
      setSelectedSlotKey(`${first.startTime}-${first.endTime}`);
      setCustomStartTime(first.startTime);
      setCustomEndTime(first.endTime);
      setIsCustomTime(false);
    } else {
      setIsCustomTime(true);
    }
  }, [dayTeachingSlots]);

  const handleSlotChange = (e) => {
    const val = e.target.value;
    setSelectedSlotKey(val);
    if (val === 'custom') {
      setIsCustomTime(true);
    } else {
      setIsCustomTime(false);
      const [start, end] = val.split('-');
      setCustomStartTime(start);
      setCustomEndTime(end);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const startTime = isCustomTime ? customStartTime : selectedSlotKey.split('-')[0];
    const endTime = isCustomTime ? customEndTime : selectedSlotKey.split('-')[1];

    if (!facultyId) {
      setError(new Error('Please select a faculty member.'));
      setSaving(false);
      return;
    }
    if (!startTime || !endTime) {
      setError(new Error('Start time and end time are required.'));
      setSaving(false);
      return;
    }
    if (endTime <= startTime) {
      setError(new Error('End time must be later than start time.'));
      setSaving(false);
      return;
    }

    try {
      const payload = {
        faculty: facultyId,
        dayOfWeek,
        startTime,
        endTime,
        status: 'unavailable',
      };

      await createResource('availability', payload);
      const selectedFaculty = faculties.find((f) => String(f._id) === String(facultyId));
      toast.success(
        `Restriction saved: ${selectedFaculty?.name || 'Faculty'} marked unavailable on ${dayOfWeek} (${startTime} - ${endTime}).`
      );
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Mark Faculty Unavailable"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="mark-unavailable-form" loading={saving}>
            Save Restriction
          </Button>
        </>
      }
    >
      <form id="mark-unavailable-form" onSubmit={handleSubmit} className="stack" style={{ gap: 14 }}>
        {error && <ErrorAlert error={error} title="Could not save restriction" />}

        <Alert type="info">
          This saves an explicit <strong>unavailable</strong> restriction to MongoDB. Timetable generation
          algorithms (Greedy &amp; Genetic) will strictly avoid scheduling this faculty member during this time.
        </Alert>

        <div className="form-grid">
          <Field label="Faculty member" htmlFor="av-faculty" className="full">
            <select
              id="av-faculty"
              className="select"
              value={facultyId}
              onChange={(e) => setFacultyId(e.target.value)}
              required
            >
              {faculties.map((f) => (
                <option key={f._id} value={f._id}>
                  {f.name} ({f.facultyId} — {f.designation || 'Faculty'})
                </option>
              ))}
            </select>
          </Field>

          <Field label="Day of week" htmlFor="av-day">
            <select
              id="av-day"
              className="select"
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(e.target.value)}
              required
            >
              {DAYS_OF_WEEK.map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
          </Field>

          <Field
            label="Teaching Period / Slot"
            htmlFor="av-slot"
            hint={
              dayOfWeek === 'Saturday'
                ? 'Saturday bell schedule: 4 morning periods (08:30 - 13:00)'
                : 'Monday–Friday bell schedule: 7 periods (08:30 - 17:00)'
            }
          >
            <select
              id="av-slot"
              className="select"
              value={isCustomTime ? 'custom' : selectedSlotKey}
              onChange={handleSlotChange}
            >
              {dayTeachingSlots.map((s, idx) => (
                <option key={s._id || idx} value={`${s.startTime}-${s.endTime}`}>
                  Period {idx + 1}: {s.startTime} – {s.endTime}
                </option>
              ))}
              <option value="custom">Custom time range...</option>
            </select>
          </Field>

          {isCustomTime && (
            <>
              <Field label="Start Time (HH:mm)" htmlFor="av-start">
                <input
                  id="av-start"
                  type="time"
                  className="input"
                  value={customStartTime}
                  onChange={(e) => setCustomStartTime(e.target.value)}
                  required
                />
              </Field>
              <Field label="End Time (HH:mm)" htmlFor="av-end">
                <input
                  id="av-end"
                  type="time"
                  className="input"
                  value={customEndTime}
                  onChange={(e) => setCustomEndTime(e.target.value)}
                  required
                />
              </Field>
            </>
          )}

          <Field label="Status" htmlFor="av-status">
            <input
              id="av-status"
              className="input"
              value="unavailable"
              readOnly
              style={{ background: 'var(--bg)', cursor: 'not-allowed', color: 'var(--danger)', fontWeight: 600 }}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

