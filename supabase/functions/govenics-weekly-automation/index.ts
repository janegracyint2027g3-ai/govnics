// supabase/functions/govenics-weekly-automation/index.ts
// Weekly Automation (Monday 1:30 AM IST / Sunday 20:00 UTC): aggregates previous 7 IST calendar days,
// compares against prior 7 days, stores weekly_reports row, syncs Weekly_Reports, sends email summary.

import {
  CORS_HEADERS,
  finishExecutionLog,
  getIstPeriodBounds,
  getSupabaseAdmin,
  jsonResponse,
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
  const executionId = `EXEC-WEEKLY-${crypto.randomUUID()}`;
  const supabase = getSupabaseAdmin();
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const testMode = body?.testMode === true;
  const testRecipient = typeof body?.testRecipient === "string" ? body.testRecipient : undefined;
  const mode = (["full", "report_only", "email_only"].includes(body?.mode) ? body.mode : "full") as "full" | "report_only" | "email_only";
  const executionMode = testMode ? "MANUAL_TEST" : "SCHEDULED_PRODUCTION";

  try {
    const bounds = getIstPeriodBounds("weekly");
    await startExecutionLog(supabase, executionId, "GOVENICS_WEEKLY_AUTOMATION", "weekly", executionMode, bounds.label);
    const result = await runPeriodAutomation(supabase, bounds, "weekly_reports", "Weekly_Reports", {
      testMode,
      testRecipient,
      mode,
    });

    await finishExecutionLog(
      supabase,
      executionId,
      startedAtMs,
      "SUCCESS",
      result.metrics.totalLeads,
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
      await supabase.from("automation_jobs").update({ last_run_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("job_name", "GOVENICS_WEEKLY_AUTOMATION");
    }

    return jsonResponse({ success: true, executionId, ...result });
  } catch (err) {
    const msg = sanitizeError(err);
    await finishExecutionLog(supabase, executionId, startedAtMs, "FAILED", 0, 1, msg);
    return jsonResponse({ success: false, executionId, error: msg }, 500);
  }
});
