// supabase/functions/jira-connection-test/index.ts
// Securely tests Jira Cloud REST API v3 connection using Supabase Edge Function Secrets.
// Never exposes JIRA_API_TOKEN or credentials in responses.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { CORS_HEADERS, jsonResponse } from "../_shared/common.ts";

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (!["GET", "POST"].includes(req.method)) {
    return jsonResponse({ success: false, connected: false, error: "Method not allowed. Use GET or POST." }, 405);
  }

  const startedAt = Date.now();
  const testedAt = new Date().toISOString();

  const baseUrl = (Deno.env.get("JIRA_BASE_URL") || "").trim().replace(/\/$/, "");
  const projectKey = (Deno.env.get("JIRA_PROJECT_KEY") || "").trim();
  const email = (Deno.env.get("JIRA_EMAIL") || "").trim();
  const apiToken = (Deno.env.get("JIRA_API_TOKEN") || "").trim();

  if (!baseUrl || !projectKey || !email || !apiToken) {
    return jsonResponse(
      {
        success: false,
        connected: false,
        error: "Missing required Jira secrets (JIRA_BASE_URL, JIRA_PROJECT_KEY, JIRA_EMAIL, or JIRA_API_TOKEN) in Supabase Edge Function Secrets.",
        errorCode: "MISSING_SECRETS",
        testedAt,
      },
      500
    );
  }

  const authHeader = `Basic ${btoa(`${email}:${apiToken}`)}`;
  const endpoint = `${baseUrl}/rest/api/3/project/${encodeURIComponent(projectKey)}`;

  try {
    const jiraRes = await fetch(endpoint, {
      method: "GET",
      headers: {
        Authorization: authHeader,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10000),
    });

    const responseTimeMs = Date.now() - startedAt;

    if (!jiraRes.ok) {
      let detail = `Jira returned HTTP ${jiraRes.status}`;
      try {
        const errBody = await jiraRes.json();
        if (Array.isArray(errBody?.errorMessages) && errBody.errorMessages.length > 0) {
          detail = errBody.errorMessages.join("; ");
        } else if (errBody?.message) {
          detail = errBody.message;
        }
      } catch {
        // ignore non-JSON error body
      }

      const errorCode =
        jiraRes.status === 401
          ? "AUTHENTICATION_FAILED"
          : jiraRes.status === 403
          ? "PERMISSION_DENIED"
          : jiraRes.status === 404
          ? "PROJECT_NOT_FOUND"
          : "JIRA_API_ERROR";

      return jsonResponse(
        {
          success: false,
          connected: false,
          errorCode,
          httpStatus: jiraRes.status,
          error: detail,
          jiraUrl: baseUrl,
          projectKey,
          testedAt,
          responseTimeMs,
        },
        jiraRes.status >= 400 && jiraRes.status < 500 ? jiraRes.status : 502
      );
    }

    const project = await jiraRes.json();

    return jsonResponse(
      {
        success: true,
        connected: true,
        jiraUrl: baseUrl,
        projectKey: project.key || projectKey,
        projectName: project.name || "GOVENICS",
        projectId: project.id || null,
        projectTypeKey: project.projectTypeKey || null,
        leadDisplayName: project.lead?.displayName || null,
        testedAt,
        responseTimeMs,
      },
      200
    );
  } catch (err) {
    const responseTimeMs = Date.now() - startedAt;
    const message = err instanceof Error ? err.message : "Network error connecting to Jira.";
    return jsonResponse(
      {
        success: false,
        connected: false,
        errorCode: "NETWORK_ERROR",
        error: message,
        jiraUrl: baseUrl,
        projectKey,
        testedAt,
        responseTimeMs,
      },
      504
    );
  }
});
