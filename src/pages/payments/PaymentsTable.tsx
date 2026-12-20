/* eslint-disable @typescript-eslint/no-explicit-any */
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "../../store";
import axiosInstance from "../../utils/axios";
import moment from "moment";
import { useEffect, useState } from "react";
import {
  Button,
  Input,
  Spin,
  Table,
  Tooltip,
  Card,
  Pagination,
  Modal,
  Select,
  Tag,
  Typography,
} from "antd";
import {
  getPayments,
  Payment,
  PaymentStatusFilter,
  reversePayment,
  setPaymentPagination,
} from "../../features/payment/paymentSlice";
import {
  IconRefresh,
  IconDownload,
  IconHash,
} from "@tabler/icons-react";
import { isMobile } from "react-device-detect";
import Swal from "sweetalert2";
import { appSession } from "../../utils/appStorage";

const PAGE_SIZE_OPTIONS = ["10", "50", "100"];

const STATUS_OPTIONS: { value: PaymentStatusFilter; label: string }[] = [
  { value: "", label: "All payments" },
  { value: "active", label: "Not reversed" },
  { value: "reversed", label: "Reversed" },
];

const MIN_REASON_LENGTH = 5;

const formatDate = (value?: string | null) =>
  value ? moment(value).format("MM/DD/YYYY HH:mm") : "";

const formatDisplayDate = (value?: string | null) =>
  value ? moment(value).format("DD MMM YYYY, HH:mm") : "";

const formatAmount = (amount: number | string) =>
  `KES ${Number(amount || 0).toLocaleString()}`;

// Paybill (C2B) payments carry a hashed MSISDN instead of the phone number.
const isHashedPhone = (phone?: string) =>
  !!phone && /^[0-9a-f]{32,}$/i.test(phone);

// Phone number, or a short label (full hash on hover, copyable) when hashed.
const PhoneCell = ({ phone }: { phone?: string }) => {
  if (!phone) return <span className="text-muted">-</span>;
  if (!isHashedPhone(phone)) return <span className="text-nowrap">{phone}</span>;
  return (
    <Tooltip
      title={
        <div>
          <div className="mb-1">
            Paybill hides the payer's number and sends a hashed value instead.
          </div>
          <Typography.Text
            copyable={{ text: phone }}
            style={{ color: "inherit", fontSize: 12, wordBreak: "break-all" }}
          >
            {phone}
          </Typography.Text>
        </div>
      }
    >
      <span className="text-muted fst-italic text-nowrap">Hidden by M-Pesa</span>
    </Tooltip>
  );
};

