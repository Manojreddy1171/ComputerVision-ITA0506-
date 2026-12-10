import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CategoryDistPoint, RevenueEstimate, ShelfSummary, StockAnalysisResult, TrendPoint } from "../../types/api";

const CONDITION_COLORS: Record<string, string> = {
  Available: "#10B981",
  "Low Stock": "#F59E0B",
  "Out of Stock": "#EF4444",
  "Verification Required": "#64748B",
};

const RISK_COLORS: Record<string, string> = {
  low: "#10B981",
  medium: "#F59E0B",
  high: "#F97316",
  critical: "#EF4444",
};

const SHELF_HEX: Record<string, string> = {
  green: "#10B981",
  amber: "#F59E0B",
  red: "#EF4444",
  purple: "#A855F7",
  gray: "#94A3B8",
};

const CATEGORY_COLORS = [
  "#2563EB",
  "#10B981",
  "#F59E0B",
  "#9333EA",
  "#EF4444",
  "#0EA5E9",
  "#14B8A6",
  "#EA580C",
  "#4F46E5",
  "#E11D48",
];

export function ShelfAvailabilityBarChart({
  shelves,
  onShelfClick,
}: {
  shelves: ShelfSummary[];
  onShelfClick?: (shelfCode: string) => void;
}) {
  const data = shelves.map((s) => ({
    shelf_code: s.shelf_code,
    name: `${s.shelf_code}: ${s.name}`,
    Availability: s.availability_pct ?? 0,
    status_color: s.status_color,
    inspected: s.availability_pct !== null,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -10, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis dataKey="shelf_code" tick={{ fontSize: 11, fill: "#64748B" }} />
          <YAxis tick={{ fontSize: 11, fill: "#64748B" }} domain={[0, 100]} unit="%" />
          <Tooltip
            formatter={(val: number, _name, props) =>
              props?.payload?.inspected ? [`${val.toFixed(1)}%`, props.payload.name] : ["Not Inspected", props.payload.name]
            }
            contentStyle={{
              backgroundColor: "#0F172A",
              borderColor: "#1E293B",
              color: "#F8FAFC",
              fontSize: 12,
              borderRadius: 6,
            }}
          />
          <Bar
            dataKey="Availability"
            radius={[4, 4, 0, 0]}
            className={onShelfClick ? "cursor-pointer" : undefined}
            onClick={(barData) => {
              const code = barData?.payload?.shelf_code as string | undefined;
              if (code && onShelfClick) onShelfClick(code);
            }}
          >
            {data.map((entry, idx) => (
              <Cell key={idx} fill={SHELF_HEX[entry.status_color] || "#94A3B8"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ShelfRevenueRiskChart({
  shelves,
  currencySymbol = "₹",
  onShelfClick,
}: {
  shelves: ShelfSummary[];
  currencySymbol?: string;
  onShelfClick?: (shelfCode: string) => void;
}) {
  const data = shelves.map((s) => ({
    shelf_code: s.shelf_code,
    name: `${s.shelf_code}: ${s.name}`,
    RevenueRisk: s.estimated_revenue_loss,
    status_color: s.status_color,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis dataKey="shelf_code" tick={{ fontSize: 11, fill: "#64748B" }} />
          <YAxis tick={{ fontSize: 11, fill: "#64748B" }} tickFormatter={(v) => `${currencySymbol}${v}`} />
          <Tooltip
            formatter={(val: number, _name, props) => [`${currencySymbol}${val.toFixed(2)}`, props?.payload?.name || "Revenue Risk"]}
            contentStyle={{
              backgroundColor: "#0F172A",
              borderColor: "#1E293B",
              color: "#F8FAFC",
              fontSize: 12,
              borderRadius: 6,
            }}
          />
          <Bar
            dataKey="RevenueRisk"
            radius={[4, 4, 0, 0]}
            className={onShelfClick ? "cursor-pointer" : undefined}
            onClick={(barData) => {
              const code = barData?.payload?.shelf_code as string | undefined;
              if (code && onShelfClick) onShelfClick(code);
            }}
          >
            {data.map((entry, idx) => (
              <Cell key={idx} fill={entry.RevenueRisk > 0 ? SHELF_HEX[entry.status_color] || "#EF4444" : "#CBD5E1"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryDistributionChart({ items }: { items: CategoryDistPoint[] }) {
  const data = items.map((c) => ({
    name: c.category,
    products: c.product_count,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="products"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={45}
            outerRadius={80}
            paddingAngle={2}
          >
            {data.map((_, idx) => (
              <Cell key={idx} fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            formatter={(val: number) => [`${val} SKUs`, "Assigned Products"]}
            contentStyle={{
              backgroundColor: "#0F172A",
              borderColor: "#1E293B",
              color: "#F8FAFC",
              fontSize: 12,
              borderRadius: 6,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StockAvailabilityChart({ items }: { items: StockAnalysisResult[] }) {
  const data = items.map((i) => ({
    name: i.product_name,
    Detected: i.detected_quantity,
    Target: i.target_quantity,
    condition: i.stock_condition,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#64748B" }} />
          <YAxis tick={{ fontSize: 12, fill: "#64748B" }} allowDecimals={false} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0F172A",
              borderColor: "#1E293B",
              color: "#F8FAFC",
              fontSize: 12,
              borderRadius: 6,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="Detected" radius={[4, 4, 0, 0]}>
            {data.map((entry, idx) => (
              <Cell key={idx} fill={CONDITION_COLORS[entry.condition] || "#475569"} />
            ))}
          </Bar>
          <Bar dataKey="Target" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RevenueRiskChart({
  items,
  currencySymbol = "₹",
}: {
  items: RevenueEstimate[];
  currencySymbol?: string;
}) {
  const data = items.map((i) => ({
    name: i.product_name,
    RevenueLoss: i.potential_revenue_loss,
    ProfitLoss: i.potential_profit_loss ?? 0,
    risk: i.risk_level,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#64748B" }} />
          <YAxis
            tick={{ fontSize: 12, fill: "#64748B" }}
            tickFormatter={(v) => `${currencySymbol}${v}`}
          />
          <Tooltip
            formatter={(value: number) => `${currencySymbol}${value.toFixed(2)}`}
            contentStyle={{
              backgroundColor: "#0F172A",
              borderColor: "#1E293B",
              color: "#F8FAFC",
              fontSize: 12,
              borderRadius: 6,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="RevenueLoss" name="Est. Revenue at Risk" radius={[4, 4, 0, 0]}>
            {data.map((entry, idx) => (
              <Cell key={idx} fill={RISK_COLORS[entry.risk] || "#EF4444"} />
            ))}
          </Bar>
          <Bar dataKey="ProfitLoss" name="Est. Profit at Risk" fill="#475569" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function InspectionTrendChart({
  points,
  currencySymbol = "₹",
}: {
  points: TrendPoint[];
  currencySymbol?: string;
}) {
  const data = points.map((p) => ({
    code: `${p.shelf_code}:${p.inspection_code.slice(-6)}`,
    Availability: p.overall_availability_pct,
    RevenueRisk: p.total_revenue_at_risk,
    Items: p.total_detected_items,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis dataKey="code" tick={{ fontSize: 11, fill: "#64748B" }} />
          <YAxis yAxisId="left" tick={{ fontSize: 11, fill: "#64748B" }} domain={[0, 100]} unit="%" />
          <YAxis
            yAxisId="right"
            orientation="right"
            tick={{ fontSize: 11, fill: "#64748B" }}
            tickFormatter={(v) => `${currencySymbol}${v}`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0F172A",
              borderColor: "#1E293B",
              color: "#F8FAFC",
              fontSize: 12,
              borderRadius: 6,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line
            yAxisId="left"
            type="monotone"
            dataKey="Availability"
            name="Availability %"
            stroke="#10B981"
            strokeWidth={2}
            dot={{ r: 3 }}
          />
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="RevenueRisk"
            name={`Revenue Risk (${currencySymbol})`}
            stroke="#EF4444"
            strokeWidth={2}
            dot={{ r: 3 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ScenarioComparisonChart({
  scenarios,
  currencySymbol = "₹",
}: {
  scenarios: Array<{ duration_hours: number; total_revenue_loss: number; total_profit_loss: number }>;
  currencySymbol?: string;
}) {
  const data = scenarios.map((s) => ({
    duration: `${s.duration_hours}h`,
    RevenueLoss: s.total_revenue_loss,
    ProfitLoss: s.total_profit_loss,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis dataKey="duration" tick={{ fontSize: 12, fill: "#64748B" }} />
          <YAxis tick={{ fontSize: 12, fill: "#64748B" }} tickFormatter={(v) => `${currencySymbol}${v}`} />
          <Tooltip
            formatter={(value: number) => `${currencySymbol}${value.toFixed(2)}`}
            contentStyle={{
              backgroundColor: "#0F172A",
              borderColor: "#1E293B",
              color: "#F8FAFC",
              fontSize: 12,
              borderRadius: 6,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="RevenueLoss" name="Projected Revenue Loss" stroke="#EF4444" strokeWidth={2.5} dot={{ r: 3.5 }} />
          <Line type="monotone" dataKey="ProfitLoss" name="Projected Profit Loss" stroke="#F59E0B" strokeWidth={2} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
