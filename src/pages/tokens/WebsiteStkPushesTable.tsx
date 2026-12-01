import moment from "moment";
import WebsiteActivityReport from "../reports/WebsiteActivityReport";

// "Buy Tokens" requests from the public website (M-Pesa STK push).
// Requests = every valid form submission; Prompts sent = an M-Pesa prompt
// reached the phone; Paid = the customer completed payment.

const formatDate = (value: string | null) =>
  value ? moment(value).format("YYYY/MM/D HH:mm") : "";

const columns = [
  { title: "Meter Number", dataIndex: "meter_number", key: "meter_number" },
  { title: "Requests", dataIndex: "requests", key: "requests" },
  { title: "Prompts Sent", dataIndex: "prompts_sent", key: "prompts_sent" },
  { title: "Paid", dataIndex: "paid", key: "paid" },
  {
    title: "Amount Paid",
    dataIndex: "amount_paid",
    key: "amount_paid",
    render: (value: number) => `KES ${Number(value || 0).toLocaleString()}`,
  },
  {
    title: "Last Request",
    dataIndex: "last_request",
    key: "last_request",
    render: formatDate,
  },
];

const WebsiteStkPushesTable = () => (
  <WebsiteActivityReport
    reportUrl="/website-stk-pushes/report"
    summaryUrl="/website-stk-pushes"
    itemName="website STK pushes"
    metrics={[
      { key: "requests", label: "Requests" },
      { key: "prompts_sent", label: "Prompts sent" },
      { key: "paid", label: "Paid" },
      { key: "amount_paid", label: "Amount paid", money: true },
      { key: "meters", label: "Meters" },
    ]}
    chartSeries={[
      { key: "requests", label: "Requests", color: "#9aa5b1" },
      { key: "paid", label: "Paid", color: "#3fb6bf" },
    ]}
    columns={columns}
  />
);

export default WebsiteStkPushesTable;
