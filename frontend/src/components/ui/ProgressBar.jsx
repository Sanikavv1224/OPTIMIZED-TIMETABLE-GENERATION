import { formatPercent } from '../../utils/format.js';

// A horizontal bar with the percentage printed next to it. value is 0-100.
export default function ProgressBar({ value = 0 }) {
  const safe = Math.max(0, Math.min(100, Number(value) || 0));
  const tone = safe === 0 ? 'zero' : safe < 25 ? 'low' : '';
  return (
    <div className="progress-cell">
      <div className={`progress ${tone}`} role="progressbar" aria-valuenow={safe} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${safe}%` }} />
      </div>
      <span className="pct">{formatPercent(safe)}</span>
    </div>
  );
}
