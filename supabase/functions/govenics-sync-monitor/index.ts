// supabase/functions/govenics-sync-monitor/index.ts
// Monitors Supabase <-> Google Sheets synchronization health, pending/failed counts,
// retry queues, delays, and emits alerts on repeated failures.

import {
  CORS_HEADERS,
  getSupabaseAdmin,
  jsonResponse,
  sanitizeError,
  sendEmailSummary,
  verifyServiceAuth,
} from "../_shared/common.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  const auth = verifyServiceAuth(req);
  if (!auth.ok) return jsonResponse({ success: false, error: auth.reason }, 401);

  try {
    const supabase = getSupabaseAdmin();

    const [pendingRes, failedRes, exhaustedRes, syncedRes, lastSyncRes, retryQueueRes] = await Promise.all([
      supabase.from("sync_jobs").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("sync_jobs").select("id", { count: "exact", head: true }).eq("status", "failed"),
      supabase.from("sync_jobs").select("id", { count: "exact", head: true }).eq("status", "exhausted"),
      supabase.from("sync_jobs").select("id", { count: "exact", head: true }).eq("status", "synced"),
      supabase.from("sync_jobs").select("synced_at, created_at").eq("status", "synced").order("synced_at", { ascending: false }).limit(1),
      supabase.from("automation_retry_queue").select("id, retry_count, retry_status").in("retry_status", ["PENDING", "FAILED"]),
    ]);

    const pendingCount = pendingRes.count || 0;
    const failedCount = (failedRes.count || 0) + (exhaustedRes.count || 0);
    const syncedCount = syncedRes.count || 0;
    const lastSuccessAt = lastSyncRes.data?.[0]?.synced_at || null;
    const delayMinutes = lastSuccessAt
      ? Math.round((Date.now() - new Date(lastSuccessAt).getTime()) / 60000)
      : null;

    const repeatedFailures = (exhaustedRes.count || 0) > 0 || failedCount >= 10;
    let alertSent = false;

    if (repeatedFailures) {
      const alertId = `SYNC_ALERT_${new Date().toISOString().slice(0, 13)}`;
      const emailRes = await sendEmailSummary(supabase, {
        reportId: alertId,
        reportType: "sync_failure_alert",
        reportingPeriod: new Date().toISOString().slice(0, 10),
        subject: `GOVENICS ALERT | Synchronization Failures Detected (${failedCount} failed)`,
        htmlBody: `<p>Repeated Google Sheets synchronization failures detected: <strong>${failedCount}</strong> failed/exhausted jobs, <strong>${pendingCount}</strong> pending.</p>`,
        recipientsOverride: [Deno.env.get("GOVENICS_ALERT_RECIPIENT") || "janegracy.int2027g3@gmail.com"],
      });
      alertSent = emailRes.sent;
    }

    return jsonResponse({
      success: true,
      monitoring: {
        syncedRecords: syncedCount,
        pendingRecords: pendingCount,
        failedRecords: failedCount,
        exhaustedRecords: exhaustedRes.count || 0,
        automationRetryQueueSize: (retryQueueRes.data || []).length,
        lastSuccessfulSyncAt: lastSuccessAt,
        syncDelayMinutes: delayMinutes,
        repeatedFailureAlertTriggered: repeatedFailures,
        alertEmailSent: alertSent,
      },
    });
  } catch (err) {
    return jsonResponse({ success: false, error: sanitizeError(err) }, 500);
  }
});
