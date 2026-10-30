import { buildGrid } from '../../utils/timetable.js';
import { shortDay } from '../../utils/format.js';

// What each cell shows depends on whose timetable it is:
//   section view   -> subject, faculty, room
//   faculty view   -> subject, section, room
//   classroom view -> subject, section, faculty
function cellLines(entry, mode) {
  const faculty = entry.faculty ? entry.faculty.name : '';
  const room = entry.classroom ? entry.classroom.roomName || entry.classroom.roomId : '';
  const section = entry.section ? entry.section.sectionId : '';
  if (mode === 'faculty') return [section, room];
  if (mode === 'classroom') return [section, faculty];
  return [faculty, room];
}

function cardClass(entry) {
  const type = entry.subject && entry.subject.subjectType;
  if (type === 'practical' || type === 'laboratory') return 'lab';
  if (type === 'theory') return 'theory';
  return 'other';
}

// timeSlots: all TimeSlot records.  entries: timetable entries to place in the grid.
export default function TimetableGrid({ timeSlots, entries, mode = 'section', conflictIds = new Set() }) {
  const { days, rows, hiddenEntries } = buildGrid(timeSlots, entries);

  if (days.length === 0) {
    return <p className="muted">No time slots are defined yet. Add them under Manage Data - Time slots.</p>;
  }

  return (
    <>
      <div className="tt-scroll">
        <table className="tt">
          <thead>
            <tr>
              <th className="time-col">Time</th>
              {days.map((day) => (
                <th key={day} title={day}>{shortDay(day)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) =>
              row.type !== 'teaching' ? (
                <tr key={row.key}>
                  <td className="time-cell">{row.start} - {row.end}</td>
                  <td className="break-cell" colSpan={days.length}>
                    {row.type === 'lunch' ? 'Lunch break' : 'Break'}
                  </td>
                </tr>
              ) : (
                <tr key={row.key}>
                  <td className="time-cell">{row.start} - {row.end}</td>
                  {days.map((day) => {
                    const { entry, slotExists } = row.cells[day];
                    if (!entry) return <td key={day} className={slotExists ? '' : 'no-slot'} />;
                    const [line1, line2] = cellLines(entry, mode);
                    const hasConflict = conflictIds.has(String(entry._id));
                    return (
                      <td key={day}>
                        <div
                          className={`tt-card ${cardClass(entry)}`}
                          style={hasConflict ? { outline: '2px solid #dc2626' } : undefined}
                          title={`${entry.subject?.subjectName || ''} | ${entry.dayOfWeek} ${entry.startTime}-${entry.endTime}`}
                        >
                          <div className="subj">{entry.subject?.subjectCode}</div>
                          <div className="meta">{entry.subject?.subjectName}</div>
                          {line1 && <div className="meta">{line1}</div>}
                          {line2 && <div className="meta">{line2}</div>}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
      <div className="legend">
        <span><i style={{ background: '#e8f0fe', border: '1px solid #3b82f6' }} />Theory</span>
        <span><i style={{ background: '#e7f6ec', border: '1px solid #22a55a' }} />Practical / laboratory</span>
        <span><i style={{ background: '#fff', border: '2px solid #dc2626' }} />Entry with a rule violation</span>
        <span><i style={{ background: '#fafbfd', border: '1px solid #e3e8f2' }} />Empty / no time slot</span>
      </div>
      {hiddenEntries > 0 && (
        <p className="muted" style={{ marginTop: 8 }}>
          {hiddenEntries} entr{hiddenEntries === 1 ? 'y does' : 'ies do'} not match any saved time slot, so it cannot be shown in the grid.
        </p>
      )}
    </>
  );
}
