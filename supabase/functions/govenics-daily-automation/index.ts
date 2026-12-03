// supabase/functions/govenics-daily-automation/index.ts
// Daily Automation (1:00 AM IST / 19:30 UTC): aggregates previous IST day's traffic & leads,
// retries eligible sync jobs, stores daily_reports row, syncs Daily_Reports, sends email summary.

import {
  CORS_HEADERS,
  finishExecutionLog,
  getIstPeriodBounds,
  getSupabaseAdmin,
  jsonResponse,
  postToGoogleSheets,
  sanitizeError,
  startExecutionLog,
  verifyServiceAuth,
} from "../_shared/common.ts";
import { runPeriodAutomation } from "../_shared/reporting.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  const auth = verifyServiceAuth(req);
  if (!auth.ok) return jsonResponse({ success: false, error: auth.reason }, 401);

  const startedAtMs = Date.now();
  const executionId = `EXEC-DAILY-${crypto.randomUUID()}`;
  const supabase = getSupabaseAdmin();
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const testMode = body?.testMode === true;
  const testRecipient = typeof body?.testRecipient === "string" ? body.testRecipient : undefined;
  const mode = (["full", "report_only", "email_only"].includes(body?.mode) ? body.mode : "full") as "full" | "report_only" | "email_only";
  const executionMode = testMode ? "MANUAL_TEST" : "SCHEDULED_PRODUCTION";

  try {
    const bounds = getIstPeriodBounds("daily");
    await startExecutionLog(supabase, executionId, "GOVENICS_DAILY_AUTOMATION", "daily", executionMode, bounds.label);

    let retriedOk = 0;
    if (!testMode) {
      const nowIso = new Date().toISOString();
      const { data: pendingJobs } = await supabase
        .from("sync_jobs")
        .select("id, record_id, worksheet_name, payload, attempts")
        .in("status", ["pending", "failed"])
        .lt("attempts", 5)
        .lte("next_retry_at", nowIso)
        .limit(10);

      for (const job of pendingJobs || []) {
        const s = await postToGoogleSheets(job.worksheet_name, { ...(job.payload || {}), "Record ID": job.record_id });
        if (s.ok) {
          retriedOk++;
          await supabase.from("sync_jobs").update({ status: "synced", synced_at: new Date().toISOString() }).eq("id", job.id);
        }
      }
    }

    const result = await runPeriodAutomation(supabase, bounds, "daily_reports", "Daily_Reports", {
      testMode,
      testRecipient,
      mode,
    });

    await finishExecutionLog(
      supabase,
      executionId,
      startedAtMs,
      "SUCCESS",
      result.metrics.totalLeads + retriedOk,
      0,
      result.emailDelivery.error,
      {
        reportingPeriod: bounds.label,
        reportGenerationStatus: result.reportGenerationStatus,
        emailDeliveryStatus: result.emailDelivery.deliveryStatus,
        recipient: result.emailDelivery.recipient,
        providerResponse: result.emailDelivery.providerResponse,
      }
    );
    if (!testMode) {
      await supabase.from("automation_jobs").update({ last_run_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("job_name", "GOVENICS_DAILY_AUTOMATION");
    }

    return jsonResponse({ success: true, executionId, retriedSyncJobs: retriedOk, ...result });
  } catch (err) {
    const msg = sanitizeError(err);
    await finishExecutionLog(supabase, executionId, startedAtMs, "FAILED", 0, 1, msg);
    return jsonResponse({ success: false, executionId, error: msg }, 500);
  }
});
