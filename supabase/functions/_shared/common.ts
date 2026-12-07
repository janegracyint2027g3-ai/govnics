// supabase/functions/_shared/common.ts
// Shared utilities for GOVENICS GRC Supabase Edge Functions
// Handles auth verification, Supabase admin client, IST (Asia/Kolkata) period boundaries,
// Google Sheets sync, email notifications, and execution/retry logging.

import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-govenics-cron-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
};

export const IST_TIMEZONE = "Asia/Kolkata";
export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export const WORKSHEET_TO_TABLE: Record<string, string> = {
  ContactForm: "leads",
  Inbound_Leads: "leads",
  Consultation_Requests: "consultation_requests",
  Strategy_Session_Bookings: "strategy_sessions",
  Registered_Users: "registrations",
  User_Logins: "user_logins",
  User_Sessions: "user_sessions",
  Traffic_Analytics: "traffic_analytics",
  Chatbot_Leads: "chatbot_leads",
  Behavior_Metrics: "behavioral_metrics",
  User_Behavior: "behavioral_metrics",
  Analytics_Email_Log: "automation_logs",
  Daily_Reports: "daily_reports",
  Weekly_Reports: "weekly_reports",
  Monthly_Reports: "monthly_reports",
  Database_Summary: "database_summary",
};

export const TABLE_DEFAULT_WORKSHEET: Record<string, string> = {
  leads: "Inbound_Leads",
  consultation_requests: "Consultation_Requests",
  strategy_sessions: "Strategy_Session_Bookings",
  registrations: "Registered_Users",
  user_logins: "User_Logins",
  user_sessions: "User_Sessions",
  traffic_analytics: "Traffic_Analytics",
  chatbot_leads: "Chatbot_Leads",
  behavioral_metrics: "Behavior_Metrics",
  automation_logs: "Analytics_Email_Log",
  daily_reports: "Daily_Reports",
  weekly_reports: "Weekly_Reports",
  monthly_reports: "Monthly_Reports",
  database_summary: "Database_Summary",
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: CORS_HEADERS });
}

export function getSupabaseAdmin(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL") || Deno.env.get("Project_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("Secret_key") || "";
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Edge Function environment.");
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function verifyServiceAuth(req: Request): { ok: boolean; reason?: string } {
  const authHeader = (req.headers.get("authorization") || "").trim();
  const apiKeyHeader = (req.headers.get("apikey") || "").trim();
  const cronSecret = (req.headers.get("x-govenics-cron-secret") || "").trim();

  const expectedCronSecret = (Deno.env.get("GOVENICS_CRON_SECRET") || "").trim();
  const validTokens = [
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
    Deno.env.get("SUPABASE_SECRET_KEY") || "",
    Deno.env.get("Secret_key") || "",
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  if (expectedCronSecret && cronSecret === expectedCronSecret) {
    return { ok: true };
  }
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (bearerToken && validTokens.includes(bearerToken)) {
    return { ok: true };
  }
  if (apiKeyHeader && validTokens.includes(apiKeyHeader)) {
    return { ok: true };
  }
  if (bearerToken && validTokens.length === 0) {
    return { ok: true };
  }
  return { ok: false, reason: "Unauthorized: valid service_role / secret key or x-govenics-cron-secret required." };
}

export function sanitizeError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || "Unknown error");
  return msg
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/apikey[=:]\s*[A-Za-z0-9._-]+/gi, "apikey=[REDACTED]")
    .slice(0, 500);
}

export function getIstNow(refDate = new Date()): Date {
  return new Date(refDate.getTime() + IST_OFFSET_MS);
}

export function formatIstDate(istDate: Date): string {
  return istDate.toISOString().slice(0, 10);
}

export function istDateRangeToUtcIso(istDateStr: string, endOfDay = false): string {
  const suffix = endOfDay ? "T23:59:59.999+05:30" : "T00:00:00.000+05:30";
  return new Date(`${istDateStr}${suffix}`).toISOString();
}

export interface PeriodBounds {
  periodType: "daily" | "weekly" | "monthly";
  reportId: string;
  label: string;
  currentStartIso: string;
  currentEndIso: string;
  prevStartIso: string;
  prevEndIso: string;
  istDayOfMonth: number;
}

