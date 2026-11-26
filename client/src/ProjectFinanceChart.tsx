import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ReferenceLine,
} from "recharts";

export type ProjectChartPoint = {
  month: string;
  first: number | null;
  second: number | null;
};
const axisMoney = (value: number) =>
  new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(
    value /
      (Math.abs(value) >= 1_000_000
        ? 1_000_000
        : Math.abs(value) >= 1000
          ? 1000
          : 1),
  ) +
  (Math.abs(value) >= 1_000_000
    ? " млн"
    : Math.abs(value) >= 1000
      ? " тыс."
      : "");
export function ProjectFinanceChart({
  title,
  data,
  labels,
  bars = false,
}: {
  title: string;
  data: ProjectChartPoint[];
  labels: [string, string];
  bars?: boolean;
}) {
  const content = (
    <>
      <CartesianGrid vertical={false} stroke="var(--rule)" />
      <XAxis
        dataKey="month"
        tickFormatter={(value) =>
          new Date(value + "-15").toLocaleDateString("ru-RU", {
            month: "short",
          })
        }
        tick={{ fontSize: 12 }}
        tickLine={false}
        axisLine={false}
      />
      <YAxis
        width={82}
        tick={{ fontSize: 12 }}
        tickFormatter={axisMoney}
        tickLine={false}
        axisLine={false}
      />
      <ReferenceLine y={0} stroke="var(--control)" />
      <Tooltip
        formatter={(value) =>
          `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(Number(value))} BYN`
        }
        labelFormatter={(value) =>
          new Date(String(value) + "-15").toLocaleDateString("ru-RU", {
            month: "long",
            year: "numeric",
          })
        }
        itemStyle={{ color: "var(--text)" }}
      />
      <Legend
        formatter={(value) => (
          <span style={{ color: "var(--text)" }}>{value}</span>
        )}
        wrapperStyle={{ fontSize: 12, paddingTop: 12 }}
      />
    </>
  );
  return (
    <section className="project-chart-panel" aria-label={title}>
      <header>
        <h3>{title}</h3>
        <span>BYN</span>
      </header>
      <div
        className="project-summary-chart"
        role="img"
        aria-label={`${title}. ${data.length} периодов. ${labels.join(" и ")}.`}
      >
        <ResponsiveContainer width="100%" height="100%">
          {bars ? (
            <BarChart
              data={data}
              margin={{ top: 12, right: 12, bottom: 4, left: 0 }}
            >
              {content}
              <Bar
                dataKey="first"
                name={labels[0]}
                fill="#486b5a"
                maxBarSize={32}
                isAnimationActive={false}
              />
              <Bar
                dataKey="second"
                name={labels[1]}
                fill="#a57763"
                maxBarSize={32}
                isAnimationActive={false}
              />
            </BarChart>
          ) : (
            <LineChart
              data={data}
              margin={{ top: 12, right: 16, bottom: 4, left: 0 }}
            >
              {content}
              <Line
                dataKey="first"
                name={labels[0]}
                stroke="#8a939e"
                strokeDasharray="4 4"
                dot={false}
                strokeWidth={2}
                isAnimationActive={false}
              />
              <Line
                dataKey="second"
                name={labels[1]}
                stroke="#486b5a"
                dot={data.length === 1}
                strokeWidth={2}
                isAnimationActive={false}
              />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </section>
  );
}
