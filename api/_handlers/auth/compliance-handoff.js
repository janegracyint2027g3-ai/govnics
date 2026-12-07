// api/_handlers/auth/compliance-handoff.js
// POST /api/auth/compliance-handoff — Issues short-lived signed authorization code for standalone govenics-compliance app

import crypto from "crypto";
import { getAuthenticatedUser, signJwt } from "../../_lib/auth.js";
import { setCorsHeaders, handleOptions, errorResponse, successResponse } from "../../_lib/cors.js";

export default async function handler(req, res) {
  setCorsHeaders(res, req.headers?.origin);
  if (handleOptions(req, res)) return;

  if (req.method !== "POST") {
    return errorResponse(res, 405, "Method Not Allowed");
  }

  try {
    const user = await getAuthenticatedUser(req);
    if (!user || !user.userId) {
      return errorResponse(res, 401, "Invalid or expired session.");
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const rawNext = typeof body.next === "string" ? body.next.trim() : "/compliance-assessment";
    const targetPath = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/compliance-assessment";

    const state = crypto.randomBytes(16).toString("hex");
    const code = signJwt(
      {
        purpose: "compliance-handoff",
        userId: user.userId,
        preferredUserId: user.preferredUserId || user.userId,
        email: user.email || "",
        fullName: user.fullName || "",
        companyId: user.companyId || null,
        targetPath,
        state,
      },
      { expiresIn: 120 }
    );

    const complianceBaseUrl = (
      process.env.COMPLIANCE_APP_URL ||
      process.env.VITE_COMPLIANCE_APP_URL ||
      "https://govenics-compliance.vercel.app"
    ).replace(/\/$/, "");

    const redirectUrl = `${complianceBaseUrl}/auth/callback?code=${encodeURIComponent(code)}&state=${state}&next=${encodeURIComponent(targetPath)}`;
    return successResponse(res, { redirectUrl, targetPath });
  } catch (err) {
    console.error("[compliance-handoff] Error:", err);
    return errorResponse(res, 500, "Failed to initiate Compliance Portal handoff.");
  }
}
