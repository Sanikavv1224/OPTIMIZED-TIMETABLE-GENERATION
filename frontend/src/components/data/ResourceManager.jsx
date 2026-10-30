import { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, Inbox } from 'lucide-react';
import { useAsync } from '../../hooks/useAsync.js';
import { createResource, deleteResource, listResource, updateResource } from '../../api/index.js';
import { Button, Card, ConfirmDialog, EmptyState, ErrorAlert, Field, LoadingBlock, Modal, useToast } from '../ui/index.js';
import { errorMessage } from '../../utils/format.js';

// A generic "table + add/edit form + delete" screen driven by a config object
// (see src/config/resources.js). One component serves faculty, sections, subjects,
// classrooms, time slots and availability, so the behaviour is identical everywhere.

const emptyValue = (field) => (field.type === 'checks' ? [] : field.type === 'checkbox' ? !!field.defaultValue : field.defaultValue ?? '');

function blankForm(config) {
  const form = {};
  config.fields.forEach((f) => (form[f.name] = emptyValue(f)));
  return form;
}

// Turns what the form holds into what the API expects.
function toPayload(config, form, mode) {
  const payload = {};
  for (const f of config.fields) {
    if (mode === 'edit' && f.immutable) continue; // the backend refuses changes to these
    let value = form[f.name];
    if (f.type === 'number') value = value === '' ? '' : Number(value);
    if (f.type === 'tags') value = String(value || '').split(',').map((t) => t.trim()).filter(Boolean);
    const isEmpty = value === '' || value === undefined;
    if (isEmpty && !f.required && mode === 'create') continue; // optional and blank: leave out
    payload[f.name] = value;
  }
  return payload;
}

