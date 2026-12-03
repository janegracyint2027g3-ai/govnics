// supabase/functions/_shared/reporting.ts
// Shared analytics & lead aggregation for Daily, Weekly, and Monthly Edge Functions.
// Excludes localhost/development traffic from production reporting.

import { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { PeriodBounds, postToGoogleSheets, sendEmailSummary } from "./common.ts";

export function isLocalhostTraffic(row: Record<string, unknown>): boolean {
  const fields = [
    row.page_path,
    row.page_url,
    row.referrer,
    row.organization,
    row.ip_address,
  ]
    .filter(Boolean)
    .map((v) => String(v).toLowerCase())
    .join(" ");

  return (
    fields.includes("localhost") ||
    fields.includes("127.0.0.1") ||
    fields.includes("0.0.0.0") ||
    fields.includes(".local")
  );
}

export interface PeriodMetrics {
  uniqueVisitors: number;
  pageViews: number;
  sessions: number;
  bounceRatePct: number;
  avgEngagementScore: number;
  inboundLeads: number;
  consultationRequests: number;
  strategySessions: number;
  chatbotLeads: number;
  courseEnquiries: number;
  partnerApps: number;
  careerApps: number;
  estimators: number;
  registrations: number;
  totalLeads: number;
  conversionRatePct: number;
  leadSources: Record<string, number>;
  topPages: Array<{ page: string; views: number }>;
}

export async function collectPeriodMetrics(
  supabase: SupabaseClient,
  startIso: string,
  endIso: string
): Promise<PeriodMetrics> {
  const [
    trafficRes,
    behavRes,
    leadsRes,
    consultRes,
    strategyRes,
    chatbotRes,
    courseRes,
    partnerRes,
    careerRes,
    estRes,
    regRes,
  ] = await Promise.all([
    supabase.from("traffic_analytics").select("visitor_id, session_id, page_path, referrer, organization, ip_address").gte("created_at", startIso).lte("created_at", endIso),
    supabase.from("behavioral_metrics").select("session_id, engagement_score, page_url, ip_address").gte("created_at", startIso).lte("created_at", endIso),
    supabase.from("leads").select("id, lead_source").gte("created_at", startIso).lte("created_at", endIso),
    supabase.from("consultation_requests").select("id", { count: "exact", head: true }).gte("created_at", startIso).lte("created_at", endIso),
    supabase.from("strategy_sessions").select("id", { count: "exact", head: true }).gte("created_at", startIso).lte("created_at", endIso),
    supabase.from("chatbot_leads").select("id", { count: "exact", head: true }).gte("created_at", startIso).lte("created_at", endIso),
    supabase.from("course_enquiries").select("id", { count: "exact", head: true }).gte("created_at", startIso).lte("created_at", endIso),
    supabase.from("partner_applications").select("id", { count: "exact", head: true }).gte("created_at", startIso).lte("created_at", endIso),
    supabase.from("career_applications").select("id", { count: "exact", head: true }).gte("created_at", startIso).lte("created_at", endIso),
    supabase.from("estimator_calculations").select("id", { count: "exact", head: true }).gte("created_at", startIso).lte("created_at", endIso),
    supabase.from("registrations").select("id", { count: "exact", head: true }).gte("created_at", startIso).lte("created_at", endIso),
  ]);

  const prodTraffic = (trafficRes.data || []).filter((r) => !isLocalhostTraffic(r));
  const prodBehav = (behavRes.data || []).filter((r) => !isLocalhostTraffic(r));

  const visitors = new Set<string>();
  const sessionCounts = new Map<string, number>();
  const pageCounts = new Map<string, number>();

  for (const row of prodTraffic) {
    if (row.visitor_id) visitors.add(String(row.visitor_id));
    if (row.session_id) {
      const sid = String(row.session_id);
      sessionCounts.set(sid, (sessionCounts.get(sid) || 0) + 1);
    }
    const page = String(row.page_path || "/");
    pageCounts.set(page, (pageCounts.get(page) || 0) + 1);
  }

  const sessions = sessionCounts.size;
  const singlePageSessions = Array.from(sessionCounts.values()).filter((c) => c === 1).length;
  const bounceRatePct = sessions > 0 ? Number(((singlePageSessions / sessions) * 100).toFixed(2)) : 0;

  const scores = prodBehav
    .map((b) => Number(b.engagement_score))
    .filter((n) => Number.isFinite(n));
  const avgEngagementScore = scores.length > 0
    ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2))
    : 0;

  const leadSources: Record<string, number> = {};
  for (const l of leadsRes.data || []) {
    const src = String(l.lead_source || "Website");
    leadSources[src] = (leadSources[src] || 0) + 1;
  }

  const inboundLeads = (leadsRes.data || []).length;
  const consultationRequests = consultRes.count || 0;
  const strategySessions = strategyRes.count || 0;
  const chatbotLeads = chatbotRes.count || 0;
  const courseEnquiries = courseRes.count || 0;
  const partnerApps = partnerRes.count || 0;
  const careerApps = careerRes.count || 0;
  const estimators = estRes.count || 0;
  const registrations = regRes.count || 0;

  const totalLeads =
    inboundLeads +
    consultationRequests +
    strategySessions +
    chatbotLeads +
    courseEnquiries +
    partnerApps +
    careerApps +
    estimators +
    registrations;

  const conversionRatePct = sessions > 0 ? Number(((totalLeads / sessions) * 100).toFixed(2)) : 0;

  const topPages = Array.from(pageCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([page, views]) => ({ page, views }));

  return {
    uniqueVisitors: visitors.size,
    pageViews: prodTraffic.length,
    sessions,
    bounceRatePct,
    avgEngagementScore,
    inboundLeads,
    consultationRequests,
    strategySessions,
    chatbotLeads,
    courseEnquiries,
    partnerApps,
    careerApps,
    estimators,
    registrations,
    totalLeads,
    conversionRatePct,
    leadSources,
    topPages,
  };
}

