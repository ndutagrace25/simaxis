/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Collapse,
  Empty,
  Segmented,
  Spin,
  Table,
  Tag,
  Tooltip as AntTooltip,
} from "antd";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  IconArrowDownRight,
  IconArrowUpRight,
  IconInfoCircle,
  IconRefresh,
} from "@tabler/icons-react";
import moment from "moment";
import { isMobile } from "react-device-detect";
import axiosInstance from "../../utils/axios";

// ---------- API types ----------
interface HistoryRow {
  month: string;
  active_meters: number;
  paying_meters: number;
  new_meters: number;
  inactive_meters: number;
  revenue: number;
  payments: number;
}

interface ForecastPoint {
  month: string;
  predicted: number;
  lower: number;
  upper: number;
}

interface BacktestPoint {
  month: string;
  predicted: number;
  actual: number;
  error_pct: number;
}

interface ForecastResult {
  method: { key: string; name: string; description: string };
  forecast: ForecastPoint[];
  backtest: BacktestPoint[];
  accuracy: {
    mean_abs_error_pct: number | null;
    within_range_pct: number | null;
    rating: "good" | "fair" | "poor" | "not_enough_data";
  };
  adjustment: { factor: number; reason: string | null };
  candidates: {
    key: string;
    name: string;
    mean_abs_error_pct: number | null;
  }[];
}

interface CurrentMonth extends HistoryRow {
  days_elapsed: number;
  days_in_month: number;
  revenue_pace: number;
  predicted_revenue: number | null;
  predicted_active_meters: number | null;
}

interface PredictionsResponse {
  horizon: number;
  generated_at: string;
  active_window_months: number;
  history: HistoryRow[];
  current_month: CurrentMonth | null;
  active_meters: ForecastResult | null;
  revenue: ForecastResult | null;
}

// ---------- helpers ----------
const HORIZON_OPTIONS = [
  { label: "3 months", value: 3 },
  { label: "6 months", value: 6 },
  { label: "12 months", value: 12 },
];
const CHART_MONTHS = 18; // history shown on the charts
// Too early in a month, the month-to-date pace says little
const MIN_DAYS_FOR_PACE = 7;
const SI_MAXIS_SHARE = 0.085; // 85% of the 10% after KPLC
const ESPERANZA_SHARE = 0.015; // 15% of the 10% after KPLC

const COLORS = {
  actual: "#1d6a96",
  forecast: "#f59e0b",
  range: "#fde7b0",
  past: "#94a3b8",
  new: "#16a34a",
  lost: "#dc2626",
};

const monthLabel = (month: string, long = false) =>
  moment(month, "YYYY-MM").format(long ? "MMMM YYYY" : "MMM YY");
