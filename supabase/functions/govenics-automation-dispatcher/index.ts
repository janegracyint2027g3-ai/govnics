// supabase/functions/govenics-automation-dispatcher/index.ts
// Central Automation Dispatcher: validates automation_type (daily | weekly | monthly),
// checks job enabled state, prevents overlapping RUNNING executions, invokes target Edge Function,
// and records retry queue entries on failure.

import {
  CORS_HEADERS,
  getSupabaseAdmin,
  jsonResponse,
  sanitizeError,
  verifyServiceAuth,
} from "../_shared/common.ts";

const JOB_MAP: Record<string, { jobName: string; fnName: string }> = {
  daily: { jobName: "GOVENICS_DAILY_AUTOMATION", fnName: "govenics-daily-automation" },
  weekly: { jobName: "GOVENICS_WEEKLY_AUTOMATION", fnName: "govenics-weekly-automation" },
  monthly: { jobName: "GOVENICS_MONTHLY_AUTOMATION", fnName: "govenics-monthly-automation" },
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  const auth = verifyServiceAuth(req);
  if (!auth.ok) return jsonResponse({ success: false, error: auth.reason }, 401);

  const supabase = getSupabaseAdmin();
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const automationType = String(body.automation_type || body.automationType || "").toLowerCase();

  if (!JOB_MAP[automationType]) {
    return jsonResponse({ success: false, error: "Invalid automation_type. Must be daily, weekly, or monthly." }, 400);
  }

  const { jobName, fnName } = JOB_MAP[automationType];
  const executionId = `DISP-${automationType.toUpperCase()}-${crypto.randomUUID()}`;

  try {
    // 1. Check job enabled status
    const { data: jobRow } = await supabase
      .from("automation_jobs")
      .select("is_enabled")
      .eq("job_name", jobName)
      .maybeSingle();

    if (jobRow && jobRow.is_enabled === false && body.force !== true) {
      return jsonResponse({ success: true, skipped: true, reason: `Job ${jobName} is disabled.` });
    }

    // 2. Prevent overlapping RUNNING executions in the last 15 minutes
    const cutoff = new Date(Date.now() - 15 * 60_000).toISOString();
    const { data: running } = await supabase
      .from("automation_execution_logs")
      .select("execution_id")
      .eq("job_name", jobName)
      .eq("execution_status", "RUNNING")
      .gte("started_at", cutoff)
      .limit(1);

    if (running && running.length > 0 && body.force !== true) {
      return jsonResponse({
        success: false,
        overlapPrevented: true,
        runningExecutionId: running[0].execution_id,
        message: `Overlapping ${jobName} execution already in progress.`,
      }, 409);
    }

    // 3. Dispatch to target Edge Function
    const baseUrl = (Deno.env.get("SUPABASE_URL") || Deno.env.get("Project_URL") || "").replace(/\/$/, "");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("Secret_key") || "";

    const resp = await fetch(`${baseUrl}/functions/v1/${fnName}`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        force: body.force === true,
        testMode: body.testMode === true,
        testRecipient: body.testRecipient,
        mode: body.mode || "full",
        dispatchedBy: executionId,
      }),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || data.success === false) {
      const errMsg = data.error || `Downstream ${fnName} returned HTTP ${resp.status}`;
      await supabase.from("automation_retry_queue").insert({
        execution_id: executionId,
        job_name: jobName,
        retry_count: 0,
        next_retry_at: new Date(Date.now() + 60_000).toISOString(),
        retry_status: "PENDING",
        last_error: errMsg,
      });
      return jsonResponse({ success: false, executionId, jobName, error: errMsg, downstream: data }, 502);
    }

    return jsonResponse({ success: true, executionId, jobName, downstream: data });
  } catch (err) {
    const msg = sanitizeError(err);
    await supabase.from("automation_retry_queue").insert({
      execution_id: executionId,
      job_name: jobName,
      retry_count: 0,
      next_retry_at: new Date(Date.now() + 60_000).toISOString(),
      retry_status: "PENDING",
      last_error: msg,
    });
    return jsonResponse({ success: false, executionId, jobName, error: msg }, 500);
  }
});
