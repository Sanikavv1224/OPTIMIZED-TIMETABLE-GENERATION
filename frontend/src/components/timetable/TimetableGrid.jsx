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
                <tr key={row.key} className={`break-row ${row.type === 'lunch' ? 'lunch-break-row' : 'tea-break-row'}`}>
                  <td className="time-cell break-time-cell">
                    <div style={{ fontWeight: 700 }}>{row.start} - {row.end}</div>
                    <div
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: row.type === 'lunch' ? '#047857' : '#b45309',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      {row.type === 'lunch' ? 'Lunch Break' : 'Tea Break'}
                    </div>
                  </td>
                  {row.type === 'lunch' && days.includes('Saturday') ? (
                    <>
                      <td className="break-cell lunch-break-cell" colSpan={days.length - 1}>
                        <div className="break-content">
                          <span className="break-icon" role="img" aria-label="Lunch">🍴</span>
                          <strong className="break-title">LUNCH BREAK</strong>
                          <span className="break-timing">(1:00 PM – 2:00 PM)</span>
                        </div>
                      </td>
                      <td
                        className="no-slot"
                        style={{ textAlign: 'center', verticalAlign: 'middle', fontSize: '12px', color: 'var(--muted)' }}
                        title="Saturday schedule concludes at 1:00 PM"
                      >
                        —
                      </td>
                    </>
                  ) : (
                    <td
                      className={`break-cell ${row.type === 'lunch' ? 'lunch-break-cell' : 'tea-break-cell'}`}
                      colSpan={days.length}
                    >
                      <div className="break-content">
                        <span className="break-icon" role="img" aria-label={row.type === 'lunch' ? 'Lunch' : 'Tea'}>
                          {row.type === 'lunch' ? '🍴' : '☕'}
                        </span>
                        <strong className="break-title">
                          {row.type === 'lunch' ? 'LUNCH BREAK' : 'TEA BREAK'}
                        </strong>
                        <span className="break-timing">
                          {row.type === 'lunch' ? '(1:00 PM – 2:00 PM)' : '(10:30 AM – 11:00 AM)'}
                        </span>
                      </div>
                    </td>
                  )}
                </tr>
              ) : (
                <tr key={row.key}>
                  <td className="time-cell">{row.start} - {row.end}</td>
                  {days.map((day) => {
                    const { entry, entries: cellEntries, slotExists } = row.cells[day];
                    const entriesToShow = cellEntries && cellEntries.length > 0 ? cellEntries : (entry ? [entry] : []);
                    if (entriesToShow.length === 0) return <td key={day} className={slotExists ? '' : 'no-slot'} />;

                    return (
                      <td key={day} style={entriesToShow.length > 1 ? { padding: '4px' } : undefined}>
                        <div style={entriesToShow.length > 1 ? { display: 'flex', flexDirection: 'column', gap: '5px' } : undefined}>
                          {entriesToShow.map((item, idx) => {
                            const [line1, line2] = cellLines(item, mode);
                            const hasConflict = conflictIds.has(String(item._id));
                            return (
                              <div
                                key={item._id || idx}
                                className={`tt-card ${cardClass(item)}`}
                                style={{
                                  ...(hasConflict ? { outline: '2px solid #dc2626' } : {}),
                                  ...(entriesToShow.length > 1 ? { padding: '5px 7px', fontSize: '11px' } : {}),
                                }}
                                title={`${item.subject?.subjectName || ''}${item.electiveGroup ? ` [${item.electiveGroup}]` : ''} | ${item.dayOfWeek} ${item.startTime}-${item.endTime}`}
                              >
                                {item.electiveGroup && (
                                  <div
                                    style={{
                                      display: 'inline-block',
                                      fontSize: '9.5px',
                                      fontWeight: 700,
                                      padding: '1px 6px',
                                      borderRadius: '4px',
                                      backgroundColor: '#2563eb',
                                      color: '#ffffff',
                                      marginBottom: '3px',
                                      letterSpacing: '0.03em',
                                      textTransform: 'uppercase',
                                    }}
                                  >
                                    {item.electiveGroup}
                                    {item.studentCount ? ` (${item.studentCount})` : ''}
                                  </div>
                                )}
                                <div className="subj">{item.subject?.subjectCode}</div>
                                <div className="meta" style={entriesToShow.length > 1 ? { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } : undefined}>
                                  {item.subject?.subjectName}
                                </div>
                                {line1 && <div className="meta">{line1}</div>}
                                {line2 && <div className="meta">{line2}</div>}
                              </div>
                            );
                          })}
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
        <span><i style={{ background: '#2563eb', border: '1px solid #1d4ed8' }} />Elective group (simultaneous)</span>
        <span><i style={{ background: '#fffbeb', border: '1px dashed #f59e0b' }} />☕ Tea Break (10:30 – 11:00 AM)</span>
        <span><i style={{ background: '#f0fdf4', border: '1px dashed #10b981' }} />🍴 Lunch Break (1:00 – 2:00 PM)</span>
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
