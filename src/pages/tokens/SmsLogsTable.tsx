/* eslint-disable @typescript-eslint/no-explicit-any */
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "../../store";
import moment from "moment";
import { useEffect, useState } from "react";
import { Button, Input, Select, Spin, Table, Tag, Tooltip } from "antd";
import { IconDownload, IconRefresh, IconSend } from "@tabler/icons-react";
import Swal from "sweetalert2";
import axiosInstance from "../../utils/axios";
import {
  buildSmsLogParams,
  getSmsLogs,
  retrySmsLog,
  SmsLogFilters,
  SmsLogRow,
} from "../../features/tokens/smsLogsSlice";

const PAGE_SIZE_OPTIONS = ["20", "50", "100"];

const SOURCE_LABELS: Record<SmsLogRow["source"], string> = {
  stk_callback: "STK Push",
  c2b_confirmation: "Paybill",
  manual_payment: "Manual Payment",
  manual_resend: "Manual Resend",
};

// "Accepted" only means Advanta took the message; the Delivery column says
// whether it actually reached the phone.
type DisplayStatus = "Accepted" | "Retrying" | "Failed" | "Sending";

const displayStatus = (log: SmsLogRow): DisplayStatus => {
  if (log.status === "sent") return "Accepted";
  if (log.status === "failed") return log.next_retry_at ? "Retrying" : "Failed";
  return "Sending";
};

const STATUS_COLORS: Record<DisplayStatus, string> = {
  Accepted: "cyan",
  Retrying: "warning",
  Failed: "error",
  Sending: "processing",
};

// Advanta delivery report statuses
// (https://developers.advantasms.com/sms-api/delivery-status.html)
const DELIVERY_INFO: Record<string, { label: string; color: string; tip: string }> = {
  DeliveredToTerminal: {
    label: "Delivered",
    color: "success",
    tip: "Delivered to the customer's phone.",
  },
  "SenderName Blacklisted": {
    label: "Blocked by customer",
    color: "error",
    tip: "The customer has blocked SI-MAXIS or turned off promotional messages on Safaricom.",
  },
  AbsentSubscriber: {
    label: "Inactive number",
    color: "error",
    tip: "The Safaricom number is invalid or inactive.",
  },
  DeliveryImpossible: {
    label: "Undeliverable",
    color: "error",
    tip: "The number is inactive or blocked.",
  },
  Unknown: {
    label: "Unreachable",
    color: "volcano",
    tip: "Airtel/Telkom number is unreachable, inactive or invalid.",
  },
  SentToNetwork: {
    label: "Pending delivery",
    color: "processing",
    tip: "The network has the message but hasn't confirmed it reached the phone. The phone may be off or out of signal.",
  },
  Scheduled: {
    label: "Sending",
    color: "processing",
    tip: "Advanta is still sending this message.",
  },
};

const deliveryInfo = (log: SmsLogRow) => {
  if (log.status !== "sent") return null;
  if (!log.delivery_status) {
    return {
      label: "Waiting for confirmation",
      color: "default",
      tip: "Advanta accepted the message; waiting to hear whether it reached the phone.",
    };
  }
  return (
    DELIVERY_INFO[log.delivery_status] || {
      label: log.delivery_status,
      color: "default",
      tip: log.delivery_status,
    }
  );
};

const displayPhone = (log: SmsLogRow) =>
  log.resolved_phone ||
  (log.is_hashed ? "Hashed – not matched" : log.original_mobile);

const displayReason = (log: SmsLogRow) => {
  if (log.status === "sent") return "";
  if (log.response_description) {
    return log.response_code
      ? `${log.response_description} (${log.response_code})`
      : log.response_description;
  }
  return log.last_error || "";
};

const formatDate = (value: string | null) =>
  value ? moment(value).format("YYYY/MM/D HH:mm") : "";

const SummaryCard = ({
  label,
  value,
  className,
  hint,
}: {
  label: string;
  value: number;
  className: string;
  hint?: string;
}) => (
  <div className="col-6 col-md p-1">
    <div className="border rounded p-3 h-100 bg-white">
      <small className="text-muted d-block">{label}</small>
      <span className={`fs-4 fw-bold ${className}`}>{value}</span>
      {hint && <small className="text-muted d-block">{hint}</small>}
    </div>
  </div>
);

