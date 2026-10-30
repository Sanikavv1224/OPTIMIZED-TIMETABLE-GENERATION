import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

// data: [{ metric: 'Rooms used', Greedy: 5, Genetic: 4 }, ...]   (values come from real runs)
export default function ComparisonBarChart({ data, unit = '' }) {
  return (
    <div className="chart-box" style={{ height: 260 }} role="img" aria-label="Grouped bar chart comparing Greedy and Genetic results">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e3e8f2" vertical={false} />
          <XAxis dataKey="metric" tick={{ fontSize: 11.5, fill: '#6a7589' }} tickLine={false} axisLine={{ stroke: '#e3e8f2' }} interval={0} />
          <YAxis unit={unit} tick={{ fontSize: 12, fill: '#6a7589' }} tickLine={false} axisLine={false} allowDecimals />
          <Tooltip cursor={{ fill: 'rgba(59,130,246,0.08)' }} />
          <Legend />
          <Bar dataKey="Greedy" fill="#94a3b8" radius={[5, 5, 0, 0]} maxBarSize={40} />
          <Bar dataKey="Genetic" fill="#25478a" radius={[5, 5, 0, 0]} maxBarSize={40} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
