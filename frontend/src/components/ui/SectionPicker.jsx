// Checkbox list of sections with "select all". `value` is an array of section _id values.
// Used by the Generate and Comparison pages.
export default function SectionPicker({ sections, value, onChange, disabled }) {
  const allSelected = sections.length > 0 && value.length === sections.length;

  const toggle = (id) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  return (
    <div>
      <label className="check-item" style={{ fontWeight: 600 }}>
        <input
          type="checkbox"
          checked={allSelected}
          disabled={disabled}
          onChange={() => onChange(allSelected ? [] : sections.map((s) => s._id))}
        />
        All sections ({sections.length})
      </label>
      <div className="check-list" style={{ marginTop: 6 }}>
        {sections.map((s) => (
          <label key={s._id} className="check-item">
            <input type="checkbox" checked={value.includes(s._id)} disabled={disabled} onChange={() => toggle(s._id)} />
            <span>
              <strong>{s.sectionId}</strong>{' '}
              <span className="muted">
                Sem {s.semester} - {s.studentCount} students
              </span>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
