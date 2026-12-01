/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import moment from "moment";
import { Button, Segmented, Select, Spin, Table } from "antd";
import { IconArrowDownRight, IconArrowUpRight, IconRefresh } from "@tabler/icons-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import Swal from "sweetalert2";
import { isMobile } from "react-device-detect";
import axiosInstance from "../../utils/axios";

// Shared page for website activity (token checks, STK pushes): totals for a
// date range compared with the previous period of the same length, a trend
// chart by day / week / month, and per-meter counts for the same range.

type Period = "day" | "week" | "month";

export interface ReportMetric {
  key: string;
  label: string;
  money?: boolean;
}

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
}

interface Props {
  reportUrl: string;
  summaryUrl: string;
  metrics: ReportMetric[];
  chartSeries: ChartSeries[];
  columns: any[];
  itemName: string; // e.g. "token checks", used in loading text
}

interface ReportResponse {
  period: Period;
  totals: Record<string, number>;
  previous_totals: Record<string, number>;
  previous_range: { startDate: string; endDate: string };
  buckets: ({ period_start: string } & Record<string, number>)[];
}

const DATE_FORMAT = "YYYY-MM-DD";
const PAGE_SIZE_OPTIONS = ["10", "50", "100"];

type PresetKey =
  | "today"
  | "last7"
  | "last30"
  | "thisMonth"
  | "last3Months"
  | "thisYear"
  | "custom";

const PRESETS: { value: PresetKey; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "last7", label: "Last 7 days" },
  { value: "last30", label: "Last 30 days" },
  { value: "thisMonth", label: "This month" },
  { value: "last3Months", label: "Last 3 months" },
  { value: "thisYear", label: "This year" },
  { value: "custom", label: "Custom range" },
];

// Date range and a sensible grouping for each preset.
const presetRange = (preset: PresetKey) => {
  const today = moment();
  const end = today.format(DATE_FORMAT);
  switch (preset) {
    case "today":
      return { start: end, end, period: "day" as Period };
    case "last7":
      return { start: today.clone().subtract(6, "days").format(DATE_FORMAT), end, period: "day" as Period };
    case "thisMonth":
      return { start: today.clone().startOf("month").format(DATE_FORMAT), end, period: "day" as Period };
    case "last3Months":
      return { start: today.clone().subtract(3, "months").add(1, "day").format(DATE_FORMAT), end, period: "week" as Period };
    case "thisYear":
      return { start: today.clone().startOf("year").format(DATE_FORMAT), end, period: "month" as Period };
    case "last30":
    default:
      return { start: today.clone().subtract(29, "days").format(DATE_FORMAT), end, period: "day" as Period };
  }
};

const bucketLabel = (periodStart: string, period: Period) => {
  const m = moment(periodStart, DATE_FORMAT);
  if (period === "month") return m.format("MMM YYYY");
  if (period === "week") return `Wk ${m.format("D MMM")}`;
  return m.format("D MMM");
};

const formatValue = (value: number, money?: boolean) =>
  money
    ? `KES ${Number(value || 0).toLocaleString()}`
    : Number(value || 0).toLocaleString();

const handleError = (error: any) => {
  if (error?.response?.status === 401) {
    window.location.href = "/";
    return;
  }
  Swal.fire(
    "Error",
    error?.response?.data ? error.response.data.message : error.message,
    "error"
  );
};

const Change = ({ current, previous }: { current: number; previous: number }) => {
  if (current === previous) {
    return <small className="text-muted">No change</small>;
  }
  const up = current > previous;
  const pct = previous ? Math.round(((current - previous) / previous) * 100) : null;
  const Icon = up ? IconArrowUpRight : IconArrowDownRight;
  return (
    <small className={up ? "text-success" : "text-danger"}>
      <Icon size={14} className="me-1" />
      {pct === null ? "New" : `${up ? "+" : ""}${pct}%`}
    </small>
  );
};

