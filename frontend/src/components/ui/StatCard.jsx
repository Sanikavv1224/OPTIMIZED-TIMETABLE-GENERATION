// tone: blue | green | amber | purple
export default function StatCard({ icon: Icon, label, value, hint, tone = 'blue' }) {
  return (
    <div className="card stat-card">
      <div className={`stat-icon ${tone}`}>{Icon && <Icon size={22} />}</div>
      <div style={{ minWidth: 0 }}>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {hint && <div className="stat-hint">{hint}</div>}
      </div>
    </div>
  );
}
