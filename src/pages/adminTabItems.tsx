import type { TabsProps } from "antd";
import { AllCustomers } from "./customers";
import { AllMeters } from "./meters";
import { AllCustomerMeters } from "./customerMeters";
import { AllPayments, EsperanzaPaymentsTable } from "./payments";
import {
  AllTokens,
  SmsLogsTable,
  TokenUsageReport,
  WebsiteStkPushesTable,
  WebsiteTokenChecksTable,
} from "./tokens";
import { RevenueReport } from "./revenue";
import { PredictionsReport } from "./predictions";
import PriceCategoriesTable from "./priceCategories/PriceCategoriesTable";
import { appSession } from "../utils/appStorage";

type AdminTabItem = NonNullable<TabsProps["items"]>[number];

// Single source of truth for which admin sections a user can see. Used by the
// mobile tabs (AdminTabs) and by the desktop sidebar (DesktopDashboard).
export const getAdminTabItems = (
  user: ReturnType<typeof appSession.getUser>
): AdminTabItem[] => {
  const baseItems: AdminTabItem[] = [
    {
      key: "1",
      label: "Agents/Landlords",
      children: (
        <>
          <AllCustomers />
        </>
      ),
    },
    {
      key: "2",
      label: "Meters",
      children: <AllMeters />,
    },
    {
      key: "4",
      label: "Customer Meters",
      children: <AllCustomerMeters />,
    },
    {
      key: "5",
      label: "Payments",
      children: <AllPayments />,
    },
    {
      key: "6",
      label: "Tokens",
      children: <AllTokens />,
    },
    {
      key: "11",
      label: "SMS Logs",
      children: <SmsLogsTable />,
    },
  ];

  const items: AdminTabItem[] =
    user?.role !== "System User"
      ? [
          ...baseItems,
          {
            key: "7",
            label: "Revenue Reports",
            children: <RevenueReport />,
          },
          {
            key: "8",
            label: "Token Usage Report",
            children: <TokenUsageReport />,
          },
          {
            key: "9",
            label: "Website Token Checks",
            children: <WebsiteTokenChecksTable />,
          },
          {
            key: "12",
            label: "STK Push via Website",
            children: <WebsiteStkPushesTable />,
          },
        ]
      : baseItems;

  // Price changes also change prices on Stron, so Super Admins only
  if (user?.role === "Super Admin") {
    items.push({
      key: "13",
      label: "Price Categories",
      children: <PriceCategoriesTable />,
    });
  }

  // Growth and revenue predictions: Super Admins only
  if (user?.role === "Super Admin") {
    items.push({
      key: "14",
      label: "Predictions",
      children: <PredictionsReport />,
    });
  }

  // Esperanza payments (and their CSV download) are for directors only
  if (user?.role === "Super Admin") {
    items.push({
      key: "10",
      label: "Esperanza Payments",
      children: <EsperanzaPaymentsTable />,
    });
  }

  return items;
};