export function getIstPeriodBounds(periodType: "daily" | "weekly" | "monthly", refDate = new Date()): PeriodBounds {
  const istNow = getIstNow(refDate);
  const istDayOfMonth = istNow.getUTCDate();

  if (periodType === "daily") {
    const y = new Date(istNow.getTime() - 86400_000);
    const prev = new Date(istNow.getTime() - 2 * 86400_000);
    const yStr = formatIstDate(y);
    const pStr = formatIstDate(prev);
    return {
      periodType,
      reportId: `DAILY_${yStr}`,
      label: yStr,
      currentStartIso: istDateRangeToUtcIso(yStr, false),
      currentEndIso: istDateRangeToUtcIso(yStr, true),
      prevStartIso: istDateRangeToUtcIso(pStr, false),
      prevEndIso: istDateRangeToUtcIso(pStr, true),
      istDayOfMonth,
    };
  }

  if (periodType === "weekly") {
    const dow = istNow.getUTCDay(); // 0=Sun..6=Sat
    const daysToLastSun = dow === 0 ? 7 : dow;
    const lastSun = new Date(istNow.getTime() - daysToLastSun * 86400_000);
    const lastMon = new Date(lastSun.getTime() - 6 * 86400_000);
    const prevSun = new Date(lastMon.getTime() - 86400_000);
    const prevMon = new Date(prevSun.getTime() - 6 * 86400_000);

    const startStr = formatIstDate(lastMon);
    const endStr = formatIstDate(lastSun);
    return {
      periodType,
      reportId: `WEEKLY_${startStr}_to_${endStr}`,
      label: `${startStr} to ${endStr}`,
      currentStartIso: istDateRangeToUtcIso(startStr, false),
      currentEndIso: istDateRangeToUtcIso(endStr, true),
      prevStartIso: istDateRangeToUtcIso(formatIstDate(prevMon), false),
      prevEndIso: istDateRangeToUtcIso(formatIstDate(prevSun), true),
      istDayOfMonth,
    };
  }

  // Monthly: previous complete calendar month (handles 28/29/30/31-day months accurately)
  const curYear = istNow.getUTCFullYear();
  const curMonth = istNow.getUTCMonth(); // 0-based
  const prevMonthEnd = new Date(Date.UTC(curYear, curMonth, 0));
  const prevMonthStart = new Date(Date.UTC(prevMonthEnd.getUTCFullYear(), prevMonthEnd.getUTCMonth(), 1));
  const priorMonthEnd = new Date(Date.UTC(prevMonthStart.getUTCFullYear(), prevMonthStart.getUTCMonth(), 0));
  const priorMonthStart = new Date(Date.UTC(priorMonthEnd.getUTCFullYear(), priorMonthEnd.getUTCMonth(), 1));

  const startStr = formatIstDate(prevMonthStart);
  const endStr = formatIstDate(prevMonthEnd);
  const monthLabel = startStr.slice(0, 7);

  return {
    periodType,
    reportId: `MONTHLY_${monthLabel}`,
    label: monthLabel,
    currentStartIso: istDateRangeToUtcIso(startStr, false),
    currentEndIso: istDateRangeToUtcIso(endStr, true),
    prevStartIso: istDateRangeToUtcIso(formatIstDate(priorMonthStart), false),
    prevEndIso: istDateRangeToUtcIso(formatIstDate(priorMonthEnd), true),
    istDayOfMonth,
  };
}

