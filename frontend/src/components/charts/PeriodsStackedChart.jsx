import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

// Occupied vs still-available periods per room, as stacked bars.
export default function PeriodsStackedChart({ rows }) {
  const data = rows.map((r) => ({
    name: r.roomId,
    Occupied: r.occupiedPeriods,
    Available: Math.max(0, r.totalAvailablePeriods - r.occupiedPeriods),
  }));
  return (
    <div className="chart-box" role="img" aria-label="Stacked bar chart of occupied and available periods per classroom">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e3e8f2" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#6a7589' }} tickLine={false} axisLine={{ stroke: '#e3e8f2' }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#6a7589' }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: 'rgba(59,130,246,0.08)' }} />
          <Legend />
          <Bar dataKey="Occupied" stackId="p" fill="#25478a" maxBarSize={48} />
          <Bar dataKey="Available" stackId="p" fill="#cfe0fb" radius={[6, 6, 0, 0]} maxBarSize={48} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
