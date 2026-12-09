// test/multi_org_registration_test.mjs
// Tests single-org & multi-org registration, workspace switching, and adding organisations
import assert from "node:assert/strict";
import registerHandler from "../api/_handlers/auth/register.js";
import orgManageHandler from "../api/_handlers/organizations/manage.js";

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
    end() { return this; },
  };
}

async function run() {
  console.log("Running Multi-Organisation Registration & Switcher Tests...");
  const ts = Date.now();

  // 1. Single-org registration
  const singleRes = mockRes();
  await registerHandler(
    {
      method: "POST",
      headers: { origin: "http://localhost:5173" },
      body: {
        fullName: "Single Org User",
        email: `single.${ts}@example.com`,
        mobileNumber: "+91 9876543210",
        userId: `single_${ts}`,
        password: "Password123",
        confirmPassword: "Password123",
        companyName: "Single Entity Pvt Ltd",
        country: "India",
        industrySector: "Information Technology & Technology Services",
        companySize: "Small Enterprise (11–50)",
        businessOperations: ["Data Processing"],
        additionalOrganizations: [],
      },
    },
    singleRes
  );
  assert.equal(singleRes.statusCode, 200, `Single org failed: ${JSON.stringify(singleRes.body)}`);
  assert.equal(singleRes.body.organizations.length, 1);
  console.log("✓ Single-organisation registration passed (1 workspace created).");

  // 2. Multi-org registration (1 primary + 2 additional = 3 organisations under 1 user)
  const multiRes = mockRes();
  await registerHandler(
    {
      method: "POST",
      headers: { origin: "http://localhost:5173" },
      body: {
        fullName: "Multi Org User",
        email: `multi.${ts}@example.com`,
        mobileNumber: "+91 9876543211",
        userId: `multi_${ts}`,
        password: "Password123",
        confirmPassword: "Password123",
        companyName: "Alpha Textiles Pvt Ltd",
        country: "India",
        state: "Tamil Nadu",
        city: "Coimbatore",
        industrySector: "Textiles",
        companySize: "Medium Enterprise (51–250)",
        businessOperations: ["Manufacturing"],
        additionalOrganizations: [
          {
            companyName: "Beta Chemicals Pvt Ltd",
            entityType: "Private Limited",
            state: "Gujarat",
            city: "Vadodara",
            country: "India",
            primaryIndustry: "Chemicals",
            businessActivities: "Manufacturing",
            employeeCount: "120",
          },
          {
            companyName: "Gamma Logistics LLP",
            entityType: "LLP",
            state: "Maharashtra",
            city: "Pune",
            country: "India",
            primaryIndustry: "Logistics & Supply Chain",
            businessActivities: "Distribution",
            employeeCount: "45",
          },
        ],
      },
    },
    multiRes
  );
  assert.equal(multiRes.statusCode, 200, `Multi org failed: ${JSON.stringify(multiRes.body)}`);
  assert.equal(multiRes.body.organizations.length, 3);
  const token = multiRes.body.token;

  // 3. Switch workspace to Beta Chemicals Pvt Ltd
  const targetOrgId = multiRes.body.organizations[1].companyId;
  const switchRes = mockRes();
  await orgManageHandler(
    {
      method: "POST",
      headers: { origin: "http://localhost:5173", authorization: `Bearer ${token}` },
      body: { action: "switch", companyId: targetOrgId },
    },
    switchRes
  );
  assert.equal(switchRes.statusCode, 200);
  assert.equal(switchRes.body.activeCompanyId, targetOrgId);
  console.log("✓ Multi-organisation registration (3 workspaces) & switching passed.");

  // 4. Add 4th organisation via Organisation Management without new login account
  const addRes = mockRes();
  await orgManageHandler(
    {
      method: "POST",
      headers: { origin: "http://localhost:5173", authorization: `Bearer ${token}` },
      body: {
        action: "add",
        organization: { companyName: "Delta Energy Pvt Ltd", primaryIndustry: "Renewable Energy", country: "India" },
      },
    },
    addRes
  );
  assert.equal(addRes.statusCode, 200);
  assert.equal(addRes.body.organizations.length, 4);
  console.log("✓ Add New Organisation via Organisation Management passed (4 workspaces).");
}

run().catch((e) => { console.error(e); process.exit(1); });
