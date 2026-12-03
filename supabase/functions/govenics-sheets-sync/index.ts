// supabase/functions/govenics-sheets-sync/index.ts
// Synchronizes Supabase records & pending sync_jobs into Google Sheets (GOVENICS_TRAFFIC_PROFILE)
// Preserves unique record IDs, prevents duplicates, and handles bounded retries.

import {
  CORS_HEADERS,
  getSupabaseAdmin,
  jsonResponse,
  postToGoogleSheets,
  sanitizeError,
  TABLE_DEFAULT_WORKSHEET,
  verifyServiceAuth,
  WORKSHEET_TO_TABLE,
} from "../_shared/common.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  const auth = verifyServiceAuth(req);
  if (!auth.ok) return jsonResponse({ success: false, error: auth.reason }, 401);

  try {
    const supabase = getSupabaseAdmin();
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};

    // Mode 1: Direct single/batch records payload
    if (Array.isArray(body.records) && body.records.length > 0) {
      const targetWs = body.worksheetName || TABLE_DEFAULT_WORKSHEET[body.table] || "Inbound_Leads";
      const targetTable = WORKSHEET_TO_TABLE[targetWs] || body.table || "leads";
      const results = [];

      for (const rec of body.records) {
        const recordId = rec.source_record_id || rec.id;
        if (!recordId) {
          results.push({ ok: false, error: "Missing unique record ID" });
          continue;
        }
        const sheetsRes = await postToGoogleSheets(targetWs, {
          ...rec,
          "Record ID": recordId,
          source_record_id: recordId,
          "Sync Source": "supabase",
        });
        await supabase.from("sync_jobs").upsert(
          {
            record_id: recordId,
            supabase_table: targetTable,
            worksheet_name: targetWs,
            operation: "upsert",
            payload: rec,
            status: sheetsRes.ok ? "synced" : "failed",
            attempts: sheetsRes.attempts || 1,
            last_error: sheetsRes.error || null,
            synced_at: sheetsRes.ok ? new Date().toISOString() : null,
          },
          { onConflict: "supabase_table,record_id,worksheet_name" }
        );
        results.push({ recordId, worksheet: targetWs, ...sheetsRes });
      }
      return jsonResponse({ success: true, mode: "direct", processed: results.length, results });
    }

    // Mode 2: Process pending / retryable sync_jobs from outbox
    const limit = Math.min(Number(body.limit || 25), 100);
    const nowIso = new Date().toISOString();

    const { data: pendingJobs, error: fetchErr } = await supabase
      .from("sync_jobs")
      .select("*")
      .in("status", ["pending", "failed"])
      .lt("attempts", 5)
      .lte("next_retry_at", nowIso)
      .order("created_at", { ascending: true })
      .limit(limit);

    if (fetchErr) {
      return jsonResponse({ success: false, error: sanitizeError(fetchErr) }, 500);
    }

    let syncedCount = 0;
    let failedCount = 0;
    const jobResults = [];

    for (const job of pendingJobs || []) {
      const sheetsRes = await postToGoogleSheets(job.worksheet_name, {
        ...(job.payload || {}),
        "Record ID": job.record_id,
        source_record_id: job.record_id,
      });

      const nextAttempts = (job.attempts || 0) + 1;
      const backoffSec = Math.min(30 * 2 ** nextAttempts, 3600);
      const nextRetry = new Date(Date.now() + backoffSec * 1000).toISOString();

      await supabase
        .from("sync_jobs")
        .update({
          status: sheetsRes.ok ? "synced" : nextAttempts >= (job.max_attempts || 5) ? "exhausted" : "failed",
          attempts: nextAttempts,
          next_retry_at: nextRetry,
          last_error: sheetsRes.ok ? null : sheetsRes.error || "Sync failed",
          synced_at: sheetsRes.ok ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", job.id);

      if (sheetsRes.ok) syncedCount++;
      else failedCount++;

      jobResults.push({ id: job.id, record_id: job.record_id, worksheet: job.worksheet_name, ok: sheetsRes.ok });
    }

    return jsonResponse({
      success: true,
      mode: "outbox",
      scanned: (pendingJobs || []).length,
      synced: syncedCount,
      failed: failedCount,
      results: jobResults,
    });
  } catch (err) {
    return jsonResponse({ success: false, error: sanitizeError(err) }, 500);
  }
});