const kes = (v: number) => `KES ${Math.round(v).toLocaleString()}`;
const kesShort = (v: number) => {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}k`;
  return String(Math.round(v));
};
const num = (v: number) => Math.round(v).toLocaleString();
const pctChange = (now: number, before: number) =>
  before > 0 ? ((now - before) / before) * 100 : null;

const RATING: Record<string, { color: string; label: string }> = {
  good: { color: "green", label: "Good accuracy" },
  fair: { color: "gold", label: "Fair accuracy" },
  poor: { color: "red", label: "Low accuracy" },
  not_enough_data: { color: "default", label: "Not enough data yet" },
};

// ---------- small components ----------
const Change = ({
  value,
  suffix = "vs last month",
}: {
  value: number | null;
  suffix?: string;
}) => {
  if (value === null) return null;
  const up = value >= 0;
  const Icon = up ? IconArrowUpRight : IconArrowDownRight;
  return (
    <span className={`pred-change ${up ? "up" : "down"}`}>
      <Icon size={14} />
      {Math.abs(value).toFixed(1)}%{" "}
      <span className="text-muted fw-normal">{suffix}</span>
    </span>
  );
};

const StatCard = ({
  label,
  value,
  children,
  accent,
}: {
  label: string;
  value: string;
  children?: React.ReactNode;
  accent: string;
}) => (
  <div
    className="pred-stat"
    style={{ "--accent": accent } as React.CSSProperties}
  >
    <div className="pred-stat-label">{label}</div>
    <div className="pred-stat-value">{value}</div>
    <div className="pred-stat-foot">{children}</div>
  </div>
);

const ChartTooltip = ({ active, payload, format }: any) => {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="pred-tooltip">
      <div className="fw-bold mb-1">{monthLabel(row.month, true)}</div>
      {row.actual != null && (
        <div>
          <span style={{ color: COLORS.actual }}>●</span> Actual:{" "}
          <b>{format(row.actual)}</b>
        </div>
      )}
      {row.soFar != null && (
        <div>
          <span style={{ color: COLORS.actual }}>○</span> {row.soFarLabel}:{" "}
          <b>{format(row.soFar)}</b>
        </div>
      )}
      {row.past != null && (
        <div>
          <span style={{ color: COLORS.past }}>●</span> We predicted:{" "}
          <b>{format(row.past)}</b>
        </div>
      )}
      {row.forecast != null && row.actual == null && (
        <div>
          <span style={{ color: COLORS.forecast }}>●</span> Predicted:{" "}
          <b>{format(row.forecast)}</b>
        </div>
      )}
      {row.range && row.actual == null && (
        <div className="text-muted small">
          Likely range: {format(row.range[0])} – {format(row.range[1])}
        </div>
      )}
    </div>
  );
};

// Actual history, past predictions, and the forecast with its likely range
const ForecastChart = ({
  history,
  current,
  result,
  format,
  axisFormat,
}: {
  history: { month: string; value: number }[];
  current: { month: string; value: number; label: string } | null;
  result: ForecastResult;
  format: (v: number) => string;
  axisFormat: (v: number) => string;
}) => {
  const data = useMemo(() => {
    const shown = history.slice(-CHART_MONTHS);
    const past = new Map(result.backtest.map((b) => [b.month, b.predicted]));
    const rows: any[] = shown.map((h) => ({
      month: h.month,
      actual: h.value,
      past: past.get(h.month) ?? null,
    }));
    // Join the forecast line to the last actual value
    const last = rows[rows.length - 1];
    if (last) {
      last.forecast = last.actual;
      last.range = [last.actual, last.actual];
    }
    result.forecast.forEach((f) => {
      rows.push({
        month: f.month,
        forecast: f.predicted,
        range: [f.lower, f.upper],
        soFar: current && current.month === f.month ? current.value : null,
        soFarLabel: current?.label,
      });
    });
    return rows;
  }, [history, current, result]);

  return (
    <ResponsiveContainer width="100%" height={isMobile ? 260 : 320}>
      <ComposedChart
        data={data}
        margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
      >
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="#eef2f7"
          vertical={false}
        />
        <XAxis
          dataKey="month"
          tickFormatter={(m) => monthLabel(m)}
          tick={{ fontSize: 11, fill: "#64748b" }}
          interval="preserveStartEnd"
          minTickGap={16}
        />
        <YAxis
          tickFormatter={axisFormat}
          tick={{ fontSize: 11, fill: "#64748b" }}
          width={48}
        />
        <Tooltip content={<ChartTooltip format={format} />} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Area
          dataKey="range"
          name="Likely range"
          stroke="none"
          fill={COLORS.range}
          fillOpacity={0.7}
          isAnimationActive={false}
        />
        <Line
          dataKey="actual"
          name="Actual"
          stroke={COLORS.actual}
          strokeWidth={2.5}
          dot={{ r: 2.5 }}
          isAnimationActive={false}
        />
        <Line
          dataKey="past"
          name="What we predicted"
          stroke={COLORS.past}
          strokeDasharray="2 3"
          strokeWidth={1.5}
          dot={{ r: 3, fill: "#fff", strokeWidth: 1.5 }}
          connectNulls
          isAnimationActive={false}
        />
        <Line
          dataKey="forecast"
          name="Forecast"
          stroke={COLORS.forecast}
          strokeWidth={2.5}
          strokeDasharray="6 4"
          dot={{ r: 3 }}
          isAnimationActive={false}
        />
        <Line
          dataKey="soFar"
          name={current?.label || "This month"}
          stroke={COLORS.actual}
          strokeWidth={0}
          dot={{ r: 5, fill: "#fff", stroke: COLORS.actual, strokeWidth: 2 }}
          legendType="circle"
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
};

// How accurate the model has been and what it adjusted
const AccuracyPanel = ({
  result,
  format,
}: {
  result: ForecastResult;
  format: (v: number) => string;
}) => {
  const rating = RATING[result.accuracy.rating] || RATING.not_enough_data;
  const { mean_abs_error_pct: mae, within_range_pct: within } = result.accuracy;

  return (
    <div className="pred-accuracy">
      <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
        <Tag color={rating.color} className="me-0">
          {rating.label}
        </Tag>
        <AntTooltip title={result.method.description}>
          <span className="small text-muted d-inline-flex align-items-center gap-1">
            Method: {result.method.name} <IconInfoCircle size={14} />
          </span>
        </AntTooltip>
      </div>
      {mae !== null ? (
        <p className="small mb-2">
          Over the last {result.backtest.length} months, predictions were off by{" "}
          <b>{mae}%</b> on average
          {within !== null && (
            <>
              , and the actual figure fell inside the likely range in{" "}
              <b>{within}%</b> of months
            </>
          )}
          .
        </p>
      ) : (
        <p className="small mb-2 text-muted">
          Accuracy will show once there are a few more months of data.
        </p>
      )}
      {result.adjustment.reason && (
        <Alert
          type="info"
          showIcon
          className="py-1 px-2 small mb-2"
          message={<span className="small">{result.adjustment.reason}</span>}
        />
      )}
      {result.backtest.length > 0 && (
        <Collapse
          size="small"
          ghost
          items={[
            {
              key: "past",
              label: (
                <span className="small fw-semibold">
                  Past predictions vs actual
                </span>
              ),
              children: (
                <Table
                  size="small"
                  rowKey="month"
                  pagination={false}
                  scroll={{ x: 360 }}
                  dataSource={[...result.backtest].reverse()}
                  columns={[
                    {
                      title: "Month",
                      dataIndex: "month",
                      render: (m: string) => monthLabel(m),
                    },
                    {
                      title: "Predicted",
                      dataIndex: "predicted",
                      align: "right" as const,
                      render: format,
                    },
                    {
                      title: "Actual",
                      dataIndex: "actual",
                      align: "right" as const,
                      render: format,
                    },
                    {
                      title: "Off by",
                      dataIndex: "error_pct",
                      align: "right" as const,
                      render: (v: number) => (
                        <span
                          className={
                            Math.abs(v) <= 10
                              ? "text-success"
                              : Math.abs(v) <= 20
                                ? "text-warning"
                                : "text-danger"
                          }
                        >
                          {v > 0 ? "+" : ""}
                          {v}%
                        </span>
                      ),
                    },
                  ]}
                />
              ),
            },
          ]}
        />
      )}
    </div>
  );
};

// ---------- page ----------
const PredictionsReport = () => {
  const [horizon, setHorizon] = useState<number>(6);
  const [data, setData] = useState<PredictionsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (h: number) => {
    setLoading(true);
    setError(null);
    try {
      const response = await axiosInstance.get(`/predictions?horizon=${h}`);
      setData(response.data);
    } catch (e: any) {
      if (e?.response?.status === 401) window.location.href = "/";
      setError(e?.response?.data?.message || e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(horizon);
  }, [horizon, load]);

  const history = data?.history || [];
  const last = history[history.length - 1];
  const prev = history[history.length - 2];
  const current = data?.current_month || null;
  const activeResult = data?.active_meters;
  const revenueResult = data?.revenue;
  const lastActiveForecast =
    activeResult?.forecast[activeResult.forecast.length - 1];
  const lastRevenueForecast =
    revenueResult?.forecast[revenueResult.forecast.length - 1];
  const totalForecastRevenue =
    revenueResult?.forecast.reduce((sum, f) => sum + f.predicted, 0) || 0;

  const paceReady = !!current && current.days_elapsed >= MIN_DAYS_FOR_PACE;
  const paceVsPrediction =
    paceReady && current && current.predicted_revenue
      ? pctChange(current.revenue_pace, current.predicted_revenue)
      : null;

  const forecastRows = useMemo(() => {
    if (!activeResult || !revenueResult) return [];
    return activeResult.forecast.map((a, i) => ({
      month: a.month,
      active: a,
      revenue: revenueResult.forecast[i],
    }));
  }, [activeResult, revenueResult]);

  const header = (
    <div className="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-3">
      <div>
        <h4 className="mb-1 fw-bold">Growth &amp; Revenue Predictions</h4>
        <div className="text-muted small">
          A meter is <b>active</b> if it bought tokens in the last{" "}
          {data?.active_window_months || 3} months. Revenue excludes reversed
          payments.
        </div>
      </div>
      <div className="d-flex align-items-center gap-2">
        <Segmented
          options={HORIZON_OPTIONS}
          value={horizon}
          onChange={(v) => setHorizon(Number(v))}
          size={isMobile ? "small" : "middle"}
        />
        <AntTooltip title="Refresh">
          <Button
            icon={<IconRefresh size={16} />}
            onClick={() => load(horizon)}
          />
        </AntTooltip>
      </div>
    </div>
  );

  if (loading && !data) {
    return (
      <div className="predictions-page">
        {header}
        <div className="text-center py-5">
          <Spin size="large" />
          <p className="mt-3 text-muted">Building predictions...</p>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="predictions-page">
        {header}
        <Alert
          type="error"
          showIcon
          message="Couldn't load predictions"
          description={error}
        />
      </div>
    );
  }

  if (!data || !last || !activeResult || !revenueResult) {
    return (
      <div className="predictions-page">
        {header}
        <Empty description="Not enough payment history to make predictions yet." />
      </div>
    );
  }

  const growthData = history.slice(-12).map((h) => ({
    month: h.month,
    new: h.new_meters,
    lost: -h.inactive_meters,
  }));

  return (
    <Spin spinning={loading}>
      <div className="predictions-page">
        {header}

        {/* Summary */}
        <div className="pred-stats mb-3">
          <StatCard
            label={`Active meters · ${monthLabel(last.month)}`}
            value={num(last.active_meters)}
            accent={COLORS.actual}
          >
            <Change
              value={
                prev ? pctChange(last.active_meters, prev.active_meters) : null
              }
            />
          </StatCard>
          <StatCard
            label={`Revenue · ${monthLabel(last.month)}`}
            value={kes(last.revenue)}
            accent="#198754"
          >
            <Change
              value={prev ? pctChange(last.revenue, prev.revenue) : null}
            />
          </StatCard>
          {current && (
            <StatCard
              label={`${monthLabel(current.month)} so far · day ${current.days_elapsed} of ${current.days_in_month}`}
              value={kes(current.revenue)}
              accent="#8b5cf6"
            >
              <span className="small">
                {paceReady ? (
                  <>
                    On pace for <b>{kes(current.revenue_pace)}</b>
                  </>
                ) : (
                  <span className="text-muted">
                    Too early in the month to compare
                  </span>
                )}
                {paceVsPrediction !== null && (
                  <>
                    {" "}
                    <Tag
                      color={
                        paceVsPrediction >= -5
                          ? "green"
                          : paceVsPrediction >= -15
                            ? "gold"
                            : "red"
                      }
                      className="ms-1 me-0"
                    >
                      {paceVsPrediction >= 0 ? "+" : ""}
                      {paceVsPrediction.toFixed(0)}% vs forecast
                    </Tag>
                  </>
                )}
              </span>
            </StatCard>
          )}
          {lastActiveForecast && lastRevenueForecast && (
            <StatCard
              label={`Predicted by ${monthLabel(lastActiveForecast.month)}`}
              value={`${num(lastActiveForecast.predicted)} meters`}
              accent={COLORS.forecast}
            >
              <span className="small">
                <b>{kes(lastRevenueForecast.predicted)}</b> revenue that month
              </span>
            </StatCard>
          )}
        </div>

        {/* Charts */}
        <div className="pred-grid mb-3">
          <div className="dd-card pred-card">
            <div className="pred-card-title">Active meters</div>
            <ForecastChart
              history={history.map((h) => ({
                month: h.month,
                value: h.active_meters,
              }))}
              current={
                current
                  ? {
                      month: current.month,
                      value: current.active_meters,
                      label: "This month so far",
                    }
                  : null
              }
              result={activeResult}
              format={(v) => `${num(v)} meters`}
              axisFormat={(v) => num(v)}
            />
            <AccuracyPanel result={activeResult} format={(v) => num(v)} />
          </div>
          <div className="dd-card pred-card">
            <div className="pred-card-title">Monthly revenue</div>
            <ForecastChart
              history={history.map((h) => ({
                month: h.month,
                value: h.revenue,
              }))}
              current={
                current && paceReady
                  ? {
                      month: current.month,
                      value: current.revenue_pace,
                      label: "This month's pace",
                    }
                  : null
              }
              result={revenueResult}
              format={kes}
              axisFormat={kesShort}
            />
            <AccuracyPanel result={revenueResult} format={kes} />
          </div>
        </div>

        {/* Forecast table */}
        <div className="dd-card pred-card mb-3">
          <div className="d-flex flex-wrap justify-content-between align-items-baseline gap-2 mb-2">
            <div className="pred-card-title mb-0">Month-by-month forecast</div>
            <div className="small text-muted">
              Next {horizon} months:{" "}
              <b className="text-dark">{kes(totalForecastRevenue)}</b> revenue
              · Si-Maxis ≈{" "}
              <b className="text-dark">
                {kes(totalForecastRevenue * SI_MAXIS_SHARE)}
              </b>{" "}
              · Esperanza ≈{" "}
              <b className="text-dark">
                {kes(totalForecastRevenue * ESPERANZA_SHARE)}
              </b>
            </div>
          </div>
          {isMobile ? (
            <div className="pred-forecast-list">
              {forecastRows.map((r) => (
                <div key={r.month} className="pred-forecast-item">
                  <div className="fw-semibold mb-1">
                    {monthLabel(r.month, true)}
                    {current?.month === r.month && (
                      <Tag className="ms-2" color="purple">
                        In progress
                      </Tag>
                    )}
                  </div>
                  <div className="d-flex justify-content-between">
                    <span className="text-muted small">Active meters</span>
                    <span className="text-end">
                      <b>{num(r.active.predicted)}</b>{" "}
                      <span className="small text-muted">
                        ({num(r.active.lower)}–{num(r.active.upper)})
                      </span>
                    </span>
                  </div>
                  <div className="d-flex justify-content-between">
                    <span className="text-muted small">Revenue</span>
                    <span className="text-end">
                      <b>{kes(r.revenue.predicted)}</b>{" "}
                      <span className="small text-muted">
                        ({kesShort(r.revenue.lower)}–{kesShort(r.revenue.upper)}
                        )
                      </span>
                    </span>
                  </div>
                  <div className="d-flex justify-content-between">
                    <span className="text-muted small">Si-Maxis share</span>
                    <span>{kes(r.revenue.predicted * SI_MAXIS_SHARE)}</span>
                  </div>
                  <div className="d-flex justify-content-between">
                    <span className="text-muted small">Esperanza share</span>
                    <span>{kes(r.revenue.predicted * ESPERANZA_SHARE)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Table
              size="small"
              rowKey="month"
              pagination={false}
              scroll={{ x: 760 }}
              dataSource={forecastRows}
              columns={[
                {
                  title: "Month",
                  dataIndex: "month",
                  render: (m: string) => (
                    <span className="fw-semibold text-nowrap">
                      {monthLabel(m, true)}
                      {current?.month === m && (
                        <Tag className="ms-2" color="purple">
                          In progress
                        </Tag>
                      )}
                    </span>
                  ),
                },
                {
                  title: "Active meters",
                  align: "right" as const,
                  render: (_: unknown, r: any) => (
                    <div className="text-nowrap">
                      <div className="fw-semibold">
                        {num(r.active.predicted)}
                      </div>
                      <div className="small text-muted">
                        {num(r.active.lower)} – {num(r.active.upper)}
                      </div>
                    </div>
                  ),
                },
                {
                  title: "Revenue",
                  align: "right" as const,
                  render: (_: unknown, r: any) => (
                    <div className="text-nowrap">
                      <div className="fw-semibold">
                        {kes(r.revenue.predicted)}
                      </div>
                      <div className="small text-muted">
                        {kesShort(r.revenue.lower)} –{" "}
                        {kesShort(r.revenue.upper)}
                      </div>
                    </div>
                  ),
                },
                {
                  title: "Si-Maxis share (8.5%)",
                  align: "right" as const,
                  render: (_: unknown, r: any) => (
                    <span className="text-nowrap">
                      {kes(r.revenue.predicted * SI_MAXIS_SHARE)}
                    </span>
                  ),
                },
                {
                  title: "Esperanza share (1.5%)",
                  align: "right" as const,
                  render: (_: unknown, r: any) => (
                    <span className="text-nowrap">
                      {kes(r.revenue.predicted * ESPERANZA_SHARE)}
                    </span>
                  ),
                },
              ]}
            />
          )}
          <div className="small text-muted mt-2">
            The likely range is where the actual figure should land about 8
            times out of 10. It widens further out because the future is less
            certain.
          </div>
        </div>

        {/* Growth breakdown */}
        <div className="dd-card pred-card mb-3">
          <div className="pred-card-title">
            Meters gained and lost (last 12 months)
          </div>
          <div className="small text-muted mb-2">
            <b>New</b>: bought tokens for the first time. <b>Went inactive</b>:
            no tokens bought for {data.active_window_months} months.
          </div>
          <ResponsiveContainer width="100%" height={isMobile ? 220 : 260}>
            <BarChart
              data={growthData}
              stackOffset="sign"
              margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#eef2f7"
                vertical={false}
              />
              <XAxis
                dataKey="month"
                tickFormatter={(m) => monthLabel(m)}
                tick={{ fontSize: 11, fill: "#64748b" }}
                minTickGap={8}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#64748b" }}
                width={40}
                tickFormatter={(v) => String(Math.abs(v))}
              />
              <Tooltip
                formatter={(v: number, name: string) => [Math.abs(v), name]}
                labelFormatter={(m: string) => monthLabel(m, true)}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar
                dataKey="new"
                name="New"
                fill={COLORS.new}
                stackId="g"
                radius={[3, 3, 0, 0]}
              />
              <Bar
                dataKey="lost"
                name="Went inactive"
                fill={COLORS.lost}
                stackId="g"
                radius={[0, 0, 3, 3]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* How it works */}
        <Collapse
          className="bg-white"
          items={[
            {
              key: "how",
              label: (
                <span className="fw-semibold">How the predictions work</span>
              ),
              children: (
                <ul className="small mb-0 ps-3">
                  <li>
                    Forecasts are rebuilt from all completed months every time
                    this page loads, so each new month of data updates them
                    automatically.
                  </li>
                  <li>
                    To check itself, the system goes back to each of the last 6
                    months, predicts it using only the data before it, and
                    compares that with what really happened.
                  </li>
                  <li>
                    It tries several methods and uses the one that predicted
                    recent months most accurately. Currently:{" "}
                    <b>{activeResult.method.name}</b> for meters and{" "}
                    <b>{revenueResult.method.name}</b> for revenue.
                  </li>
                  <li>
                    If the last 3 predictions were all too low (or all too
                    high), the forecast is corrected by that amount, up to 15%.
                  </li>
                  <li>
                    The current month is not used until it ends; it's shown as
                    "so far" to track against the forecast.
                  </li>
                </ul>
              ),
            },
          ]}
        />
        <div className="small text-muted mt-2 text-end">
          Updated {moment(data.generated_at).format("DD MMM YYYY, HH:mm")}
        </div>
      </div>
    </Spin>
  );
};

export default PredictionsReport;
