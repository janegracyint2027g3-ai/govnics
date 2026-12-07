// api/_handlers/auth/compliance-handoff.js
// POST /api/auth/compliance-handoff — Issues single-use authorization code for standalone govenics-compliance app

import crypto from "crypto";
import { redis } from "../../_lib/redis.js";
import { verifyJwt, extractTokenFromRequest } from "../../_lib/auth.js";
import { setCorsHeaders, handleOptions, errorResponse, successResponse } from "../../_lib/cors.js";

export default async function handler(req, res) {
  setCorsHeaders(res, req.headers?.origin);
  if (handleOptions(req, res)) return;

  if (req.method !== "POST") {
    return errorResponse(res, 405, "Method Not Allowed");
  }

  try {
    const token = extractTokenFromRequest(req);
    if (!token) {
      return errorResponse(res, 401, "Authentication required to launch Compliance Portal.");
    }

    const decoded = verifyJwt(token);
    if (!decoded || !decoded.userId) {
      return errorResponse(res, 401, "Invalid or expired session.");
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const rawNext = typeof body.next === "string" ? body.next.trim() : "/grc/overview";
    const targetPath = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/grc/overview";

    const code = crypto.randomBytes(24).toString("hex");
    const state = crypto.randomBytes(16).toString("hex");

    await redis.setex(
      `gov:compliance:handoff:${code}`,
      120,
      JSON.stringify({
        userId: decoded.userId,
        email: decoded.email || "",
        targetPath,
        state,
      })
    );

    const complianceBaseUrl = (
      process.env.COMPLIANCE_APP_URL ||
      process.env.VITE_COMPLIANCE_APP_URL ||
      "https://govenics-compliance.vercel.app"
    ).replace(/\/$/, "");

    const redirectUrl = `${complianceBaseUrl}/auth/callback?code=${code}&state=${state}&next=${encodeURIComponent(targetPath)}`;
    return successResponse(res, { redirectUrl, targetPath });
  } catch (err) {
    console.error("[compliance-handoff] Error:", err);
    return errorResponse(res, 500, "Failed to initiate Compliance Portal handoff.");
  }
}