export default function ResourceManager({ config }) {
  const toast = useToast();
  const list = useAsync(() => listResource(config.resource), [config.resource]);
  // Other lists needed for dropdowns (e.g. faculty for subjects)
  const lookups = useAsync(
    () => Promise.all((config.lookups || []).map((name) => listResource(name))).then((lists) => Object.fromEntries((config.lookups || []).map((n, i) => [n, lists[i]]))),
    [config.resource]
  );

  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // null | { mode: 'create' | 'edit', row? }
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    const items = list.data || [];
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((row) => config.searchText(row).toLowerCase().includes(q));
  }, [list.data, search, config]);

  const confirmDelete = async () => {
    setBusy(true);
    try {
      await deleteResource(config.resource, deleting._id);
      toast.success(`${config.singular} deleted`);
      setDeleting(null);
      list.reload();
    } catch (err) {
      toast.error(errorMessage(err)); // e.g. "Cannot delete: it is used in the timetable"
      setDeleting(null);
    } finally {
      setBusy(false);
    }
  };

  const dependenciesMissing = (config.lookups || []).find((n) => lookups.data && lookups.data[n] && lookups.data[n].length === 0 && config.requiredLookups?.includes(n));

  return (
    <Card
      title={config.title}
      subtitle={config.description}
      actions={
        <Button icon={Plus} onClick={() => setEditing({ mode: 'create' })} disabled={!!dependenciesMissing}>
          Add {config.singular.toLowerCase()}
        </Button>
      }
    >
      {dependenciesMissing && (
        <div style={{ marginBottom: 12 }}>
          <ErrorAlert error={{ message: `Create at least one ${dependenciesMissing} record first.` }} title="Missing prerequisite" />
        </div>
      )}

      <div style={{ position: 'relative', marginBottom: 14, maxWidth: 340 }}>
        <Search size={16} style={{ position: 'absolute', left: 11, top: 11, color: 'var(--muted)' }} />
        <input className="input" style={{ paddingLeft: 34 }} placeholder={`Search ${config.title.toLowerCase()}...`} value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search" />
      </div>

      {list.loading && <LoadingBlock />}
      {list.error && <ErrorAlert error={list.error} onRetry={list.reload} />}

      {list.data && !list.loading && (rows.length === 0 ? (
        <EmptyState icon={Inbox} title={search ? 'No matches' : `No ${config.title.toLowerCase()} yet`}>
          {search ? 'Try a different search.' : `Click "Add ${config.singular.toLowerCase()}" to create the first one.`}
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {config.columns.map((c) => <th key={c.header} className={c.numeric ? 'num' : ''}>{c.header}</th>)}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row._id}>
                  {config.columns.map((c) => <td key={c.header} className={c.numeric ? 'num' : ''}>{c.render(row)}</td>)}
                  <td className="actions">
                    <div className="btn-row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                      <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setEditing({ mode: 'edit', row })} aria-label={`Edit ${config.singular}`} />
                      <Button variant="danger" size="sm" icon={Trash2} onClick={() => setDeleting(row)} aria-label={`Delete ${config.singular}`} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {editing && (
        <RecordForm
          config={config}
          mode={editing.mode}
          row={editing.row}
          lookups={lookups.data || {}}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            list.reload();
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete ${config.singular.toLowerCase()}?`}
          message={`"${config.label(deleting)}" will be permanently deleted. This cannot be undone.`}
          busy={busy}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </Card>
  );
}

function RecordForm({ config, mode, row, lookups, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(() => (mode === 'edit' ? config.toForm(row) : blankForm(config)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const set = (name, value) =>
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      return config.onChange ? config.onChange(next, name, value) : next;
    });

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = toPayload(config, form, mode);
      if (mode === 'create') await createResource(config.resource, payload);
      else await updateResource(config.resource, row._id, payload);
      toast.success(`${config.singular} ${mode === 'create' ? 'created' : 'updated'}`);
      onSaved();
    } catch (err) {
      setError(err); // shows the backend's validation messages inside the form
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`${mode === 'create' ? 'Add' : 'Edit'} ${config.singular.toLowerCase()}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="record-form" loading={saving}>{mode === 'create' ? 'Create' : 'Save changes'}</Button>
        </>
      }
    >
      <form id="record-form" onSubmit={submit} className="stack" style={{ gap: 14 }}>
        {error && <ErrorAlert error={error} title="Could not save" />}
        <div className="form-grid">
          {config.fields.map((f) => (
            <FieldInput key={f.name} field={f} value={form[f.name]} mode={mode} lookups={lookups} onChange={(v) => set(f.name, v)} />
          ))}
        </div>
      </form>
    </Modal>
  );
}

function FieldInput({ field, value, mode, lookups, onChange }) {
  const locked = mode === 'edit' && field.immutable;
  const id = `f-${field.name}`;
  const options = typeof field.options === 'function' ? field.options(lookups) : field.options || [];
  const hint = locked ? 'Cannot be changed after creation' : field.hint;
  const className = field.full ? 'full' : '';

  if (field.type === 'checkbox') {
    return (
      <div className={`field ${className}`}>
        <label className="toggle">
          <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} disabled={locked} />
          <span><strong>{field.label}</strong>{hint && <div className="field-hint">{hint}</div>}</span>
        </label>
      </div>
    );
  }

  if (field.type === 'checks') {
    return (
      <Field label={`${field.label}${field.required ? ' *' : ''}`} hint={hint} className={className || 'full'}>
        <div className="check-list">
          {options.length === 0 && <span className="muted" style={{ padding: 6 }}>Nothing to choose from yet.</span>}
          {options.map((o) => (
            <label key={o.value} className="check-item">
              <input
                type="checkbox"
                checked={value.includes(o.value)}
                onChange={() => onChange(value.includes(o.value) ? value.filter((v) => v !== o.value) : [...value, o.value])}
                disabled={locked}
              />
              {o.label}
            </label>
          ))}
        </div>
      </Field>
    );
  }

  if (field.type === 'select') {
    return (
      <Field label={`${field.label}${field.required ? ' *' : ''}`} htmlFor={id} hint={hint} className={className}>
        <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)} required={field.required} disabled={locked}>
          <option value="">Select...</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Field>
    );
  }

  const inputType = field.type === 'number' ? 'number' : field.type === 'time' ? 'time' : field.type === 'email' ? 'email' : 'text';
  return (
    <Field label={`${field.label}${field.required ? ' *' : ''}`} htmlFor={id} hint={hint} className={className}>
      <input
        id={id}
        className="input"
        type={inputType}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={field.required}
        disabled={locked}
        min={field.min}
        max={field.max}
        step={field.type === 'number' ? 1 : undefined}
        placeholder={field.placeholder}
      />
    </Field>
  );
}
