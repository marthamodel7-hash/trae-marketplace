'use client';

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const AXIS = { fontSize: 11, fill: '#62626c' } as const;
const GRID = '#26262e';
const TOOLTIP_STYLE = {
  contentStyle: { background: '#141418', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 8, fontSize: 12, color: '#f4f4f2' },
  labelStyle: { color: '#9b9ba3' },
} as const;

export function OrdersTrendChart({ data }: { data: { day: string; orders: number }[] }) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="day" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval={Math.max(data.length / 8 - 1, 0)} />
          <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} width={44} />
          <Tooltip {...TOOLTIP_STYLE} />
          <Line type="monotone" dataKey="orders" stroke="#6aa8d9" strokeWidth={2} dot={false} activeDot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TopVendorsRevenueChart({ data }: { data: { vendor: string; revenuePaisa: number }[] }) {
  const rows = data.map((d) => ({ ...d, revenueRupees: Math.round(d.revenuePaisa / 100) }));
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 8 }}>
          <CartesianGrid stroke={GRID} strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} tickFormatter={(v: number) => `${(v / 100000).toFixed(0)}k`} />
          <YAxis type="category" dataKey="vendor" tick={AXIS} tickLine={false} axisLine={false} width={110} />
          <Tooltip {...TOOLTIP_STYLE} formatter={(value) => [`Rs. ${Number(value).toLocaleString('en-PK')}`, 'Net revenue']} />
          <Bar dataKey="revenueRupees" fill="#d9b45b" radius={[0, 4, 4, 0]} barSize={16} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