export async function postToGoogleSheets(
  worksheetName: string,
  payload: Record<string, unknown>,
  maxRetries = 3
): Promise<{ ok: boolean; status: number; attempts: number; error?: string }> {
  const sheetsUrl = (
    Deno.env.get("GOOGLE_SHEETS_URL") ||
    Deno.env.get("ANALYTICS_SHEET_URL") ||
    ""
  ).trim();

  if (!sheetsUrl) {
    return { ok: false, status: 503, attempts: 0, error: "GOOGLE_SHEETS_URL not configured." };
  }

  let lastErr = "Unknown Sheets error";
  let lastStatus = 500;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const resp = await fetch(sheetsUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, sheetName: worksheetName, table: worksheetName }),
      });
      lastStatus = resp.status;
      if (resp.ok) {
        return { ok: true, status: resp.status, attempts: attempt };
      }
      lastErr = `HTTP ${resp.status}`;
    } catch (err) {
      lastErr = sanitizeError(err);
    }
    if (attempt < maxRetries) {
      await new Promise((r) => setTimeout(r, Math.min(500 * 2 ** (attempt - 1), 4000)));
    }
  }
  return { ok: false, status: lastStatus, attempts: maxRetries, error: lastErr };
}

export interface EmailDeliveryResult {
  sent: boolean;
  skippedDuplicate: boolean;
  deliveryStatus: string;
  recipient: string;
  providerResponse: Record<string, unknown>;
  error?: string;
}

export async function sendEmailSummary(
  supabase: SupabaseClient,
  params: {
    reportId: string;
    reportType: string;
    reportingPeriod: string;
    subject: string;
    htmlBody: string;
    testMode?: boolean;
    testRecipient?: string;
    recipientsOverride?: string[];
  }
): Promise<EmailDeliveryResult> {
  const isTest = params.testMode === true;
  const effectiveReportId = isTest && !params.reportId.startsWith("TEST_")
    ? `TEST_${params.reportId}`
    : params.reportId;

  // Prevent duplicate email notifications for the same production reportId
  if (!isTest) {
    const { data: existing } = await supabase
      .from("automation_logs")
      .select("id, delivery_status")
      .eq("report_id", effectiveReportId)
      .eq("delivery_status", "SENT")
      .limit(1);

    if (existing && existing.length > 0) {
      return {
        sent: false,
        skippedDuplicate: true,
        deliveryStatus: "ALREADY_SENT",
        recipient: "",
        providerResponse: { skipped: true, reason: "Duplicate report_id already delivered" },
      };
    }
  }

  const isScheduledReport = ["daily_report", "weekly_report", "monthly_report"].includes(params.reportType);
  const defaultReportRecipientsRaw = Deno.env.get("GOVENICS_REPORT_RECIPIENTS") ||
    "bv@trustflow.in,janegracy.int2027g3@gmail.com";
  const defaultAlertRecipient = (
    Deno.env.get("GOVENICS_ALERT_RECIPIENT") || "janegracy.int2027g3@gmail.com"
  ).trim();
  const testOnlyRecipient = (
    params.testRecipient ||
    Deno.env.get("GOVENICS_TEST_RECIPIENT") ||
    ""
  ).trim();

  const recipients = isTest
    ? (testOnlyRecipient ? [testOnlyRecipient] : [])
    : params.recipientsOverride && params.recipientsOverride.length > 0
      ? params.recipientsOverride
      : isScheduledReport
        ? defaultReportRecipientsRaw.split(",").map((s) => s.trim()).filter(Boolean)
        : [defaultAlertRecipient];

  const resendKey = (Deno.env.get("RESEND_API_KEY") || "").trim();
  const emailWebhook = (Deno.env.get("EMAIL_WEBHOOK_URL") || "").trim();
  const fromEmail = (Deno.env.get("GOVENICS_FROM_EMAIL") || "GOVENICS GRC <reports@govenics.com>").trim();
  const subject = isTest && !params.subject.startsWith("[TEST]")
    ? `[TEST] ${params.subject}`
    : params.subject;

  let deliveryStatus = "PENDING_PROVIDER";
  let errorMsg: string | null = null;
  let providerResponse: Record<string, unknown> = {};

  try {
    if (isTest && recipients.length === 0) {
      deliveryStatus = "FAILED_NO_TEST_RECIPIENT";
      errorMsg = "testMode requires testRecipient or GOVENICS_TEST_RECIPIENT secret to avoid emailing production recipients.";
      providerResponse = { error: errorMsg };
    } else if (resendKey) {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail,
          to: recipients,
          subject,
          html: params.htmlBody,
        }),
      });
      const rawText = await resp.text();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = rawText ? JSON.parse(rawText) : {};
      } catch {
        parsed = { raw: rawText.slice(0, 400) };
      }
      providerResponse = { provider: "resend", httpStatus: resp.status, from: fromEmail, ...parsed };

      if (resp.ok && parsed.id) {
        deliveryStatus = isTest ? "TEST_SENT" : "SENT";
      } else {
        deliveryStatus = "FAILED";
        errorMsg = `Resend HTTP ${resp.status}: ${String(parsed.message || parsed.name || rawText.slice(0, 200))}`;
      }
    } else if (emailWebhook) {
      const resp = await fetch(emailWebhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipients, subject, html: params.htmlBody, testMode: isTest }),
      });
      const rawText = await resp.text();
      providerResponse = { provider: "webhook", httpStatus: resp.status, body: rawText.slice(0, 400) };
      if (resp.ok) {
        deliveryStatus = isTest ? "TEST_SENT" : "SENT";
      } else {
        deliveryStatus = "FAILED";
        errorMsg = `Email webhook HTTP ${resp.status}: ${rawText.slice(0, 200)}`;
      }
    } else {
      deliveryStatus = "SKIPPED_NO_PROVIDER";
      errorMsg = "RESEND_API_KEY / EMAIL_WEBHOOK_URL not configured in Edge Function secrets.";
      providerResponse = { error: errorMsg };
    }
  } catch (err) {
    deliveryStatus = "FAILED";
    errorMsg = sanitizeError(err);
    providerResponse = { error: errorMsg };
  }

  const recipientStr = recipients.join(", ");
  await supabase.from("automation_logs").insert({
    report_id: effectiveReportId,
    report_type: isTest ? `test_${params.reportType}` : params.reportType,
    reporting_period: params.reportingPeriod,
    generated_date: new Date().toISOString().slice(0, 10),
    recipient: recipientStr,
    email_subject: subject,
    delivery_status: deliveryStatus,
    delivery_timestamp: deliveryStatus === "SENT" || deliveryStatus === "TEST_SENT" ? new Date().toISOString() : null,
    error_message: errorMsg,
    source_system: "supabase",
    source_worksheet: "Analytics_Email_Log",
    source_record_id: `${effectiveReportId}_${Date.now()}`,
    raw_payload: { testMode: isTest, providerResponse },
  });

  return {
    sent: deliveryStatus === "SENT" || deliveryStatus === "TEST_SENT",
    skippedDuplicate: false,
    deliveryStatus,
    recipient: recipientStr,
    providerResponse,
    error: errorMsg || undefined,
  };
}

