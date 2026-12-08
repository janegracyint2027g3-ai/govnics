// api/_handlers/auth/compliance-handoff.js
// POST /api/auth/compliance-handoff — Issues short-lived signed authorization code for standalone govenics-compliance app

import crypto from "crypto";
import { getAuthenticatedUser, signJwt } from "../../_lib/auth.js";
import { redis, KEYS } from "../../_lib/redis.js";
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

    let company = null;
    if (user.companyId) {
      try {
        const companyRaw = await redis.get(KEYS.company(user.companyId));
        if (companyRaw) {
          company = typeof companyRaw === "string" ? JSON.parse(companyRaw) : companyRaw;
        }
      } catch {
        /* non-fatal */
      }
    }

    const state = crypto.randomBytes(16).toString("hex");
    const code = signJwt(
      {
        purpose: "compliance-handoff",
        userId: user.userId,
        preferredUserId: user.preferredUserId || user.userId,
        email: user.email || "",
        fullName: user.fullName || "",
        mobileNumber: user.mobileNumber || "",
        designation: user.designation || user.role || "",
        companyId: user.companyId || null,
        company: company
          ? {
              companyId: company.companyId,
              companyName: company.companyName || "",
              officialWebsite: company.officialWebsite || "",
              country: company.country || "India",
              state: company.state || "",
              city: company.city || "",
              industrySector: company.industrySector || "",
              subIndustry: company.subIndustry || "",
              employeeCount: company.employeeCount ?? null,
              companySize: company.companySize || "",
              businessOperations: Array.isArray(company.businessOperations)
                ? company.businessOperations
                : [],
              businessRegistrationType: company.businessRegistrationType || "",
            }
          : null,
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
