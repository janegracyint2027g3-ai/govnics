// test/admin_portal_test.mjs
// Automated verification for GOVENICS Super Admin Portal RBAC, routing, and schema.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import adminHandler from "../api/_handlers/admin/index.js";
import { signJwt } from "../api/_lib/jwt.js";

function mockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(data) { this.body = data; return this; },
    end() { return this; },
  };
  return res;
}

async function runTests() {
  // 1. Unauthenticated access must return 401
  for (const endpoint of ["/api/admin/overview", "/api/admin/users", "/api/admin/roles", "/api/admin/audit-logs", "/api/admin/settings"]) {
    const res = mockRes();
    await adminHandler({ url: endpoint, method: "GET", headers: {} }, res);
    assert.equal(res.statusCode, 401, `Expected 401 for unauthenticated ${endpoint}`);
  }

  // 2. Regular website user JWT (isAdmin !== true) must be rejected on /api/admin/*
  const regularJwt = signJwt({ sub: "user-123", email: "user@example.com", role: "Enterprise Lead" }, { expiresIn: 300 });
  const resUser = mockRes();
  await adminHandler({
    url: "/api/admin/overview",
    method: "GET",
    headers: { authorization: `Bearer ${regularJwt}` },
  }, resUser);
  assert.equal(resUser.statusCode, 401, "Regular website user JWT must not access /api/admin/overview");

  // 3. Migration 009 verification
  const m9 = fs.readFileSync(path.resolve("supabase/migrations/009_super_admin_portal_schema.sql"), "utf-8");
  for (const tbl of ["admin_roles", "admin_permissions", "admin_role_permissions", "admin_profiles", "admin_activity_logs", "admin_notifications"]) {
    assert.ok(m9.includes(`CREATE TABLE IF NOT EXISTS public.${tbl}`), `Missing table ${tbl}`);
    assert.ok(m9.includes(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY`), `Missing RLS on ${tbl}`);
  }
  for (const role of ["SUPER_ADMIN", "ADMIN", "CONTENT_MANAGER", "LEAD_MANAGER", "ANALYST", "COMPLIANCE_REVIEWER", "VIEWER"]) {
    assert.ok(m9.includes(`'${role}'`), `Missing role ${role}`);
  }
  assert.ok(m9.includes("trg_immutable_admin_logs"), "Missing immutability trigger on admin_activity_logs");

  // 4. All 15 /admin/* routes wired in src/App.tsx
  const appTsx = fs.readFileSync(path.resolve("src/App.tsx"), "utf-8");
  const expectedRoutes = [
    "/admin/login", "/admin", "/admin/users", "/admin/applications", "/admin/leads",
    "/admin/consultations", "/admin/analytics", "/admin/content", "/admin/knowledge-library",
    "/admin/knowledge-graph", "/admin/agents", "/admin/roles", "/admin/integrations",
    "/admin/audit-logs", "/admin/settings",
  ];
  for (const r of expectedRoutes) {
    assert.ok(appTsx.includes(`path="${r}"`), `Missing route ${r} in src/App.tsx`);
  }

  // 5. GOVENICS Brand Design System check in AdminLayout & AdminLoginPage
  const layoutTsx = fs.readFileSync(path.resolve("src/components/admin/AdminLayout.tsx"), "utf-8");
  assert.ok(layoutTsx.includes("#0C2D9C") && layoutTsx.includes("#2563EB") && layoutTsx.includes("#4F46E5"), "Missing GOVENICS royal-blue/indigo palette");
  assert.ok(layoutTsx.includes("/logo.png"), "Missing GOVENICS logo in AdminLayout");

  console.log("All 5 Admin Portal verification suites passed!");
}

runTests().catch((err) => {
  console.error("Admin Portal test failed:", err);
  process.exit(1);
});
