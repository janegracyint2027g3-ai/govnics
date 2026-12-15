// supabase/functions/jira-compliance-engine/index.ts
// Secure Automated Compliance Schedule & Jira Task Creation Engine (Project GV)
// Stores credentials exclusively in Supabase Edge Function Secrets.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { CORS_HEADERS, jsonResponse, getSupabaseAdmin } from "../_shared/common.ts";

function getJiraEnv() {
  const baseUrl = (Deno.env.get("JIRA_BASE_URL") || "").trim().replace(/\/$/, "");
  const projectKey = (Deno.env.get("JIRA_PROJECT_KEY") || "GV").trim();
  const email = (Deno.env.get("JIRA_EMAIL") || "").trim();
  const apiToken = (Deno.env.get("JIRA_API_TOKEN") || "").trim();
  if (!baseUrl || !projectKey || !email || !apiToken) {
    throw new Error("Missing Jira Edge Function Secrets (JIRA_BASE_URL, JIRA_PROJECT_KEY, JIRA_EMAIL, JIRA_API_TOKEN).");
  }
  const authHeader = `Basic ${btoa(`${email}:${apiToken}`)}`;
  return { baseUrl, projectKey, email, authHeader };
}

async function jiraFetchWithRetry(url: string, init: RequestInit, retries = 2): Promise<Response> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(12000) });
      if (res.status === 429 || (res.status >= 500 && attempt < retries)) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Jira network request failed");
}

function makeAdf(lines: string[]) {
  return {
    type: "doc",
    version: 1,
    content: lines
      .filter(Boolean)
      .map((line) => ({
        type: "paragraph",
        content: [{ type: "text", text: line }],
      })),
  };
}

