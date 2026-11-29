/* eslint-disable @typescript-eslint/no-explicit-any */
import axiosInstance from "../../utils/axios";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import Swal from "sweetalert2";
import { AppThunk } from "../../store";

export type SmsStatus = "pending" | "sending" | "sent" | "failed";

export interface SmsLogRow {
  id: string;
  source: "stk_callback" | "c2b_confirmation" | "manual_payment" | "manual_resend";
  meter_id: string | null;
  meter_number: string | null;
  payment_code: string | null;
  token: string | null;
  original_mobile: string;
  is_hashed: boolean;
  resolved_phone: string | null;
  route: "sms" | "otp";
  message: string;
  status: SmsStatus;
  attempts: number;
  response_code: string | null;
  response_description: string | null;
  message_id: string | null;
  last_error: string | null;
  last_attempt_at: string | null;
  next_retry_at: string | null;
  delivery_status: string | null;
  delivery_code: string | null;
  delivered_at: string | null;
  delivery_tat: string | null;
  created_at: string;
  updated_at: string;
}

export interface SmsLogSummary {
  delivered: number;
  not_delivered: number;
  blocked: number;
  awaiting_report: number;
  delivery_breakdown: { status: string; count: number }[];
  sent: number;
  failed: number;
  retrying: number;
  total: number;
  failure_reasons: {
    code: string | null;
    description: string | null;
    count: number;
  }[];
}

export interface SmsLogFilters {
  status?: string;
  delivery?: string;
  search?: string;
  start_date?: string;
  end_date?: string;
}

interface GetSmsLogsPayload extends SmsLogFilters {
  page?: number;
  limit?: number;
}

interface SmsLogsState {
  logs: SmsLogRow[];
  summary: SmsLogSummary | null;
  error: string | null;
  loading: boolean;
  retryingIds: string[];
  total: number;
  currentPage: number;
  pageSize: number;
}

const initialState: SmsLogsState = {
  logs: [],
  summary: null,
  error: null,
  loading: false,
  retryingIds: [],
  total: 0,
  currentPage: 1,
  pageSize: 20,
};

const smsLogsSlice = createSlice({
  name: "smsLogs",
  initialState,
  reducers: {
    setLogs(state, action: PayloadAction<SmsLogRow[]>) {
      state.logs = action.payload;
    },
    setSummary(state, action: PayloadAction<SmsLogSummary | null>) {
      state.summary = action.payload;
    },
    setPagination(
      state,
      action: PayloadAction<{ total: number; page: number; limit: number }>
    ) {
      state.total = action.payload.total;
      state.currentPage = action.payload.page;
      state.pageSize = action.payload.limit;
    },
    setError(state, action: PayloadAction<string | null>) {
      state.error = action.payload;
    },
    setLoading(state, action: PayloadAction<boolean>) {
      state.loading = action.payload;
    },
    setRetrying(state, action: PayloadAction<{ id: string; on: boolean }>) {
      const { id, on } = action.payload;
      state.retryingIds = on
        ? [...state.retryingIds.filter((x) => x !== id), id]
        : state.retryingIds.filter((x) => x !== id);
    },
    replaceLog(state, action: PayloadAction<SmsLogRow>) {
      state.logs = state.logs.map((log) =>
        log.id === action.payload.id ? action.payload : log
      );
    },
  },
});

export const {
  setLogs,
  setSummary,
  setPagination,
  setError,
  setLoading,
  setRetrying,
  replaceLog,
} = smsLogsSlice.actions;

export default smsLogsSlice.reducer;

export const buildSmsLogParams = (filters: SmsLogFilters) => {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.delivery) params.set("delivery", filters.delivery);
  if (filters.search) params.set("search", filters.search);
  if (filters.start_date) params.set("start_date", filters.start_date);
  if (filters.end_date) params.set("end_date", filters.end_date);
  return params;
};

const errorMessage = (error: any) =>
  error?.response?.data?.message || error.message;

export const getSmsLogs =
  (payload: GetSmsLogsPayload = {}): AppThunk =>
  async (dispatch) => {
    dispatch(setLoading(true));

    const params = buildSmsLogParams(payload);
    params.set("page", String(payload.page || 1));
    params.set("limit", String(payload.limit || 20));

    try {
      const response = await axiosInstance.get(`/sms-logs?${params.toString()}`);

      dispatch(setLogs(response.data.data || []));
      dispatch(setSummary(response.data.summary || null));
      dispatch(
        setPagination({
          total: response.data.total || 0,
          page: response.data.page || payload.page || 1,
          limit: response.data.limit || payload.limit || 20,
        })
      );
      dispatch(setError(null));
    } catch (error: any) {
      if (error?.response?.status === 401) {
        window.location.href = "/";
      }
      Swal.fire("Error", errorMessage(error), "error");
      dispatch(setError(errorMessage(error)));
    } finally {
      dispatch(setLoading(false));
    }
  };

export const retrySmsLog =
  (id: string, onDone?: () => void): AppThunk =>
  async (dispatch) => {
    dispatch(setRetrying({ id, on: true }));
    try {
      const response = await axiosInstance.post(`/sms-logs/${id}/retry`);
      if (response.data.data) dispatch(replaceLog(response.data.data));

      Swal.fire({
        icon: response.data.sent ? "success" : "warning",
        title: response.data.sent ? "SMS sent" : "SMS not accepted",
        text: response.data.message,
        confirmButtonColor: "#3fb6bf",
      });
    } catch (error: any) {
      if (error?.response?.status === 401) {
        window.location.href = "/";
      }
      Swal.fire("Error", errorMessage(error), "error");
    } finally {
      dispatch(setRetrying({ id, on: false }));
      onDone?.();
    }
  };
