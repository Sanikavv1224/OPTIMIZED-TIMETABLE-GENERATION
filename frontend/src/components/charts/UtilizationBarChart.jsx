import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

// Utilization % per room. `rows` = backend utilization results (roomId, utilizationPercentage, ...).
export default function UtilizationBarChart({ rows }) {
  const data = rows.map((r) => ({
    name: r.roomId,
    utilization: r.utilizationPercentage,
    occupied: r.occupiedPeriods,
    total: r.totalAvailablePeriods,
  }));

  return (
    <div className="chart-box" role="img" aria-label="Bar chart of utilization percentage per classroom">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e3e8f2" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#6a7589' }} tickLine={false} axisLine={{ stroke: '#e3e8f2' }} />
          <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12, fill: '#6a7589' }} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ fill: 'rgba(59,130,246,0.08)' }}
            formatter={(value, name, item) => [`${value}%  (${item.payload.occupied} of ${item.payload.total} periods)`, 'Utilization']}
          />
          <Bar dataKey="utilization" radius={[6, 6, 0, 0]} maxBarSize={48}>
            {data.map((d) => (
              <Cell key={d.name} fill={d.utilization > 0 ? '#3b82f6' : '#cbd5e1'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
