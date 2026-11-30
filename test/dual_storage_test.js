// test/dual_storage_test.js
// Live Dual-Storage Integration Test (Supabase PostgreSQL + Google Sheets)
// Usage: node --env-file=.env test/dual_storage_test.js

import assert from "assert";
import crypto from "crypto";
import { getSupabaseAdmin } from "../api/_lib/supabase.js";
import {
  writeDualRecord,
  getSyncStatusSummary,
  retryPendingSyncJobs,
  postToGoogleSheets,
} from "../api/_lib/dualStorageService.js";
import handleSupabaseSubmit from "../api/_handlers/supabase/submit.js";
import handleSyncStatus from "../api/_handlers/supabase/sync-status.js";

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(k, v) {
      this.headers[k] = v;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

async function main() {
  console.log("=== GOVENICS Dual-Storage Integration Test ===");
  const supabase = getSupabaseAdmin();
  assert(supabase, "Supabase admin client must be configured");

  const cleanupIds = [];

  try {
    // 1. Submit a contact enquiry via /api/supabase/submit handler
    const contactId = crypto.randomUUID();
    const req1 = {
      method: "POST",
      headers: { "x-forwarded-for": "127.0.0.1" },
      body: {
        sheetName: "ContactForm",
        recordId: contactId,
        fullName: "DualTest Contact User",
        email: "dualtest-contact@example.com",
        company: "GOVENICS QA",
        requirement: "Automated Dual-Storage Verification",
        leadSource: "Dual-Storage Test",
      },
    };
    const res1 = createMockRes();
    await handleSupabaseSubmit(req1, res1);
    assert.strictEqual(res1.statusCode, 201, `Contact submit failed: ${JSON.stringify(res1.body)}`);
    assert.strictEqual(res1.body.id, contactId);
    assert.strictEqual(res1.body.syncStatus, "synced", `Expected synced, got: ${JSON.stringify(res1.body)}`);
    cleanupIds.push({ table: "leads", id: contactId });
    console.log("  ✓ [1-3] ContactForm dual-write succeeded (Supabase + Google Sheets):", contactId);

    // 2. Verify record in Supabase
    const { data: sbLead, error: sbLeadErr } = await supabase
      .from("leads")
      .select("id, full_name, source_worksheet, source_record_id")
      .eq("id", contactId)
      .single();
    assert(!sbLeadErr && sbLead, `Supabase contact lookup failed: ${sbLeadErr?.message}`);
    assert.strictEqual(sbLead.source_record_id, contactId);
    console.log("  ✓ [2] Verified ContactForm record in Supabase:", sbLead.id);

    // 4-5. Submit a consultation request and verify both destinations
    const consultId = crypto.randomUUID();
    const req2 = {
      method: "POST",
      headers: { "x-forwarded-for": "127.0.0.1" },
      body: {
        sheetName: "Consultation_Requests",
        recordId: consultId,
        fullName: "DualTest Consult User",
        email: "dualtest-consult@example.com",
        company: "GOVENICS QA",
        auditScope: "ISO 27001 + DPDP",
      },
    };
    const res2 = createMockRes();
    await handleSupabaseSubmit(req2, res2);
    assert.strictEqual(res2.statusCode, 201, `Consult submit failed: ${JSON.stringify(res2.body)}`);
    assert.strictEqual(res2.body.syncStatus, "synced", `Expected synced, got: ${JSON.stringify(res2.body)}`);
    cleanupIds.push({ table: "consultation_requests", id: consultId });

    const { data: sbConsult, error: sbConsultErr } = await supabase
      .from("consultation_requests")
      .select("id, source_record_id")
      .eq("id", consultId)
      .single();
    assert(!sbConsultErr && sbConsult, "Supabase consultation lookup failed");
    console.log("  ✓ [4-5] Consultation_Requests dual-write verified in Supabase & Google Sheets:", consultId);

    // 6. Test duplicate prevention (re-submit same recordId)
    const resDup = createMockRes();
    await handleSupabaseSubmit(req1, resDup);
    assert.strictEqual(resDup.statusCode, 201);
    const { count: dupCount } = await supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("id", contactId);
    assert.strictEqual(dupCount, 1, `Duplicate row created! count=${dupCount}`);
    console.log("  ✓ [6] Duplicate prevention verified (count remains 1 for same recordId)");

    // 7-9. Simulate Google Sheets failure -> verify Supabase record retained -> retry succeeds
    const failTestId = crypto.randomUUID();
    const failRes = await writeDualRecord({
      target: "ContactForm",
      recordId: failTestId,
      supabaseRow: {
        full_name: "DualTest Outage Recovery",
        email: "dualtest-outage@example.com",
        requirement: "Simulated outage recovery test",
        lead_source: "Dual-Storage Outage Test",
      },
      rawBody: { test: "outage" },
      simulateSheetsFailure: true,
    });
    assert.strictEqual(failRes.success, true, "Supabase write must succeed even when Sheets fails");
    assert.strictEqual(failRes.syncStatus, "pending_retry");
    cleanupIds.push({ table: "leads", id: failTestId });

    const { data: retainedRow } = await supabase.from("leads").select("id").eq("id", failTestId).single();
    assert(retainedRow, "Supabase record must remain available during Sheets outage");
    console.log("  ✓ [7-8] Simulated Sheets failure: Supabase record retained, syncStatus=pending_retry");

    // Retry (if sync_jobs table exists, use retryPendingSyncJobs; otherwise verify direct postToGoogleSheets recovery)
    const statusBefore = await getSyncStatusSummary();
    if (statusBefore.outboxTableReady) {
      const retryRes = await retryPendingSyncJobs({ limit: 10, force: true });
      assert(retryRes.ok && retryRes.synced >= 1, `Expected retry to sync >=1 job, got: ${JSON.stringify(retryRes)}`);
      console.log("  ✓ [9] Pending sync_jobs retry succeeded:", retryRes);
    } else {
      const recoverRes = await postToGoogleSheets({
        sheetName: "ContactForm",
        "Record ID": failTestId,
        "Full Name": "DualTest Outage Recovery",
        Email: "dualtest-outage@example.com",
        Requirement: "Simulated outage recovery test",
      });
      assert(recoverRes.ok, `Fallback Sheets recovery failed: ${recoverRes.error}`);
      console.log("  ✓ [9] Recovery sync to Google Sheets succeeded (note: apply 003_sync_jobs_outbox.sql for persistent outbox)");
    }

    // 10. Verify synchronization monitoring endpoint
    const monReq = { method: "GET", url: "/api/supabase/sync-status" };
    const monRes = createMockRes();
    await handleSyncStatus(monReq, monRes);
    assert.strictEqual(monRes.statusCode, 200);
    assert.strictEqual(monRes.body.ok, true);
    console.log("  ✓ [10] Monitoring endpoint /api/supabase/sync-status verified:", JSON.stringify(monRes.body));

    console.log("\n✅ ALL 10 DUAL-STORAGE TESTS PASSED!");
  } finally {
    // Cleanup test records from Supabase
    for (const item of cleanupIds) {
      await supabase.from(item.table).delete().eq("id", item.id);
      try {
        await supabase.from("sync_jobs").delete().eq("record_id", item.id);
      } catch {
        // sync_jobs table may not be applied yet
      }
    }
    console.log("  ✓ Cleaned up temporary test records from Supabase.");
  }
}

main().catch((err) => {
  console.error("❌ Dual-Storage Test Failed:", err);
  process.exit(1);
});
