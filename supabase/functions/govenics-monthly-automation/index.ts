// supabase/functions/govenics-monthly-automation/index.ts
// Monthly Automation (1st day of month 2:00 AM IST / 20:30 UTC):
// Guards on Asia/Kolkata day-of-month == 1 (unless force=true) so all month lengths (28/29/30/31) work reliably.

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

  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const testMode = body?.testMode === true;
  const force = body?.force === true || testMode;
  const testRecipient = typeof body?.testRecipient === "string" ? body.testRecipient : undefined;
  const mode = (["full", "report_only", "email_only"].includes(body?.mode) ? body.mode : "full") as "full" | "report_only" | "email_only";
  const executionMode = testMode ? "MANUAL_TEST" : body?.force === true ? "MANUAL_FORCE" : "SCHEDULED_PRODUCTION";

  const startedAtMs = Date.now();
  const executionId = `EXEC-MONTHLY-${crypto.randomUUID()}`;
  const supabase = getSupabaseAdmin();

  try {
    const bounds = getIstPeriodBounds("monthly");

    if (!force && bounds.istDayOfMonth !== 1) {
      await startExecutionLog(supabase, executionId, "GOVENICS_MONTHLY_AUTOMATION", "monthly", executionMode, bounds.label);
      await finishExecutionLog(
        supabase,
        executionId,
        startedAtMs,
        "SKIPPED",
        0,
        0,
        `Skipped: IST day of month is ${bounds.istDayOfMonth} (not 1).`,
        { reportingPeriod: bounds.label, reportGenerationStatus: "SKIPPED", emailDeliveryStatus: "SKIPPED" }
      );
      return jsonResponse({
        success: true,
        skipped: true,
        istDayOfMonth: bounds.istDayOfMonth,
        executionMode,
        message: "Monthly automation only executes on day 1 in Asia/Kolkata unless testMode=true or force=true.",
      });
    }

    await startExecutionLog(supabase, executionId, "GOVENICS_MONTHLY_AUTOMATION", "monthly", executionMode, bounds.label);
    const result = await runPeriodAutomation(supabase, bounds, "monthly_reports", "Monthly_Reports", {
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
      await supabase.from("automation_jobs").update({ last_run_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("job_name", "GOVENICS_MONTHLY_AUTOMATION");
    }

    return jsonResponse({ success: true, executionId, ...result });
  } catch (err) {
    const msg = sanitizeError(err);
    await finishExecutionLog(supabase, executionId, startedAtMs, "FAILED", 0, 1, msg);
    return jsonResponse({ success: false, executionId, error: msg }, 500);
  }
});
