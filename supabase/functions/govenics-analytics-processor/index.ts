// supabase/functions/govenics-analytics-processor/index.ts
// Processes single or batch traffic/engagement/conversion events,
// prevents duplicate event insertion, and excludes localhost/dev traffic from production reporting.

import {
  CORS_HEADERS,
  getSupabaseAdmin,
  jsonResponse,
  sanitizeError,
  verifyServiceAuth,
} from "../_shared/common.ts";
import { isLocalhostTraffic } from "../_shared/reporting.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  const auth = verifyServiceAuth(req);
  if (!auth.ok) return jsonResponse({ success: false, error: auth.reason }, 401);

  try {
    const supabase = getSupabaseAdmin();
    const body = await req.json().catch(() => ({}));
    const events: Record<string, unknown>[] = Array.isArray(body.events) ? body.events : [body];

    let insertedTraffic = 0;
    let insertedBehavioral = 0;
    let skippedLocalhost = 0;
    let skippedDuplicate = 0;

    for (const ev of events) {
      if (isLocalhostTraffic(ev)) {
        skippedLocalhost++;
        continue;
      }

      const eventType = String(ev.eventType || ev.event_type || "pageview").toLowerCase();
      const eventId = String(ev.source_record_id || ev.eventId || `${ev.sessionId || "anon"}-${eventType}-${ev.pagePath || "/"}-${ev.timestamp || ""}`);

      if (eventType === "engagement" || eventType === "behavior" || eventType === "conversion") {
        const { error } = await supabase.from("behavioral_metrics").insert({
          session_id: ev.sessionId || null,
          visitor_id: ev.visitorId || null,
          page_url: ev.pageUrl || null,
          page_path: ev.pagePath || "/",
          category: ev.category || eventType,
          action: ev.action || eventType,
          metric_name: ev.metricName || eventType,
          metric_value: ev.metricValue ? String(ev.metricValue) : null,
          engagement_score: Number.isFinite(Number(ev.engagementScore)) ? Number(ev.engagementScore) : null,
          source_system: "supabase",
          source_worksheet: "Behavior_Metrics",
          source_record_id: eventId,
          source_timestamp: ev.timestamp || new Date().toISOString(),
          raw_payload: ev,
        });
        if (error?.code === "23505") skippedDuplicate++;
        else if (!error) insertedBehavioral++;
      } else {
        const { error } = await supabase.from("traffic_analytics").insert({
          session_id: ev.sessionId || null,
          visitor_id: ev.visitorId || null,
          page_path: ev.pagePath || "/",
          page_title: ev.pageTitle || null,
          referrer: ev.referrer || null,
          traffic_source: ev.trafficSource || "Direct",
          utm_source: ev.utmSource || null,
          utm_medium: ev.utmMedium || null,
          utm_campaign: ev.utmCampaign || null,
          source_system: "supabase",
          source_worksheet: "Traffic_Analytics",
          source_record_id: eventId,
          source_timestamp: ev.timestamp || new Date().toISOString(),
          raw_payload: ev,
        });
        if (error?.code === "23505") skippedDuplicate++;
        else if (!error) insertedTraffic++;
      }
    }

    return jsonResponse({
      success: true,
      received: events.length,
      insertedTraffic,
      insertedBehavioral,
      skippedLocalhost,
      skippedDuplicate,
    });
  } catch (err) {
    return jsonResponse({ success: false, error: sanitizeError(err) }, 500);
  }
});