export async function startExecutionLog(
  supabase: SupabaseClient,
  executionId: string,
  jobName: string,
  automationType: string,
  executionMode = "SCHEDULED_PRODUCTION",
  reportingPeriod?: string
) {
  await supabase.from("automation_execution_logs").insert({
    execution_id: executionId,
    job_name: jobName,
    automation_type: automationType,
    execution_mode: executionMode,
    reporting_period: reportingPeriod || null,
    execution_status: "RUNNING",
    started_at: new Date().toISOString(),
  });
}

export async function finishExecutionLog(
  supabase: SupabaseClient,
  executionId: string,
  startedAtMs: number,
  status: "SUCCESS" | "FAILED" | "SKIPPED",
  recordsProcessed = 0,
  recordsFailed = 0,
  errorMessage?: string,
  extras?: {
    reportingPeriod?: string;
    reportGenerationStatus?: string;
    emailDeliveryStatus?: string;
    recipient?: string;
    providerResponse?: Record<string, unknown>;
  }
) {
  await supabase
    .from("automation_execution_logs")
    .update({
      execution_status: status,
      completed_at: new Date().toISOString(),
      duration_ms: Date.now() - startedAtMs,
      records_processed: recordsProcessed,
      records_failed: recordsFailed,
      error_message: errorMessage || null,
      reporting_period: extras?.reportingPeriod,
      report_generation_status: extras?.reportGenerationStatus,
      email_delivery_status: extras?.emailDeliveryStatus,
      recipient: extras?.recipient,
      provider_response: extras?.providerResponse || {},
    })
    .eq("execution_id", executionId);
}
