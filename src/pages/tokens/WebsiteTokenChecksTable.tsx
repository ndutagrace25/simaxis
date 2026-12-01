import moment from "moment";
import WebsiteActivityReport from "../reports/WebsiteActivityReport";

const formatDate = (value: string | null) =>
  value ? moment(value).format("YYYY/MM/D HH:mm") : "";

const columns = [
  {
    title: "Meter Number",
    dataIndex: "meter_number",
    key: "meter_number",
  },
  {
    title: "Number of Checks",
    dataIndex: "number_of_checks",
    key: "number_of_checks",
  },
  {
    title: "Last Check",
    dataIndex: "last_check",
    key: "last_check",
    render: formatDate,
  },
];

const WebsiteTokenChecksTable = () => (
  <WebsiteActivityReport
    reportUrl="/website-token-checks/report"
    summaryUrl="/website-token-checks"
    itemName="website token checks"
    metrics={[
      { key: "checks", label: "Token checks" },
      { key: "meters", label: "Meters checked" },
    ]}
    chartSeries={[{ key: "checks", label: "Token checks", color: "#3fb6bf" }]}
    columns={columns}
  />
);

export default WebsiteTokenChecksTable;
