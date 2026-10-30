import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

// Donut: rooms that have at least one class vs rooms that are completely unused.
export default function RoomsInUseChart({ inUse, unused }) {
  const data = [
    { name: 'In use', value: inUse, color: '#25478a' },
    { name: 'Unused', value: unused, color: '#cbd5e1' },
  ].filter((d) => d.value > 0);

  return (
    <div className="chart-box" style={{ height: 260 }} role="img" aria-label="Donut chart of rooms in use and unused rooms">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={62} outerRadius={92} paddingAngle={2}>
            {data.map((d) => (
              <Cell key={d.name} fill={d.color} />
            ))}
          </Pie>
          <Tooltip />
          <Legend />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