export interface AutomationRunOptions {
  testMode?: boolean;
  testRecipient?: string;
  mode?: "full" | "report_only" | "email_only";
}

export async function runPeriodAutomation(
  supabase: SupabaseClient,
  bounds: PeriodBounds,
  targetTable: "daily_reports" | "weekly_reports" | "monthly_reports",
  worksheetName: "Daily_Reports" | "Weekly_Reports" | "Monthly_Reports",
  options: AutomationRunOptions = {}
) {
  const isTest = options.testMode === true;
  const runMode = options.mode || "full";
  const effectiveReportId = isTest ? `TEST_${bounds.reportId}` : bounds.reportId;

  const current = await collectPeriodMetrics(supabase, bounds.currentStartIso, bounds.currentEndIso);
  const previous = await collectPeriodMetrics(supabase, bounds.prevStartIso, bounds.prevEndIso);

  const deltaVisitors = current.uniqueVisitors - previous.uniqueVisitors;
  const deltaLeads = current.totalLeads - previous.totalLeads;

  const reportPayload = {
    report_id: effectiveReportId,
    reporting_period: bounds.label,
    generated_at: new Date().toISOString(),
    test_mode: isTest,
    current,
    previous,
    comparison: {
      visitors_delta: deltaVisitors,
      leads_delta: deltaLeads,
      page_views_delta: current.pageViews - previous.pageViews,
    },
  };

  // Validate report content before persistence or email
  if (!bounds.reportId || !bounds.label || typeof current.pageViews !== "number") {
    throw new Error("Report validation failed: missing reportId, period label, or traffic metrics.");
  }

  // Idempotent upsert into existing Supabase report table (skipped in testMode / email_only to prevent duplicate production rows)
  const baseRow =
    targetTable === "daily_reports"
      ? {
          report_date: bounds.label,
          strategy_sessions: current.strategySessions,
          inbound_leads: current.inboundLeads,
          course_enquiries: current.courseEnquiries,
          audit_consultations: current.consultationRequests,
          partner_apps: current.partnerApps,
          career_apps: current.careerApps,
          estimators: current.estimators,
          registrations: current.registrations,
          total_actions: current.totalLeads,
          source_system: "supabase",
          source_worksheet: worksheetName,
          source_record_id: bounds.reportId,
          raw_payload: reportPayload,
        }
      : targetTable === "weekly_reports"
      ? {
          week_period: bounds.label,
          strategy_sessions: current.strategySessions,
          inbound_leads: current.inboundLeads,
          course_enquiries: current.courseEnquiries,
          audit_consultations: current.consultationRequests,
          partner_apps: current.partnerApps,
          career_apps: current.careerApps,
          estimators: current.estimators,
          registrations: current.registrations,
          total_form_submissions: current.totalLeads,
          source_system: "supabase",
          source_worksheet: worksheetName,
          source_record_id: bounds.reportId,
          raw_payload: reportPayload,
        }
      : {
          month_label: bounds.label,
          strategy_sessions: current.strategySessions,
          inbound_leads: current.inboundLeads,
          course_enquiries: current.courseEnquiries,
          audit_consultations: current.consultationRequests,
          partner_apps: current.partnerApps,
          career_apps: current.careerApps,
          estimators: current.estimators,
          registrations: current.registrations,
          total_form_submissions: current.totalLeads,
          source_system: "supabase",
          source_worksheet: worksheetName,
          source_record_id: bounds.reportId,
          raw_payload: reportPayload,
        };

  let sheetsRes: { ok: boolean; status: number; attempts: number; error?: string } = {
    ok: true,
    status: 200,
    attempts: 0,
  };

  if (!isTest && runMode !== "email_only") {
    const { data: existingReport } = await supabase
      .from(targetTable)
      .select("id")
      .eq("source_record_id", bounds.reportId)
      .limit(1);

    if (!existingReport || existingReport.length === 0) {
      await supabase.from(targetTable).insert(baseRow);
    }

    sheetsRes = await postToGoogleSheets(worksheetName, {
      ...baseRow,
      "Record ID": bounds.reportId,
      "Unique Visitors": current.uniqueVisitors,
      "Page Views": current.pageViews,
      Sessions: current.sessions,
      "Conversion Rate (%)": current.conversionRatePct,
    });
  }

  // Send email summary (deduplicated by reportId)
  const esc = (v: unknown) =>
    String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const fmtDelta = (n: number) =>
    `<span style="color:${n > 0 ? "#059669" : n < 0 ? "#dc2626" : "#64748b"};font-weight:600;">${n >= 0 ? "+" : ""}${n}</span>`;

  const topPagesRows = current.topPages.length
    ? current.topPages
        .slice(0, 8)
        .map(
          (p, i) => `
          <tr style="background:${i % 2 === 0 ? "#ffffff" : "#f8fafc"};">
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-family:monospace;font-size:12px;">${esc(p.page)}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;color:#1e293b;">${p.views}</td>
          </tr>`
        )
        .join("")
    : `<tr><td colspan="2" style="padding:10px 12px;color:#64748b;text-align:center;">No page views recorded in this period.</td></tr>`;

  const leadSourceEntries = Object.entries(current.leadSources);
  const leadSourceRows = leadSourceEntries.length
    ? leadSourceEntries
        .map(
          ([src, cnt], i) => `
          <tr style="background:${i % 2 === 0 ? "#ffffff" : "#f8fafc"};">
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${esc(src)}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;color:#1e293b;">${cnt}</td>
          </tr>`
        )
        .join("")
    : `<tr><td colspan="2" style="padding:10px 12px;color:#64748b;text-align:center;">No inbound leads recorded in this period.</td></tr>`;

  const syncBadge = sheetsRes.ok
    ? `<span style="background:#dcfce7;color:#166534;padding:3px 10px;border-radius:12px;font-weight:600;font-size:12px;">SYNCED (HTTP ${sheetsRes.status})</span>`
    : `<span style="background:#fee2e2;color:#991b1b;padding:3px 10px;border-radius:12px;font-weight:600;font-size:12px;">FAILED (${esc(sheetsRes.error)})</span>`;

  const htmlBody = `
  <div style="background:#f1f5f9;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a;">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
      <tr>
        <td style="background:#0f172a;padding:22px 24px;color:#ffffff;">
          <div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#93c5fd;font-weight:700;">GOVENICS GRC · AUTOMATED INTELLIGENCE</div>
          <h1 style="margin:6px 0 4px 0;font-size:20px;font-weight:700;color:#ffffff;">${esc(bounds.periodType.toUpperCase())} Analytics &amp; Lead Report</h1>
          <div style="font-size:13px;color:#cbd5e1;">Period: <strong>${esc(bounds.label)}</strong> (IST) &nbsp;|&nbsp; Report ID: <code style="color:#e2e8f0;">${esc(bounds.reportId)}</code></div>
        </td>
      </tr>

      <tr>
        <td style="padding:20px 24px 8px 24px;">
          <table width="100%" cellpadding="0" cellspacing="8" style="border-collapse:separate;border-spacing:8px 0;margin:0 -8px;">
            <tr>
              <td width="25%" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px;text-align:center;">
                <div style="font-size:11px;color:#64748b;text-transform:uppercase;">Visitors</div>
                <div style="font-size:22px;font-weight:700;color:#0f172a;margin:4px 0;">${current.uniqueVisitors}</div>
                <div style="font-size:11px;">vs prev: ${fmtDelta(deltaVisitors)}</div>
              </td>
              <td width="25%" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px;text-align:center;">
                <div style="font-size:11px;color:#64748b;text-transform:uppercase;">Page Views</div>
                <div style="font-size:22px;font-weight:700;color:#0f172a;margin:4px 0;">${current.pageViews}</div>
                <div style="font-size:11px;">vs prev: ${fmtDelta(current.pageViews - previous.pageViews)}</div>
              </td>
              <td width="25%" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px;text-align:center;">
                <div style="font-size:11px;color:#64748b;text-transform:uppercase;">Sessions</div>
                <div style="font-size:22px;font-weight:700;color:#0f172a;margin:4px 0;">${current.sessions}</div>
                <div style="font-size:11px;color:#64748b;">Bounce: ${current.bounceRatePct}%</div>
              </td>
              <td width="25%" style="background:#eef2ff;border:1px solid #c7d2fe;border-radius:8px;padding:12px;text-align:center;">
                <div style="font-size:11px;color:#4338ca;text-transform:uppercase;">Total Leads</div>
                <div style="font-size:22px;font-weight:700;color:#312e81;margin:4px 0;">${current.totalLeads}</div>
                <div style="font-size:11px;">vs prev: ${fmtDelta(deltaLeads)}</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>

      <tr>
        <td style="padding:16px 24px 8px 24px;">
          <h3 style="margin:0 0 8px 0;font-size:14px;color:#0f172a;">Lead &amp; Conversion Breakdown</h3>
          <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e2e8f0;font-size:13px;">
            <thead>
              <tr style="background:#f1f5f9;color:#475569;text-align:left;">
                <th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">Metric</th>
                <th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;">Current</th>
                <th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;">Previous</th>
              </tr>
            </thead>
            <tbody>
              <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">Inbound Leads</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;">${current.inboundLeads}</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;color:#64748b;">${previous.inboundLeads}</td></tr>
              <tr style="background:#f8fafc;"><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">Consultation Requests</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;">${current.consultationRequests}</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;color:#64748b;">${previous.consultationRequests}</td></tr>
              <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">Strategy Session Bookings</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;">${current.strategySessions}</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;color:#64748b;">${previous.strategySessions}</td></tr>
              <tr style="background:#f8fafc;"><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">Chatbot &amp; Course Enquiries</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;">${current.chatbotLeads + current.courseEnquiries}</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;color:#64748b;">${previous.chatbotLeads + previous.courseEnquiries}</td></tr>
              <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">Registrations &amp; Estimators</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;">${current.registrations + current.estimators}</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;color:#64748b;">${previous.registrations + previous.estimators}</td></tr>
              <tr style="background:#f8fafc;"><td style="padding:8px 12px;">Conversion Rate</td><td style="padding:8px 12px;text-align:right;font-weight:700;color:#4338ca;">${current.conversionRatePct}%</td><td style="padding:8px 12px;text-align:right;color:#64748b;">${previous.conversionRatePct}%</td></tr>
            </tbody>
          </table>
        </td>
      </tr>

      <tr>
        <td style="padding:16px 24px 8px 24px;">
          <h3 style="margin:0 0 8px 0;font-size:14px;color:#0f172a;">Top Performing Pages</h3>
          <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e2e8f0;font-size:13px;">
            <thead>
              <tr style="background:#f1f5f9;color:#475569;text-align:left;">
                <th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">Page Path</th>
                <th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;">Views</th>
              </tr>
            </thead>
            <tbody>${topPagesRows}</tbody>
          </table>
        </td>
      </tr>

      <tr>
        <td style="padding:16px 24px 8px 24px;">
          <h3 style="margin:0 0 8px 0;font-size:14px;color:#0f172a;">Lead Sources</h3>
          <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e2e8f0;font-size:13px;">
            <thead>
              <tr style="background:#f1f5f9;color:#475569;text-align:left;">
                <th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">Source</th>
                <th style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;">Leads</th>
              </tr>
            </thead>
            <tbody>${leadSourceRows}</tbody>
          </table>
        </td>
      </tr>

      <tr>
        <td style="padding:16px 24px 22px 24px;border-top:1px solid #e2e8f0;background:#f8fafc;font-size:12px;color:#475569;">
          Google Sheets Sync: ${syncBadge}
          <span style="float:right;color:#94a3b8;">GOVENICS GRC · Asia/Kolkata</span>
        </td>
      </tr>
    </table>
  </div>
  `;

  const emailRes = runMode === "report_only"
    ? {
        sent: false,
        skippedDuplicate: false,
        deliveryStatus: "SKIPPED_REPORT_ONLY",
        recipient: "",
        providerResponse: { skipped: true, mode: "report_only" },
      }
    : await sendEmailSummary(supabase, {
        reportId: effectiveReportId,
        reportType: `${bounds.periodType}_report`,
        reportingPeriod: bounds.label,
        subject: `GOVENICS | ${bounds.periodType.toUpperCase()} Intelligence Report | ${bounds.label}`,
        htmlBody,
        testMode: isTest,
        testRecipient: options.testRecipient,
      });

  // Record in report_generation_logs (test runs use TEST_ prefix so production rows are untouched)
  await supabase.from("report_generation_logs").upsert(
    {
      report_id: effectiveReportId,
      report_type: bounds.periodType,
      reporting_period: bounds.label,
      generation_status: "COMPLETED",
      generated_at: new Date().toISOString(),
      delivery_status: emailRes.deliveryStatus,
      error_message: emailRes.error || (sheetsRes.ok ? null : sheetsRes.error || null),
    },
    { onConflict: "report_id" }
  );

  return {
    reportId: effectiveReportId,
    period: bounds.label,
    executionMode: isTest ? "MANUAL_TEST" : "SCHEDULED_PRODUCTION",
    reportGenerationStatus: "COMPLETED",
    metrics: current,
    comparison: reportPayload.comparison,
    sheetsSync: sheetsRes,
    emailDelivery: emailRes,
  };
}
