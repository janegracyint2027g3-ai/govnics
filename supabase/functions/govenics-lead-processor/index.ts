// supabase/functions/govenics-lead-processor/index.ts
// Validates, normalizes, scores, deduplicates, and categorizes incoming leads in Supabase.

import {
  CORS_HEADERS,
  getSupabaseAdmin,
  jsonResponse,
  sanitizeError,
  verifyServiceAuth,
} from "../_shared/common.ts";

function computeLeadScore(lead: Record<string, unknown>): number {
  let score = 20;
  if (lead.email && !String(lead.email).endsWith("@gmail.com")) score += 20;
  if (lead.phone) score += 15;
  if (lead.company) score += 15;
  if (lead.requirement || lead.advisory_scope) score += 15;
  if (["Large (1000+)", "Enterprise", "Mid-Market"].includes(String(lead.company_size || ""))) score += 15;
  return Math.min(score, 100);
}

function categorizeLead(lead: Record<string, unknown>): string {
  const src = String(lead.lead_source || "").toLowerCase();
  if (src.includes("audit") || src.includes("consult")) return "Advisory / Audit";
  if (src.includes("strategy")) return "Strategy Session";
  if (src.includes("chatbot")) return "Chatbot Enquiry";
  if (src.includes("linkedin") || src.includes("youtube") || src.includes("google")) return "Campaign Lead";
  return "Inbound Website Lead";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  const auth = verifyServiceAuth(req);
  if (!auth.ok) return jsonResponse({ success: false, error: auth.reason }, 401);

  try {
    const supabase = getSupabaseAdmin();
    const body = await req.json().catch(() => ({}));

    const email = String(body.email || "").trim().toLowerCase();
    const fullName = String(body.full_name || body.fullName || "").trim();
    if (!email && !body.phone) {
      return jsonResponse({ success: false, error: "Validation failed: email or phone is required." }, 400);
    }

    // Duplicate detection within last 24 hours by normalized email
    if (email) {
      const since24h = new Date(Date.now() - 86400_000).toISOString();
      const { data: dupes } = await supabase
        .from("leads")
        .select("id, email, status, created_at")
        .ilike("email", email)
        .gte("created_at", since24h)
        .limit(1);

      if (dupes && dupes.length > 0 && !body.allowDuplicate) {
        return jsonResponse({
          success: true,
          duplicate: true,
          existingLeadId: dupes[0].id,
          message: "Duplicate lead submission detected within 24h; original record preserved.",
        });
      }
    }

    const score = computeLeadScore(body);
    const category = categorizeLead(body);
    const recordId = body.source_record_id || `LEAD-${crypto.randomUUID()}`;

    const normalizedRow = {
      full_name: fullName || "Unknown",
      email,
      phone: body.phone ? String(body.phone).trim() : null,
      company: body.company ? String(body.company).trim() : null,
      designation: body.designation ? String(body.designation).trim() : null,
      industry: body.industry ? String(body.industry).trim() : null,
      company_size: body.company_size || body.companySize || null,
      requirement: body.requirement || null,
      advisory_scope: body.advisory_scope || body.advisoryScope || null,
      lead_source: body.lead_source || body.leadSource || "Website",
      source_page: body.source_page || body.sourcePage || null,
      status: score >= 70 ? "Qualified - High Priority" : "Processed",
      source_system: "supabase",
      source_worksheet: "Inbound_Leads",
      source_record_id: recordId,
      source_timestamp: body.timestamp || new Date().toISOString(),
      raw_payload: { ...body, lead_score: score, lead_category: category },
    };

    const { data: inserted, error: insertErr } = await supabase
      .from("leads")
      .insert(normalizedRow)
      .select("id, status, lead_source")
      .single();

    if (insertErr) {
      return jsonResponse({ success: false, error: sanitizeError(insertErr) }, 500);
    }

    return jsonResponse({
      success: true,
      duplicate: false,
      leadId: inserted.id,
      leadCategory: category,
      leadScore: score,
      status: inserted.status,
    }, 201);
  } catch (err) {
    return jsonResponse({ success: false, error: sanitizeError(err) }, 500);
  }
});