function safeLabel(raw: string): string {
  return String(raw || "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 120);
}

function mapPriorityToJira(p = "Medium"): string {
  const s = p.toLowerCase();
  if (s === "critical") return "Highest";
  if (s === "high") return "High";
  if (s === "low") return "Low";
  return "Medium";
}

async function resolveReporterAccountId(baseUrl: string, authHeader: string): Promise<string | null> {
  try {
    const res = await jiraFetchWithRetry(`${baseUrl}/rest/api/3/myself`, {
      headers: { Authorization: authHeader, Accept: "application/json" },
    });
    if (!res.ok) return null;
    const me = await res.json();
    return me?.accountId || null;
  } catch {
    return null;
  }
}

async function resolveOrgAssigneeAccountId(
  supabase: ReturnType<typeof getSupabaseAdmin> | null,
  baseUrl: string,
  authHeader: string,
  companyId: string,
  assigneeEmail?: string,
  assigneeUserId?: string
): Promise<string | null> {
  // 1. Check organization-scoped mapping table first (never assign to unrelated users)
  if (supabase && assigneeUserId) {
    try {
      const { data } = await supabase
        .from("jira_user_mappings")
        .select("jira_account_id")
        .eq("company_id", companyId)
        .eq("govenics_user_id", assigneeUserId)
        .maybeSingle();
      if (data?.jira_account_id) return data.jira_account_id;
    } catch { /* table may not exist yet */ }
  }
  // 2. Look up user in Jira by organization user's email
  if (assigneeEmail) {
    try {
      const res = await jiraFetchWithRetry(
        `${baseUrl}/rest/api/3/user/search?query=${encodeURIComponent(assigneeEmail)}`,
        { headers: { Authorization: authHeader, Accept: "application/json" } }
      );
      if (res.ok) {
        const list = await res.json();
        const exact = Array.isArray(list) ? list[0] : null;
        if (exact?.accountId) {
          if (supabase && assigneeUserId) {
            await supabase
              .from("jira_user_mappings")
              .upsert(
                {
                  company_id: companyId,
                  govenics_user_id: assigneeUserId,
                  govenics_email: assigneeEmail,
                  jira_account_id: exact.accountId,
                  jira_display_name: exact.displayName || assigneeEmail,
                },
                { onConflict: "company_id,govenics_user_id" }
              )
              .then(() => {}, () => {});
          }
          return exact.accountId;
        }
      }
    } catch { /* fallback to null (unassigned rather than wrong user) */ }
  }
  return null;
}

async function findExistingJiraByLabel(baseUrl: string, projectKey: string, authHeader: string, label: string): Promise<string | null> {
  try {
    const jql = `project = "${projectKey}" AND labels = "${label}"`;
    const res = await jiraFetchWithRetry(`${baseUrl}/rest/api/3/search/jql`, {
      method: "POST",
      headers: { Authorization: authHeader, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ jql, maxResults: 1, fields: ["key"] }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.issues?.[0]?.key || null;
  } catch {
    return null;
  }
}

async function logSync(
  supabase: ReturnType<typeof getSupabaseAdmin> | null,
  entry: Record<string, unknown>
) {
  if (!supabase) return;
  try {
    await supabase.from("jira_sync_logs").insert(entry);
  } catch { /* non-blocking */ }
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  let supabase: ReturnType<typeof getSupabaseAdmin> | null = null;
  try {
    supabase = getSupabaseAdmin();
  } catch {
    supabase = null;
  }

  try {
    const { baseUrl, projectKey, email: reporterEmail, authHeader } = getJiraEnv();
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const action = body.action || "get_monitoring";

    // ── ACTION 1: Activate Compliance Category -> Create Parent Task + Subtasks ──
    if (action === "activate_category") {
      const {
        companyId,
        companyName = "GOVENICS Organization",
        category = "Finance",
        obligations = [],
        assigneeEmail = "",
        assigneeUserId = "",
        actor = reporterEmail,
      } = body;

      if (!companyId) {
        return jsonResponse({ success: false, error: "companyId is required for tenant isolation." }, 400);
      }

      const reporterAccountId = await resolveReporterAccountId(baseUrl, authHeader);
      const assigneeAccountId = await resolveOrgAssigneeAccountId(
        supabase,
        baseUrl,
        authHeader,
        companyId,
        assigneeEmail,
        assigneeUserId
      );

      // 1. Create or reuse Parent Task for the activated Category
      const parentUniqueKey = `${companyId}::CAT-${safeLabel(category)}::PARENT`;
      const parentLabel = safeLabel(`GOV_${companyId}_${category}_PARENT`);
      let parentKey: string | null = null;

      if (supabase) {
        try {
          const { data: ex } = await supabase
            .from("jira_compliance_tasks")
            .select("jira_issue_key")
            .eq("unique_task_key", parentUniqueKey)
            .maybeSingle();
          if (ex?.jira_issue_key) parentKey = ex.jira_issue_key;
        } catch { /* ignore */ }
      }
      if (!parentKey) {
        parentKey = await findExistingJiraByLabel(baseUrl, projectKey, authHeader, parentLabel);
      }

      if (!parentKey) {
        const parentPayload: Record<string, unknown> = {
          fields: {
            project: { key: projectKey },
            issuetype: { name: "Task" },
            summary: `[GOVENICS] ${companyName} — ${category} Compliance`,
            description: makeAdf([
              `Organization: ${companyName} (${companyId})`,
              `Compliance Category: ${category}`,
              `Activated By: ${actor}`,
              `Managed automatically by GOVENICS Compliance Schedule & Jira Engine.`,
            ]),
            labels: [parentLabel, safeLabel(`ORG_${companyId}`), safeLabel(`CAT_${category}`)],
            ...(reporterAccountId ? { reporter: { accountId: reporterAccountId } } : {}),
            ...(assigneeAccountId ? { assignee: { accountId: assigneeAccountId } } : {}),
          },
        };
        const pRes = await jiraFetchWithRetry(`${baseUrl}/rest/api/3/issue`, {
          method: "POST",
          headers: { Authorization: authHeader, Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify(parentPayload),
        });
        if (!pRes.ok) {
          const errTxt = await pRes.text();
          await logSync(supabase, {
            company_id: companyId,
            action: "ACTIVATE_CATEGORY_PARENT",
            unique_task_key: parentUniqueKey,
            status: "failed",
            http_status: pRes.status,
            error_message: errTxt.slice(0, 400),
            actor,
          });
          return jsonResponse({ success: false, error: `Jira parent task creation failed: ${errTxt}` }, pRes.status);
        }
        const pJson = await pRes.json();
        parentKey = pJson.key;
        if (supabase && parentKey) {
          await supabase
            .from("jira_compliance_tasks")
            .upsert(
              {
                company_id: companyId,
                company_name: companyName,
                obligation_id: `CAT-${safeLabel(category)}`,
                compliance_period: "PARENT",
                unique_task_key: parentUniqueKey,
                jira_issue_key: parentKey,
                jira_issue_id: pJson.id || null,
                issue_type: "Task",
                compliance_category: category,
                compliance_name: `${category} Compliance Master`,
                priority: "High",
                risk_level: "Medium",
                status: "To Do",
                reporter_account: reporterEmail,
                assignee_user_id: assigneeUserId || null,
                assignee_jira_account_id: assigneeAccountId,
              },
              { onConflict: "unique_task_key" }
            )
            .then(() => {}, () => {});
        }
        await logSync(supabase, {
          company_id: companyId,
          action: "ACTIVATE_CATEGORY_PARENT",
          unique_task_key: parentUniqueKey,
          jira_issue_key: parentKey,
          status: "success",
          http_status: 201,
          actor,
        });
      }

      // 2. Create Subtasks for each obligation + period (with strict duplicate prevention)
      const created: any[] = [];
      const skippedDuplicates: string[] = [];
      const errors: any[] = [];

      for (const ob of obligations) {
        const obId = String(ob.obligationId || ob.ruleId || ob.id || ob.complianceName || "OB");
        const period = String(ob.compliancePeriod || ob.periodLabel || new Date().toISOString().slice(0, 7));
        const uniqueTaskKey = `${companyId}::${obId}::${period}`;
        const labelKey = safeLabel(`GOV_${companyId}_${obId}_${period}`);

        // Duplicate check in Supabase & Jira
        let existsKey: string | null = null;
        if (supabase) {
          try {
            const { data: ex } = await supabase
              .from("jira_compliance_tasks")
              .select("jira_issue_key")
              .eq("unique_task_key", uniqueTaskKey)
              .maybeSingle();
            if (ex?.jira_issue_key) existsKey = ex.jira_issue_key;
          } catch { /* ignore */ }
        }
        if (!existsKey) {
          existsKey = await findExistingJiraByLabel(baseUrl, projectKey, authHeader, labelKey);
        }
        if (existsKey) {
          skippedDuplicates.push(`${uniqueTaskKey} (${existsKey})`);
          continue;
        }

        const dueDate = ob.dueDate ? String(ob.dueDate).slice(0, 10) : null;
        const internalTarget = ob.internalTargetDate ? String(ob.internalTargetDate).slice(0, 10) : null;

        const descLines = [
          `Compliance Name: ${ob.complianceName || ob.title}`,
          `Statutory Reference: ${ob.statutoryReference || ob.legislation || "Applicable Statutory Provision"}`,
          `Compliance Period: ${period} (${ob.periodicity || "Monthly"})`,
          `Statutory Due Date: ${dueDate || ob.deadline || "As per statutory schedule"}`,
          internalTarget ? `Internal Target Date: ${internalTarget}` : "",
          `Jurisdiction & Authority: ${ob.jurisdiction || "India"} · ${ob.authority || "Statutory Authority"}`,
          `Required Documents & Evidence: ${ob.requiredDocuments || ob.documentation || "Statutory filing receipt & acknowledgement"}`,
          ob.penaltyDetails ? `Verified Penalty / Interest: ${ob.penaltyDetails}` : "",
          `Priority: ${ob.priority || "Medium"} | Risk Level: ${ob.riskLevel || ob.priority || "Medium"}`,
          `Organization: ${companyName} (${companyId})`,
        ];

        const subPayload: Record<string, unknown> = {
          fields: {
            project: { key: projectKey },
            parent: { key: parentKey },
            issuetype: { name: "Sub-task" },
            summary: `[${period}] ${ob.complianceName || ob.title}`.slice(0, 240),
            description: makeAdf(descLines),
            priority: { name: mapPriorityToJira(ob.priority) },
            labels: [labelKey, safeLabel(`ORG_${companyId}`), safeLabel(`CAT_${category}`)],
            ...(dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? { duedate: dueDate } : {}),
            ...(reporterAccountId ? { reporter: { accountId: reporterAccountId } } : {}),
            ...(assigneeAccountId ? { assignee: { accountId: assigneeAccountId } } : {}),
          },
        };

        const sRes = await jiraFetchWithRetry(`${baseUrl}/rest/api/3/issue`, {
          method: "POST",
          headers: { Authorization: authHeader, Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify(subPayload),
        });

        if (!sRes.ok) {
          const errMsg = await sRes.text();
          errors.push({ uniqueTaskKey, status: sRes.status, error: errMsg.slice(0, 300) });
          await logSync(supabase, {
            company_id: companyId,
            action: "CREATE_COMPLIANCE_SUBTASK",
            unique_task_key: uniqueTaskKey,
            status: "failed",
            http_status: sRes.status,
            error_message: errMsg.slice(0, 400),
            actor,
          });
          continue;
        }

        const sJson = await sRes.json();
        const record = {
          company_id: companyId,
          company_name: companyName,
          obligation_id: obId,
          compliance_period: period,
          unique_task_key: uniqueTaskKey,
          jira_issue_key: sJson.key,
          jira_issue_id: sJson.id || null,
          parent_jira_key: parentKey,
          issue_type: "Sub-task",
          compliance_category: category,
          compliance_name: ob.complianceName || ob.title,
          statutory_reference: ob.statutoryReference || ob.legislation || "",
          periodicity: ob.periodicity || "Monthly",
          due_date: dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : null,
          internal_target_date: internalTarget && /^\d{4}-\d{2}-\d{2}$/.test(internalTarget) ? internalTarget : null,
          jurisdiction: ob.jurisdiction || "India",
          required_documents: ob.requiredDocuments || ob.documentation || "",
          penalty_amount: Number(ob.penaltyAmount || 0),
          interest_amount: Number(ob.interestAmount || 0),
          authority: ob.authority || "",
          priority: ob.priority || "Medium",
          risk_level: ob.riskLevel || ob.priority || "Medium",
          status: "To Do",
          reporter_account: reporterEmail,
          assignee_user_id: assigneeUserId || null,
          assignee_jira_account_id: assigneeAccountId,
        };

        if (supabase) {
          await supabase.from("jira_compliance_tasks").upsert(record, { onConflict: "unique_task_key" }).then(() => {}, () => {});
        }
        await logSync(supabase, {
          company_id: companyId,
          action: "CREATE_COMPLIANCE_SUBTASK",
          unique_task_key: uniqueTaskKey,
          jira_issue_key: sJson.key,
          status: "success",
          http_status: 201,
          actor,
        });
        created.push(record);
      }

      return jsonResponse({
        success: errors.length === 0 || created.length > 0,
        parentJiraKey: parentKey,
        createdCount: created.length,
        skippedDuplicatesCount: skippedDuplicates.length,
        errorCount: errors.length,
        created,
        skippedDuplicates,
        errors,
      });
    }

    // ── ACTION 2: Create Separate Issue for Notice, Due, Penalty, or Overdue ──
    if (action === "create_notice_or_due") {
      const {
        companyId,
        companyName = "GOVENICS Organization",
        issueKind = "Notice", // Notice | Due | Penalty | Overdue
        title,
        authority,
        referenceNumber = "",
        deadline,
        amount = 0,
        interestAmount = 0,
        category = "Tax & Financial Compliance",
        evidenceNotes = "",
        assigneeEmail = "",
        assigneeUserId = "",
        actor = reporterEmail,
      } = body;

      if (!companyId || !title || !authority) {
        return jsonResponse({ success: false, error: "companyId, title, and authority are required." }, 400);
      }

      const periodKey = referenceNumber || deadline || new Date().toISOString().slice(0, 10);
      const uniqueTaskKey = `${companyId}::${issueKind.toUpperCase()}-${safeLabel(title)}::${safeLabel(periodKey)}`;
      const labelKey = safeLabel(`GOV_${companyId}_${issueKind}_${periodKey}`);

      const existing = await findExistingJiraByLabel(baseUrl, projectKey, authHeader, labelKey);
      if (existing) {
        return jsonResponse({ success: true, duplicate: true, jiraIssueKey: existing });
      }

      const reporterAccountId = await resolveReporterAccountId(baseUrl, authHeader);
      const assigneeAccountId = await resolveOrgAssigneeAccountId(
        supabase,
        baseUrl,
        authHeader,
        companyId,
        assigneeEmail,
        assigneeUserId
      );

      const dueDate = deadline && /^\d{4}-\d{2}-\d{2}$/.test(String(deadline).slice(0, 10))
        ? String(deadline).slice(0, 10)
        : null;

      const payload: Record<string, unknown> = {
        fields: {
          project: { key: projectKey },
          issuetype: { name: "Task" },
          summary: `[${issueKind.toUpperCase()}] ${companyName} — ${title}`.slice(0, 240),
          description: makeAdf([
            `Issue Type: ${issueKind}`,
            `Organization: ${companyName} (${companyId})`,
            `Authority: ${authority}`,
            referenceNumber ? `Reference Number: ${referenceNumber}` : "",
            `Deadline: ${dueDate || deadline || "Immediate"}`,
            Number(amount) > 0 ? `Verified Principal / Penalty Amount: INR ${Number(amount)}` : "",
            Number(interestAmount) > 0 ? `Verified Interest Amount: INR ${Number(interestAmount)}` : "",
            evidenceNotes ? `Supporting Evidence / Notes: ${evidenceNotes}` : "",
          ]),
          priority: { name: issueKind === "Penalty" || issueKind === "Overdue" ? "Highest" : "High" },
          labels: [labelKey, safeLabel(`ORG_${companyId}`), safeLabel(issueKind)],
          ...(dueDate ? { duedate: dueDate } : {}),
          ...(reporterAccountId ? { reporter: { accountId: reporterAccountId } } : {}),
          ...(assigneeAccountId ? { assignee: { accountId: assigneeAccountId } } : {}),
        },
      };

      const res = await jiraFetchWithRetry(`${baseUrl}/rest/api/3/issue`, {
        method: "POST",
        headers: { Authorization: authHeader, Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errTxt = await res.text();
        await logSync(supabase, {
          company_id: companyId,
          action: `CREATE_${issueKind.toUpperCase()}`,
          unique_task_key: uniqueTaskKey,
          status: "failed",
          http_status: res.status,
          error_message: errTxt.slice(0, 400),
          actor,
        });
        return jsonResponse({ success: false, error: errTxt }, res.status);
      }

      const j = await res.json();
      const rec = {
        company_id: companyId,
        company_name: companyName,
        obligation_id: `${issueKind.toUpperCase()}-${safeLabel(title)}`,
        compliance_period: String(periodKey),
        unique_task_key: uniqueTaskKey,
        jira_issue_key: j.key,
        jira_issue_id: j.id || null,
        issue_type: issueKind,
        compliance_category: category,
        compliance_name: title,
        authority,
        reference_number: referenceNumber,
        due_date: dueDate,
        penalty_amount: Number(amount || 0),
        interest_amount: Number(interestAmount || 0),
        evidence_notes: evidenceNotes,
        priority: "High",
        risk_level: "High",
        status: "To Do",
        reporter_account: reporterEmail,
        assignee_user_id: assigneeUserId || null,
        assignee_jira_account_id: assigneeAccountId,
      };
      if (supabase) {
        await supabase.from("jira_compliance_tasks").upsert(rec, { onConflict: "unique_task_key" }).then(() => {}, () => {});
      }
      await logSync(supabase, {
        company_id: companyId,
        action: `CREATE_${issueKind.toUpperCase()}`,
        unique_task_key: uniqueTaskKey,
        jira_issue_key: j.key,
        status: "success",
        http_status: 201,
        actor,
      });

      return jsonResponse({ success: true, jiraIssueKey: j.key, task: rec });
    }

    // ── ACTION 3: Sync Jira Statuses Back to GOVENICS ──
    if (action === "sync_status") {
      const companyId = body.companyId || "";
      const jql = companyId
        ? `project = "${projectKey}" AND labels = "${safeLabel(`ORG_${companyId}`)}"`
        : `project = "${projectKey}"`;

      const res = await jiraFetchWithRetry(`${baseUrl}/rest/api/3/search/jql`, {
        method: "POST",
        headers: { Authorization: authHeader, Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ jql, maxResults: 100, fields: ["summary", "status", "duedate", "assignee", "priority", "issuetype"] }),
      });

      if (!res.ok) {
        const errTxt = await res.text();
        return jsonResponse({ success: false, error: errTxt }, res.status);
      }

      const data = await res.json();
      const issues = Array.isArray(data?.issues) ? data.issues : [];
      let updatedCount = 0;

      if (supabase) {
        for (const iss of issues) {
          const newStatus = iss.fields?.status?.name || "To Do";
          const newDue = iss.fields?.duedate || null;
          const { error } = await supabase
            .from("jira_compliance_tasks")
            .update({
              status: newStatus,
              ...(newDue ? { due_date: newDue } : {}),
              last_synced_at: new Date().toISOString(),
              sync_status: "Synced",
              updated_at: new Date().toISOString(),
            })
            .eq("jira_issue_key", iss.key);
          if (!error) updatedCount++;
        }
      }

      await logSync(supabase, {
        company_id: companyId || "ALL",
        action: "JIRA_STATUS_SYNC",
        status: "success",
        http_status: 200,
        actor: body.actor || reporterEmail,
        metadata: { issuesScanned: issues.length, updatedCount },
      });

      let syncedTasks: any[] = [];
      if (supabase) {
        let tq = supabase.from("jira_compliance_tasks").select("obligation_id, jira_issue_key, status, due_date, compliance_name, compliance_category, updated_at");
        if (companyId) tq = tq.eq("company_id", companyId);
        const { data: rows } = await tq;
        if (Array.isArray(rows)) syncedTasks = rows;
      }

      return jsonResponse({
        success: true,
        issuesScanned: issues.length,
        updatedCount,
        syncedAt: new Date().toISOString(),
        tasks: syncedTasks,
        issues: issues.map((i: any) => ({
          key: i.key,
          summary: i.fields?.summary,
          status: i.fields?.status?.name,
          dueDate: i.fields?.duedate,
          issueType: i.fields?.issuetype?.name,
        })),
      });
    }

    // ── ACTION 5: Push GOVENICS Worklist Update -> Jira (Transition, Due Date, Comment) ──
    if (action === "push_worklist_update") {
      const {
        companyId = "ORG-DEFAULT",
        companyName = "GOVENICS Organization",
        category = "General Compliance",
        obligationId,
        complianceName = "Compliance Obligation",
        statutoryReference = "",
        compliancePeriod = new Date().toISOString().slice(0, 7),
        periodicity = "Monthly",
        status,
        dueDate,
        comment = "",
        evidenceRef = "",
        assigneeEmail = "",
        assigneeUserId = "",
        actor = reporterEmail,
      } = body;

      let targetKey: string | null = body.jiraIssueKey || null;
      const uniqueTaskKey = `${companyId}::${obligationId}::${compliancePeriod}`;
      const labelKey = safeLabel(`GOV_${companyId}_${obligationId}_${compliancePeriod}`);

      if (!targetKey && supabase && obligationId) {
        const { data: ex } = await supabase
          .from("jira_compliance_tasks")
          .select("jira_issue_key")
          .eq("company_id", companyId)
          .eq("obligation_id", obligationId)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (ex?.jira_issue_key) targetKey = ex.jira_issue_key;
      }
      if (!targetKey && obligationId) {
        targetKey = await findExistingJiraByLabel(baseUrl, projectKey, authHeader, labelKey);
      }

      // Auto-create parent + subtask in Jira GV if not yet created
      if (!targetKey && obligationId) {
        const reporterAccountId = await resolveReporterAccountId(baseUrl, authHeader);
        const assigneeAccountId = await resolveOrgAssigneeAccountId(
          supabase,
          baseUrl,
          authHeader,
          companyId,
          assigneeEmail,
          assigneeUserId
        );
        const parentLabel = safeLabel(`GOV_${companyId}_CAT_${category}`);
        let parentKey = await findExistingJiraByLabel(baseUrl, projectKey, authHeader, parentLabel);
        if (!parentKey) {
          const pRes = await jiraFetchWithRetry(`${baseUrl}/rest/api/3/issue`, {
            method: "POST",
            headers: { Authorization: authHeader, Accept: "application/json", "Content-Type": "application/json" },
            body: JSON.stringify({
              fields: {
                project: { key: projectKey },
                issuetype: { name: "Task" },
                summary: `[${category}] ${companyName} — Compliance Schedule`.slice(0, 240),
                labels: [parentLabel, safeLabel(`ORG_${companyId}`), safeLabel(`CAT_${category}`)],
                ...(reporterAccountId ? { reporter: { accountId: reporterAccountId } } : {}),
                ...(assigneeAccountId ? { assignee: { accountId: assigneeAccountId } } : {}),
              },
            }),
          });
          if (pRes.ok) {
            const pJson = await pRes.json();
            parentKey = pJson.key;
          }
        }
        if (parentKey) {
          const validDue = dueDate && /^\d{4}-\d{2}-\d{2}$/.test(String(dueDate).slice(0, 10))
            ? String(dueDate).slice(0, 10)
            : null;
          const sRes = await jiraFetchWithRetry(`${baseUrl}/rest/api/3/issue`, {
            method: "POST",
            headers: { Authorization: authHeader, Accept: "application/json", "Content-Type": "application/json" },
            body: JSON.stringify({
              fields: {
                project: { key: projectKey },
                parent: { key: parentKey },
                issuetype: { name: "Sub-task" },
                summary: `[${compliancePeriod}] ${complianceName}`.slice(0, 240),
                description: makeAdf([
                  `Compliance Name: ${complianceName}`,
                  `Statutory Reference: ${statutoryReference}`,
                  `Periodicity: ${periodicity}`,
                  evidenceRef ? `Evidence Ref: ${evidenceRef}` : "",
                ]),
                labels: [labelKey, safeLabel(`ORG_${companyId}`), safeLabel(`CAT_${category}`)],
                ...(validDue ? { duedate: validDue } : {}),
                ...(reporterAccountId ? { reporter: { accountId: reporterAccountId } } : {}),
                ...(assigneeAccountId ? { assignee: { accountId: assigneeAccountId } } : {}),
              },
            }),
          });
          if (sRes.ok) {
            const sJson = await sRes.json();
            targetKey = sJson.key;
            if (supabase) {
              await supabase.from("jira_compliance_tasks").upsert({
                company_id: companyId,
                company_name: companyName,
                obligation_id: obligationId,
                compliance_period: compliancePeriod,
                unique_task_key: uniqueTaskKey,
                jira_issue_key: targetKey,
                jira_issue_id: sJson.id || null,
                parent_jira_key: parentKey,
                issue_type: "Sub-task",
                compliance_category: category,
                compliance_name: complianceName,
                statutory_reference: statutoryReference,
                periodicity,
                due_date: validDue,
                status: status || "To Do",
                reporter_account: reporterEmail,
                assignee_user_id: assigneeUserId || null,
                assignee_jira_account_id: assigneeAccountId,
              }, { onConflict: "unique_task_key" }).then(() => {}, () => {});
            }
          }
        }
      }

      if (!targetKey) {
        return jsonResponse({ success: false, error: "Could not resolve or create Jira issue for worklist item." }, 400);
      }

      // Transition Jira status
      let transitionedTo: string | null = null;
      if (status) {
        const tRes = await jiraFetchWithRetry(`${baseUrl}/rest/api/3/issue/${targetKey}/transitions`, {
          headers: { Authorization: authHeader, Accept: "application/json" },
        });
        if (tRes.ok) {
          const tData = await tRes.json();
          const transitions: any[] = Array.isArray(tData?.transitions) ? tData.transitions : [];
          const want = status.toLowerCase();
          const matchAliases =
            want === "completed"
              ? ["done", "completed", "closed", "resolved"]
              : want === "in review"
              ? ["in review", "review", "under review", "in progress"]
              : want === "in progress"
              ? ["in progress", "doing", "active"]
              : ["to do", "open", "backlog"];
          const matched = transitions.find((tr) => {
            const n = String(tr.name || tr.to?.name || "").toLowerCase();
            return matchAliases.some((a) => n.includes(a));
          });
          if (matched?.id) {
            const postTr = await jiraFetchWithRetry(`${baseUrl}/rest/api/3/issue/${targetKey}/transitions`, {
              method: "POST",
              headers: { Authorization: authHeader, Accept: "application/json", "Content-Type": "application/json" },
              body: JSON.stringify({ transition: { id: matched.id } }),
            });
            if (postTr.ok) transitionedTo = matched.to?.name || matched.name;
          }
        }
      }

      // Update due date if valid YYYY-MM-DD
      const validDue = dueDate && /^\d{4}-\d{2}-\d{2}$/.test(String(dueDate).slice(0, 10))
        ? String(dueDate).slice(0, 10)
        : null;
      if (validDue) {
        await jiraFetchWithRetry(`${baseUrl}/rest/api/3/issue/${targetKey}`, {
          method: "PUT",
          headers: { Authorization: authHeader, Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ fields: { duedate: validDue } }),
        });
      }

      // Post comment / evidence ref
      if (comment || evidenceRef) {
        await jiraFetchWithRetry(`${baseUrl}/rest/api/3/issue/${targetKey}/comment`, {
          method: "POST",
          headers: { Authorization: authHeader, Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({
            body: makeAdf([
              `[GOVENICS Sync by ${actor}]`,
              status ? `Status: ${status}` : "",
              comment ? `Note: ${comment}` : "",
              evidenceRef ? `Evidence Ref: ${evidenceRef}` : "",
            ]),
          }),
        });
      }

      if (supabase) {
        await supabase
          .from("jira_compliance_tasks")
          .update({
            ...(status ? { status } : {}),
            ...(validDue ? { due_date: validDue } : {}),
            ...(evidenceRef ? { evidence_notes: evidenceRef } : {}),
            last_synced_at: new Date().toISOString(),
            sync_status: "Synced",
            updated_at: new Date().toISOString(),
          })
          .eq("jira_issue_key", targetKey);

        await logSync(supabase, {
          company_id: companyId,
          action: "WORKLIST_PUSH_TO_JIRA",
          unique_task_key: uniqueTaskKey,
          jira_issue_key: targetKey,
          status: "success",
          http_status: 200,
          actor,
          metadata: { status, transitionedTo, validDue },
        });
      }

      return jsonResponse({ success: true, jiraIssueKey: targetKey, transitionedTo });
    }

    // ── ACTION 4: Admin / Org Monitoring Summary ──
    if (action === "get_monitoring") {
      const companyId = body.companyId || "";
      let tasks: any[] = [];
      let logs: any[] = [];

      if (supabase) {
        let tq = supabase.from("jira_compliance_tasks").select("*").order("created_at", { ascending: false }).limit(500);
        if (companyId) tq = tq.eq("company_id", companyId);
        const { data: tData } = await tq.then((r) => r, () => ({ data: [] }));
        tasks = tData || [];

        let lq = supabase.from("jira_sync_logs").select("*").order("created_at", { ascending: false }).limit(100);
        if (companyId) lq = lq.eq("company_id", companyId);
        const { data: lData } = await lq.then((r) => r, () => ({ data: [] }));
        logs = lData || [];
      }

      const today = new Date().toISOString().slice(0, 10);
      const isDone = (s: string) => /done|closed|resolved|completed/i.test(s || "");

      const byCatMap = new Map<string, number>();
      for (const t of tasks) {
        const c = t.compliance_category || "General";
        byCatMap.set(c, (byCatMap.get(c) || 0) + 1);
      }

      const completed = tasks.filter((t) => isDone(t.status)).length;
      const overdue = tasks.filter((t) => !isDone(t.status) && t.due_date && t.due_date < today).length;
      const upcoming = tasks.filter((t) => !isDone(t.status) && (!t.due_date || t.due_date >= today)).length;
      const openNoticesAndDues = tasks.filter(
        (t) => ["Notice", "Due", "Penalty", "Overdue"].includes(t.issue_type) && !isDone(t.status)
      ).length;
      const penaltyExposure = tasks.reduce(
        (sum, t) => sum + Number(t.penalty_amount || 0) + Number(t.interest_amount || 0),
        0
      );

      const lastSuccess = logs.find((l) => l.status === "success")?.created_at || null;
      const failedSyncs = logs.filter((l) => l.status === "failed").length;

      return jsonResponse({
        success: true,
        metrics: {
          totalTasks: tasks.length,
          byCategory: Array.from(byCatMap.entries()).map(([name, value]) => ({ name, value })),
          upcoming,
          overdue,
          openNoticesAndDues,
          penaltyExposure,
          completed,
          pending: Math.max(0, tasks.length - completed),
          lastSuccessSync: lastSuccess,
          failedSyncs,
        },
        tasks: tasks.slice(0, 100),
        logs: logs.slice(0, 50),
      });
    }

    return jsonResponse({ success: false, error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse(
      { success: false, error: err instanceof Error ? err.message : "Jira engine error" },
      500
    );
  }
});
