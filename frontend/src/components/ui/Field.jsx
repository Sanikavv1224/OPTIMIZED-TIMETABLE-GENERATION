// Label + control + optional hint. `children` is the input element.
export default function Field({ label, hint, htmlFor, className = '', children }) {
  return (
    <div className={`field ${className}`}>
      {label && <label htmlFor={htmlFor}>{label}</label>}
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}