const WebsiteActivityReport = ({
  reportUrl,
  summaryUrl,
  metrics,
  chartSeries,
  columns,
  itemName,
}: Props) => {
  const initial = presetRange("last30");
  const [preset, setPreset] = useState<PresetKey>("last30");
  const [period, setPeriod] = useState<Period>(initial.period);
  const [startDate, setStartDate] = useState(initial.start);
  const [endDate, setEndDate] = useState(initial.end);
  const [refreshCount, setRefreshCount] = useState(0);

  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loadingRows, setLoadingRows] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadingReport(true);
    axiosInstance
      .get(reportUrl, { params: { period, start_date: startDate, end_date: endDate } })
      .then((response) => !cancelled && setReport(response.data))
      .catch((error) => !cancelled && handleError(error))
      .finally(() => !cancelled && setLoadingReport(false));
    return () => {
      cancelled = true;
    };
  }, [reportUrl, period, startDate, endDate, refreshCount]);

  useEffect(() => {
    let cancelled = false;
    setLoadingRows(true);
    axiosInstance
      .get(summaryUrl, {
        params: { page, limit: pageSize, start_date: startDate, end_date: endDate },
      })
      .then((response) => {
        if (cancelled) return;
        setRows(response.data.data || []);
        setTotal(response.data.total || 0);
      })
      .catch((error) => !cancelled && handleError(error))
      .finally(() => !cancelled && setLoadingRows(false));
    return () => {
      cancelled = true;
    };
  }, [summaryUrl, page, pageSize, startDate, endDate, refreshCount]);

  const applyPreset = (value: PresetKey) => {
    setPreset(value);
    if (value === "custom") return;
    const range = presetRange(value);
    setStartDate(range.start);
    setEndDate(range.end);
    setPeriod(range.period);
    setPage(1);
  };

  const changeDate = (field: "start" | "end", value: string) => {
    if (!value) return;
    setPreset("custom");
    setPage(1);
    if (field === "start") setStartDate(value);
    else setEndDate(value);
  };

  const previousLabel = report
    ? `vs ${moment(report.previous_range.startDate).format("D MMM")} – ${moment(
        report.previous_range.endDate
      ).format("D MMM YYYY")}`
    : "";

  const chartData = (report?.buckets || []).map((b) => ({
    ...b,
    label: bucketLabel(b.period_start, report?.period || period),
  }));

  return (
    <div className="mt-3">
      {/* Filters */}
      <div className="d-flex flex-column flex-md-row align-items-md-end gap-2 mb-3">
        <div className="col-12 col-md-2 flex-md-shrink-1">
          <small className="text-muted d-block mb-1">Range</small>
          <Select
            className="w-100"
            value={preset}
            onChange={applyPreset}
            options={PRESETS}
          />
        </div>
        <div className="col-12 col-md-2 flex-md-shrink-1">
          <small className="text-muted d-block mb-1">Start Date</small>
          <input
            type="date"
            className="form-control"
            style={{ height: 32, fontSize: 14 }}
            value={startDate}
            max={endDate}
            onChange={(event) => changeDate("start", event.target.value)}
          />
        </div>
        <div className="col-12 col-md-2 flex-md-shrink-1">
          <small className="text-muted d-block mb-1">End Date</small>
          <input
            type="date"
            className="form-control"
            style={{ height: 32, fontSize: 14 }}
            value={endDate}
            min={startDate}
            onChange={(event) => changeDate("end", event.target.value)}
          />
        </div>
        <div className="flex-md-shrink-1">
          <small className="text-muted d-block mb-1">Group by</small>
          <Segmented
            value={period}
            onChange={(value) => setPeriod(value as Period)}
            options={[
              { value: "day", label: "Day" },
              { value: "week", label: "Week" },
              { value: "month", label: "Month" },
            ]}
          />
        </div>
        <div className="ms-md-auto">
          <Button
            type="default"
            className="w-100"
            onClick={() => setRefreshCount((count) => count + 1)}
          >
            <span className="me-2">Refresh</span>
            <IconRefresh width={16} />
          </Button>
        </div>
      </div>

      {/* Totals vs previous period */}
      <div className="row g-0 mb-3">
        {metrics.map((metric) => (
          <div key={metric.key} className="col-6 col-md p-1">
            <div className="border rounded p-3 h-100 bg-white">
              <small className="text-muted d-block">{metric.label}</small>
              {loadingReport && !report ? (
                <Spin size="small" />
              ) : (
                <>
                  <span className="fs-4 fw-bold d-block">
                    {formatValue(report?.totals?.[metric.key] ?? 0, metric.money)}
                  </span>
                  {report && (
                    <>
                      <Change
                        current={report.totals?.[metric.key] ?? 0}
                        previous={report.previous_totals?.[metric.key] ?? 0}
                      />
                      <small className="text-muted d-block">
                        {formatValue(report.previous_totals?.[metric.key] ?? 0, metric.money)}{" "}
                        {previousLabel}
                      </small>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Trend */}
      <div className="border rounded bg-white p-2 p-md-3 mb-4">
        <small className="text-muted d-block mb-2">
          Per {period} · {moment(startDate).format("D MMM YYYY")} –{" "}
          {moment(endDate).format("D MMM YYYY")}
        </small>
        {loadingReport && !report ? (
          <div className="text-center py-5">
            <Spin />
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} minTickGap={8} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <ChartTooltip />
              {chartSeries.length > 1 && <Legend />}
              {chartSeries.map((series) => (
                <Bar
                  key={series.key}
                  dataKey={series.key}
                  name={series.label}
                  fill={series.color}
                  radius={[3, 3, 0, 0]}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Per meter */}
      <h6 className="mb-2">By meter number</h6>
      {loadingRows && !rows.length ? (
        <div className="text-center py-5">
          <Spin size="large" />
          <p className="mt-3 text-muted">Loading {itemName}...</p>
        </div>
      ) : (
        <Table
          rowKey="meter_number"
          dataSource={rows}
          columns={columns}
          loading={loadingRows}
          scroll={isMobile ? { x: true } : undefined}
          pagination={{
            current: page,
            total,
            pageSize,
            showSizeChanger: true,
            pageSizeOptions: PAGE_SIZE_OPTIONS,
            onChange: (nextPage, nextPageSize) => {
              if (nextPageSize && nextPageSize !== pageSize) {
                setPageSize(nextPageSize);
                setPage(1);
                return;
              }
              setPage(nextPage);
            },
          }}
        />
      )}
    </div>
  );
};

export default WebsiteActivityReport;
