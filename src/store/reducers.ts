// store/reducers.ts

import { combineReducers } from "@reduxjs/toolkit";
import authReducer from "../features/auth/authSlice";
import customerReducer from "../features/customer/customerSlice";
import meterReducer from "../features/meter/meterSlice";
import paymentReducer from "../features/payment/paymentSlice";
import tenantReducer from "../features/tenant/tenantSlice";
import tokenReducer from "../features/tokens/tokenSlice";
import tokenUsageReportReducer from "../features/tokens/tokenUsageReportSlice";
import websiteTokenChecksReducer from "../features/tokens/websiteTokenChecksSlice";
import smsLogsReducer from "../features/tokens/smsLogsSlice";

const rootReducer = combineReducers({
  auth: authReducer,
  customer: customerReducer,
  meter: meterReducer,
  tenant: tenantReducer,
  payment: paymentReducer,
  token: tokenReducer,
  tokenUsageReport: tokenUsageReportReducer,
  websiteTokenChecks: websiteTokenChecksReducer,
  smsLogs: smsLogsReducer,
});

export default rootReducer;