const SmsLogsTable = () => {
  const { logs, summary, loading, retryingIds, total, currentPage, pageSize } =
    useSelector((state: RootState) => state.smsLogs);
  const dispatch = useDispatch<AppDispatch>();

  const today = moment().format("YYYY-MM-DD");
  const [filters, setFilters] = useState<SmsLogFilters>({
    start_date: today,
    end_date: today,
  });
  const [searchText, setSearchText] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [downloadingCsv, setDownloadingCsv] = useState(false);

  const load = (nextPage = page, nextLimit = limit) =>
    dispatch(getSmsLogs({ ...filters, page: nextPage, limit: nextLimit }));

  useEffect(() => {
    dispatch(getSmsLogs({ ...filters, page, limit }));
  }, [dispatch, filters, page, limit]);

  const updateFilters = (changes: Partial<SmsLogFilters>) => {
    setPage(1);
    setFilters((prev) => ({ ...prev, ...changes }));
  };

  const handlePageChange = (nextPage: number, nextPageSize?: number) => {
    if (nextPageSize && nextPageSize !== limit) {
      setLimit(nextPageSize);
      setPage(1);
      return;
    }
    setPage(nextPage);
  };

  const columns: any[] = [
    {
      title: "Date",
      key: "created_at",
      render: (_: unknown, log: SmsLogRow) => formatDate(log.created_at),
    },
    { title: "Meter", dataIndex: "meter_number", key: "meter_number" },
    { title: "M-Pesa Code", dataIndex: "payment_code", key: "payment_code" },
    {
      title: "Phone",
      key: "phone",
      render: (_: unknown, log: SmsLogRow) =>
        log.is_hashed && !log.resolved_phone ? (
          <Tooltip title="Paybill hides the payer's number. It didn't match any phone we have for this meter, so Advanta resolves it.">
            <span className="text-muted fst-italic">{displayPhone(log)}</span>
          </Tooltip>
        ) : (
          displayPhone(log)
        ),
    },
    {
      title: "Source",
      key: "source",
      render: (_: unknown, log: SmsLogRow) => SOURCE_LABELS[log.source],
    },
    {
      title: "Status",
      key: "status",
      render: (_: unknown, log: SmsLogRow) => {
        const status = displayStatus(log);
        const tag = <Tag color={STATUS_COLORS[status]}>{status}</Tag>;
        return status === "Retrying" ? (
          <Tooltip title={`Next automatic retry ${formatDate(log.next_retry_at)}`}>
            {tag}
          </Tooltip>
        ) : (
          tag
        );
      },
    },
    {
      title: "Delivery",
      key: "delivery",
      render: (_: unknown, log: SmsLogRow) => {
        const info = deliveryInfo(log);
        if (!info) return <span className="text-muted">—</span>;
        return (
          <Tooltip
            title={
              log.delivered_at
                ? `${info.tip} (${formatDate(log.delivered_at)})`
                : info.tip
            }
          >
            <Tag color={info.color}>{info.label}</Tag>
          </Tooltip>
        );
      },
    },
    { title: "Attempts", dataIndex: "attempts", key: "attempts" },
    {
      title: "Advanta Reason",
      key: "reason",
      render: (_: unknown, log: SmsLogRow) => {
        const reason = displayReason(log);
        return reason ? (
          <Tooltip title={log.last_error || reason}>
            <span className="d-inline-block text-truncate" style={{ maxWidth: 180 }}>
              {reason}
            </span>
          </Tooltip>
        ) : (
          <span className="text-muted">—</span>
        );
      },
    },
    {
      title: "",
      key: "actions",
      fixed: "right",
      render: (_: unknown, log: SmsLogRow) =>
        log.status === "failed" ? (
          <Button
            size="small"
            type="primary"
            ghost
            loading={retryingIds.includes(log.id)}
            onClick={() => dispatch(retrySmsLog(log.id, () => load()))}
          >
            <span className="me-1">Retry now</span>
            <IconSend width={14} />
          </Button>
        ) : null,
    },
  ];

  const handleDownloadCsv = async () => {
    setDownloadingCsv(true);
    try {
      const params = buildSmsLogParams(filters);
      params.set("export_all", "true");
      const response = await axiosInstance.get(`/sms-logs?${params.toString()}`);
      const rows: SmsLogRow[] = response.data.data || [];

      if (!rows.length) {
        Swal.fire("Info", "No SMS logs for the selected filter.", "info");
        return;
      }

      const headers = [
        "Date",
        "Meter Number",
        "M-Pesa Code",
        "Phone",
        "Source",
        "Status",
        "Attempts",
        "Delivery",
        "Delivered At",
        "Advanta Reason",
        "Advanta Message ID",
        "Token",
      ];
      const csvRows = rows.map((log) => [
        formatDate(log.created_at),
        log.meter_number,
        log.payment_code,
        displayPhone(log),
        SOURCE_LABELS[log.source],
        displayStatus(log),
        log.attempts,
        deliveryInfo(log)?.label || "",
        formatDate(log.delivered_at),
        displayReason(log),
        log.message_id,
        log.token,
      ]);

      const csvContent = [headers, ...csvRows]
        .map((row) =>
          row
            .map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`)
            .join(",")
        )
        .join("\n");

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download =
        "SMS_Logs_" + moment(new Date()).format("DD-MM-YYYY_HH-mm-ss") + ".csv";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);
    } catch (error: any) {
      Swal.fire(
        "Error",
        error?.response?.data ? error.response.data.message : error.message,
        "error"
      );
    } finally {
      setDownloadingCsv(false);
    }
  };

  return (
    <div className="mt-3">
      {summary && (
        <div className="row g-0 mb-3">
          <SummaryCard label="Total" value={summary.total} className="text-dark" />
          <SummaryCard
            label="Delivered"
            value={summary.delivered}
            className="text-success"
          />
          <SummaryCard
            label="Not delivered"
            value={summary.not_delivered}
            className="text-danger"
            hint={
              summary.blocked
                ? `${summary.blocked} blocked by customer`
                : undefined
            }
          />
          <SummaryCard
            label="Waiting for confirmation"
            value={summary.awaiting_report}
            className="text-primary"
          />
          <SummaryCard
            label="Failed to send"
            value={summary.failed + summary.retrying}
            className="text-warning"
            hint={summary.retrying ? `${summary.retrying} retrying` : undefined}
          />
          {summary.failure_reasons.length > 0 && (
            <div className="col-12 p-1">
              <small className="text-muted me-2">Top send failures:</small>
              {summary.failure_reasons.map((reason) => (
                <Tag key={`${reason.code}-${reason.description}`} className="mb-1">
                  {reason.description || reason.code || "Unknown"} ·{" "}
                  {reason.count}
                </Tag>
              ))}
            </div>
          )}
          {summary.delivery_breakdown.some(
            (row) => row.status !== "DeliveredToTerminal"
          ) && (
            <div className="col-12 p-1">
              <small className="text-muted me-2">Delivery outcomes:</small>
              {summary.delivery_breakdown.map((row) => {
                const info = DELIVERY_INFO[row.status];
                return (
                  <Tag key={row.status} color={info?.color} className="mb-1">
                    {info?.label || row.status} · {row.count}
                  </Tag>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="d-flex flex-column flex-md-row align-items-md-end gap-2 mb-3">
        <div className="col-12 col-md-3 flex-md-shrink-1">
          <small className="text-muted d-block mb-1">Search</small>
          <Input.Search
            allowClear
            placeholder="Meter, M-Pesa code or phone"
            value={searchText}
            onChange={(event) => {
              setSearchText(event.target.value);
              if (!event.target.value) updateFilters({ search: undefined });
            }}
            onSearch={(value) => updateFilters({ search: value.trim() || undefined })}
          />
        </div>

        <div className="col-12 col-md-2 flex-md-shrink-1">
          <small className="text-muted d-block mb-1">Status</small>
          <Select
            className="w-100"
            allowClear
            placeholder="All"
            value={filters.status}
            onChange={(value) => updateFilters({ status: value })}
            options={[
              { value: "sent", label: "Accepted" },
              { value: "failed", label: "Failed / Retrying" },
              { value: "sending", label: "Sending" },
            ]}
          />
        </div>

        <div className="col-12 col-md-2 flex-md-shrink-1">
          <small className="text-muted d-block mb-1">Delivery</small>
          <Select
            className="w-100"
            allowClear
            placeholder="All"
            value={filters.delivery}
            onChange={(value) => updateFilters({ delivery: value })}
            options={[
              { value: "delivered", label: "Delivered" },
              { value: "not_delivered", label: "Not delivered" },
              { value: "blocked", label: "Blocked by customer" },
              { value: "awaiting", label: "Waiting for confirmation" },
            ]}
          />
        </div>

        <div className="col-12 col-md-2 flex-md-shrink-1">
          <small className="text-muted d-block mb-1">Start Date</small>
          <input
            type="date"
            className="form-control"
            style={{ height: 32, fontSize: 14 }}
            value={filters.start_date || ""}
            max={filters.end_date || undefined}
            onChange={(event) =>
              updateFilters({ start_date: event.target.value || undefined })
            }
          />
        </div>

        <div className="col-12 col-md-2 flex-md-shrink-1">
          <small className="text-muted d-block mb-1">End Date</small>
          <input
            type="date"
            className="form-control"
            style={{ height: 32, fontSize: 14 }}
            value={filters.end_date || ""}
            min={filters.start_date || undefined}
            onChange={(event) =>
              updateFilters({ end_date: event.target.value || undefined })
            }
          />
        </div>

        <div className="d-flex gap-2 ms-md-auto">
          <Button
            type="dashed"
            className="flex-grow-1 flex-md-grow-0"
            loading={downloadingCsv}
            onClick={handleDownloadCsv}
          >
            <span className="me-2">Download</span>
            <IconDownload width={16} />
          </Button>
          <Button
            type="default"
            className="flex-grow-1 flex-md-grow-0"
            onClick={() => load()}
          >
            <span className="me-2">Refresh</span>
            <IconRefresh width={16} />
          </Button>
        </div>
      </div>

      {loading && !logs.length ? (
        <div className="text-center py-5">
          <Spin size="large" />
          <p className="mt-3 text-muted">Loading SMS logs...</p>
        </div>
      ) : (
        <Table
          rowKey="id"
          loading={loading}
          dataSource={logs}
          columns={columns}
          scroll={{ x: "max-content" }}
          pagination={{
            current: currentPage,
            total,
            pageSize,
            showSizeChanger: true,
            pageSizeOptions: PAGE_SIZE_OPTIONS,
            onChange: handlePageChange,
          }}
        />
      )}
    </div>
  );
};

export default SmsLogsTable;