const PaymentsTable = () => {
  const [keyword, setKeyword] = useState<string>("");
  const [paymentsPage, setPaymentsPage] = useState(1);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [status, setStatus] = useState<PaymentStatusFilter>("");
  // Payment whose "Reverse" form is open, and the form's state
  const [reversing, setReversing] = useState<Payment | null>(null);
  const [reversalReason, setReversalReason] = useState("");
  const [submittingReversal, setSubmittingReversal] = useState(false);
  const [downloadingCsv, setDownloadingCsv] = useState(false);
  // Bumped by the refresh button so it always refetches, even when the
  // filters and page are already at their defaults.
  const [refreshCount, setRefreshCount] = useState(0);

  const {
    payments,
    loadingPayments,
    totalPayments,
    currentPaymentsPage,
    paymentsPageSize,
  } = useSelector(
    (state: RootState) => state.payment
  );
  const dispatch = useDispatch<AppDispatch>();

  const openReverseForm = (payment: Payment) => {
    // Only Super Admins may reverse payments (also enforced by the API)
    if (appSession.getUser()?.role !== "Super Admin") {
      Swal.fire(
        "Not authorized",
        "You are not authorized to reverse payments",
        "warning"
      );
      return;
    }
    setReversing(payment);
    setReversalReason("");
  };

  const closeReverseForm = () => {
    if (submittingReversal) return;
    setReversing(null);
    setReversalReason("");
  };

  const submitReversal = async () => {
    if (!reversing) return;
    setSubmittingReversal(true);
    const ok = await dispatch(
      reversePayment(reversing.id, reversalReason.trim())
    );
    setSubmittingReversal(false);
    if (ok) {
      setReversing(null);
      setReversalReason("");
      // The reversed payment no longer belongs in a "Not reversed" list
      if (status === "active") setRefreshCount((count) => count + 1);
    }
  };

  // Who reversed the payment, when and why
  // `full` shows the whole reason (mobile, where there's no hover tooltip)
  const ReversalDetails = ({
    payment,
    full = false,
  }: {
    payment: Payment;
    full?: boolean;
  }) => (
    <div className="small lh-sm">
      <div className="text-nowrap">
        <span className="text-muted">By </span>
        <span className="fw-semibold">{payment.reversed_by_name || "Unknown"}</span>
      </div>
      <div className="text-muted text-nowrap">
        {formatDisplayDate(payment.reversed_at)}
      </div>
      {payment.reversal_reason && (
        <Typography.Paragraph
          className="mb-0 mt-1"
          style={{ fontSize: 12, maxWidth: full ? undefined : 240 }}
          ellipsis={
            full ? false : { rows: 2, tooltip: payment.reversal_reason }
          }
        >
          {payment.reversal_reason}
        </Typography.Paragraph>
      )}
    </div>
  );

  const columns = [
    {
      title: "Meter Number",
      dataIndex: "meter_number",
      key: "meter_number",
      width: 130,
      render: (value: string) => <span className="fw-semibold">{value}</span>,
    },
    {
      title: "Payment Date",
      dataIndex: "payment_date",
      key: "payment_date",
      width: 165,
      render: (value: string) => (
        <span className="text-nowrap">{formatDisplayDate(value)}</span>
      ),
    },
    {
      title: "Phone Number",
      dataIndex: "phone_number",
      key: "phone_number",
      width: 145,
      render: (value: string) => <PhoneCell phone={value} />,
    },
    {
      title: "Payment Code",
      dataIndex: "payment_code",
      key: "payment_code",
      width: 130,
      render: (value: string) => (
        <span className="font-monospace text-nowrap">{value}</span>
      ),
    },
    {
      title: "Amount",
      dataIndex: "amount",
      key: "amount",
      width: 110,
      align: "right" as const,
      render: (value: number | string, record: Payment) => (
        <span
          className={`fw-semibold text-nowrap ${
            record.is_reversed ? "text-muted text-decoration-line-through" : ""
          }`}
        >
          {formatAmount(value)}
        </span>
      ),
    },
    {
      title: "Status",
      key: "status",
      width: 230,
      render: (_: unknown, record: Payment) =>
        record.is_reversed ? (
          <div>
            <Tag color="red" className="mb-1">
              Reversed
            </Tag>
            <ReversalDetails payment={record} />
          </div>
        ) : (
          <Tag color="green">Paid</Tag>
        ),
    },
    {
      title: "Method",
      dataIndex: "payment_method",
      key: "payment_method",
      width: 90,
    },
    {
      title: "",
      key: "action",
      width: 95,
      fixed: "right" as const,
      align: "center" as const,
      render: (_: unknown, record: Payment) =>
        record.is_reversed ? null : (
          <Button danger size="small" onClick={() => openReverseForm(record)}>
            Reverse
          </Button>
        ),
    },
  ];

  useEffect(() => {
    dispatch(
      getPayments({
        keyword,
        page: paymentsPage,
        limit: paymentsPageSize,
        startDate,
        endDate,
        status,
      })
    );
  }, [
    dispatch,
    status,
    endDate,
    keyword,
    paymentsPage,
    paymentsPageSize,
    startDate,
    refreshCount,
  ]);

  const refresh = () => {
    setRefreshCount((count) => count + 1);
    setKeyword("");
    setStartDate("");
    setEndDate("");
    setStatus("");
    setPaymentsPage(1);
    dispatch(
      setPaymentPagination({
        total: totalPayments,
        page: 1,
        limit: paymentsPageSize,
      })
    );
  };

  const handleDateChange = (field: "start" | "end", value: string) => {
    if (field === "start") {
      setStartDate(value);
    } else {
      setEndDate(value);
    }

    setPaymentsPage(1);
    dispatch(
      setPaymentPagination({
        total: totalPayments,
        page: 1,
        limit: paymentsPageSize,
      })
    );
  };

  const handleStatusChange = (value: PaymentStatusFilter) => {
    setStatus(value);
    setPaymentsPage(1);
    dispatch(
      setPaymentPagination({
        total: totalPayments,
        page: 1,
        limit: paymentsPageSize,
      })
    );
  };

  const handleDownloadCsv = async () => {
    setDownloadingCsv(true);

    try {
      const params = new URLSearchParams();

      if (keyword) {
        params.set("keyword", keyword);
      }

      if (startDate) {
        params.set("start_date", startDate);
      }

      if (endDate) {
        params.set("end_date", endDate);
      }

      if (status) {
        params.set("status", status);
      }

      params.set("export_all", "true");

      const response = await axiosInstance.get(`/payments?${params.toString()}`);
      const exportPayments: Payment[] = response.data.payments || [];

      if (!exportPayments.length) {
        Swal.fire("Info", "No payments available for the selected filter.", "info");
        return;
      }

      const headers = [
        "Payment Date",
        "Amount",
        "Payment Method",
        "Phone Number",
        "Payment Code",
        "Meter Number",
        "Status",
        "Reversed By",
        "Reversed At",
        "Reversal Reason",
      ];
      const rows = exportPayments.map((item: Payment) => [
        moment(item.payment_date).format("MM/DD/YYYY HH:mm"),
        item.amount,
        item.payment_method,
        item.phone_number,
        item.payment_code,
        item.meter_number,
        item.is_reversed ? "Reversed" : "Paid",
        item.is_reversed ? item.reversed_by_name : "",
        item.is_reversed ? formatDate(item.reversed_at) : "",
        item.is_reversed ? item.reversal_reason : "",
      ]);

      const csvContent = [headers, ...rows]
        .map((row) =>
          row
            .map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`)
            .join(",")
        )
        .join("\n");

      const blob = new Blob([csvContent], {
        type: "text/csv;charset=utf-8;",
      });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download =
        "Payments_" + moment(new Date()).format("DD-MM-YYYY_HH-mm-ss") + ".csv";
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

  // Mobile card component
  const PaymentCard = ({ paymentItem }: { paymentItem: Payment }) => (
    <Card
      className="mb-3 shadow-sm"
      style={{
        borderRadius: 12,
        borderLeft: `4px solid ${paymentItem.is_reversed ? "#ff4d4f" : "#52c41a"}`,
      }}
      styles={{ body: { padding: 16 } }}
    >
      <div className="d-flex justify-content-between align-items-start gap-2">
        <div className="min-w-0">
          <div className="fw-bold text-primary">{paymentItem.meter_number}</div>
          <small className="text-muted">
            {formatDisplayDate(paymentItem.payment_date)}
          </small>
        </div>
        <div className="text-end flex-shrink-0">
          <div
            className={`fw-bold fs-6 ${
              paymentItem.is_reversed
                ? "text-muted text-decoration-line-through"
                : "text-success"
            }`}
          >
            {formatAmount(paymentItem.amount)}
          </div>
          <Tag color={paymentItem.is_reversed ? "red" : "green"} className="me-0">
            {paymentItem.is_reversed ? "Reversed" : "Paid"}
          </Tag>
        </div>
      </div>

      <div className="border-top mt-3 pt-2">
        <div className="d-flex justify-content-between py-1">
          <small className="text-muted">Payment code</small>
          <small className="font-monospace">{paymentItem.payment_code}</small>
        </div>
        <div className="d-flex justify-content-between py-1">
          <small className="text-muted">Phone</small>
          <small>
            <PhoneCell phone={paymentItem.phone_number} />
          </small>
        </div>
        <div className="d-flex justify-content-between py-1">
          <small className="text-muted">Method</small>
          <small>{paymentItem.payment_method}</small>
        </div>
      </div>

      {paymentItem.is_reversed ? (
        <div className="mt-2 p-2 rounded" style={{ background: "#fff1f0" }}>
          <small className="text-danger fw-bold d-block mb-1">
            Payment reversed
          </small>
          <ReversalDetails payment={paymentItem} full />
        </div>
      ) : (
        <Button
          danger
          size="small"
          block
          className="mt-3"
          onClick={() => openReverseForm(paymentItem)}
        >
          Reverse payment
        </Button>
      )}
    </Card>
  );

  const handlePageChange = (page: number, nextPageSize?: number) => {
    if (nextPageSize && nextPageSize !== paymentsPageSize) {
      setPaymentsPage(1);
      dispatch(
        setPaymentPagination({
          total: totalPayments,
          page: 1,
          limit: nextPageSize,
        })
      );
      return;
    }

    setPaymentsPage(page);
  };

  const paginationSummary = (total: number, range: [number, number]) =>
    isMobile
      ? `${range[0]}-${range[1]} of ${total}`
      : `${range[0]}-${range[1]} of ${total} payments`;

  return (
    <div className="mt-3">
      {/* Header Controls */}
      <div
        className={`d-flex ${
          isMobile ? "flex-column" : "justify-content-between col-md-12 align-items-end gap-3"
        } mb-3`}
      >
        <div className={`${isMobile ? "mb-3" : "filter-search"}`}>
          {!isMobile && (
            <small className="text-muted d-block mb-1">Search</small>
          )}
          <Input
            className="w-100"
            placeholder="Search...(if phone 254..)"
            value={keyword}
            onChange={(e: any) => {
              setKeyword(e.target.value);
              setPaymentsPage(1);
              dispatch(
                setPaymentPagination({
                  total: totalPayments,
                  page: 1,
                  limit: paymentsPageSize,
                })
              );
            }}
            name="keyword"
          />
        </div>

        <div
          className={`d-flex ${
            isMobile ? "flex-column" : "align-items-end flex-grow-1 flex-wrap"
          } gap-3`}
        >
          <div className={isMobile ? "w-100" : "filter-field"}>
            <small className="text-muted d-block mb-1">Start Date</small>
            <input
              type="date"
              className="form-control"
              value={startDate}
              onChange={(event) =>
                handleDateChange("start", event.target.value)
              }
              max={endDate || undefined}
            />
          </div>

          <div className={isMobile ? "w-100" : "filter-field"}>
            <small className="text-muted d-block mb-1">End Date</small>
            <input
              type="date"
              className="form-control"
              value={endDate}
              onChange={(event) => handleDateChange("end", event.target.value)}
              min={startDate || undefined}
            />
          </div>

          <div className={isMobile ? "w-100" : "filter-field"}>
            <small className="text-muted d-block mb-1">Status</small>
            <Select
              className="w-100"
              value={status}
              onChange={handleStatusChange}
              options={STATUS_OPTIONS}
            />
          </div>

          {isMobile ? (
            <div className="d-flex w-100 gap-2">
              <Button
                type="dashed"
                className="flex-grow-1"
                loading={downloadingCsv}
                onClick={handleDownloadCsv}
              >
                <span className="me-2">Download</span>
                <IconDownload width={16} />
              </Button>
              <Button
                type="default"
                className="flex-grow-1"
                onClick={() => refresh()}
              >
                <span className="me-2">Refresh</span>
                <IconRefresh width={16} />
              </Button>
            </div>
          ) : (
            <>
              <div className="d-flex justify-content-center">
                <Button
                  type="dashed"
                  size="middle"
                  loading={downloadingCsv}
                  onClick={handleDownloadCsv}
                >
                  <span className="me-2">Download</span>
                  <span>
                    <IconDownload width={16} />
                  </span>
                </Button>
              </div>

              <Tooltip title="refresh data">
                <IconRefresh
                  className="text-primary cursor"
                  onClick={() => refresh()}
                  size={24}
                />
              </Tooltip>
            </>
          )}
        </div>
      </div>

      {/* Content */}
      {loadingPayments ? (
        <div className="text-center py-5">
          <Spin size="large" />
          <p className="mt-3 text-muted">Loading payments...</p>
        </div>
      ) : (
        <>
          {isMobile ? (
            // Mobile Card View
            <div>
              {payments.length > 0 ? (
                <>
                  <div className="mb-3">
                    {payments.map((paymentItem: Payment) => (
                      <PaymentCard key={paymentItem.id} paymentItem={paymentItem} />
                    ))}
                  </div>

                  {totalPayments > paymentsPageSize && (
                    <div className="text-center mt-4">
                      <Pagination
                        current={currentPaymentsPage}
                        total={totalPayments}
                        pageSize={paymentsPageSize}
                        onChange={handlePageChange}
                        showSizeChanger
                        pageSizeOptions={PAGE_SIZE_OPTIONS}
                        showQuickJumper={false}
                        showTotal={paginationSummary}
                        size="small"
                        responsive
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="text-center py-5">
                  <IconHash size={48} className="text-muted mb-3" />
                  <h5 className="text-muted">No payments found</h5>
                  <p className="text-muted">
                    Try searching with a different keyword or check your
                    filters.
                  </p>
                </div>
              )}
            </div>
          ) : (
            // Desktop Table View
            <Table
              className="payments-table"
              rowKey="id"
              dataSource={payments}
              columns={columns}
              scroll={{ x: 1095 }}
              rowClassName={(record: Payment) =>
                record.is_reversed ? "payment-row-reversed" : ""
              }
              pagination={{
                current: currentPaymentsPage,
                total: totalPayments,
                pageSize: paymentsPageSize,
                showSizeChanger: true,
                pageSizeOptions: PAGE_SIZE_OPTIONS,
                onChange: handlePageChange,
                onShowSizeChange: handlePageChange,
              }}
            />
          )}
        </>
      )}

      <Modal
        title="Reverse payment"
        open={!!reversing}
        onCancel={closeReverseForm}
        onOk={submitReversal}
        okText="Mark as reversed"
        okButtonProps={{
          danger: true,
          loading: submittingReversal,
          disabled: reversalReason.trim().length < MIN_REASON_LENGTH,
        }}
        cancelButtonProps={{ disabled: submittingReversal }}
        destroyOnClose
      >
        {reversing && (
          <>
            <p className="mb-2">
              This payment will be marked as reversed and its amount will no
              longer count in the revenue reports. This can't be undone.
            </p>
            <div className="mb-3 p-2 rounded bg-light">
              <div>
                <small className="text-muted">Meter: </small>
                <small className="fw-bold">{reversing.meter_number}</small>
              </div>
              <div>
                <small className="text-muted">Payment code: </small>
                <small className="fw-bold">{reversing.payment_code}</small>
              </div>
              <div>
                <small className="text-muted">Amount: </small>
                <small className="fw-bold">KES {reversing.amount}</small>
              </div>
              <div>
                <small className="text-muted">Date: </small>
                <small>{formatDate(reversing.payment_date)}</small>
              </div>
            </div>
            <div className="fw-bold mb-1">Reason for reversing</div>
            <Input.TextArea
              rows={4}
              maxLength={1000}
              showCount
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
              placeholder="e.g. M-Pesa transaction was reversed by Safaricom"
            />
          </>
        )}
      </Modal>
    </div>
  );
};

export default PaymentsTable;
