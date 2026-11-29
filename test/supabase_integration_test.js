// test/supabase_integration_test.js
// Verifies Supabase connectivity, health check, and schema readiness.

import { checkSupabaseHealth, getSupabaseAdmin } from "../api/_lib/supabase.js";

async function runTests() {
  console.log("=== GOVENICS Supabase Integration Tests ===");

  // 1. Health check
  const health = await checkSupabaseHealth();
  console.log("1. Supabase Health:", health);
  if (!health.ok) {
    console.error("FAILED: Supabase health check failed.");
    process.exit(1);
  }

  // 2. Schema check (checks if 001_initial_grc_schema.sql has been applied)
  const sb = getSupabaseAdmin();
  const tables = ["leads", "consultation_requests", "strategy_sessions", "traffic_analytics", "user_sessions"];
  let schemaApplied = true;
  for (const t of tables) {
    const { error } = await sb.from(t).select("id").limit(1);
    if (error) {
      console.log(`   Table [${t}]: NOT READY (${error.message})`);
      schemaApplied = false;
    } else {
      console.log(`   Table [${t}]: READY`);
    }
  }

  console.log(schemaApplied ? "ALL TABLES READY." : "PENDING: Run supabase/migrations/001_initial_grc_schema.sql in Supabase SQL Editor.");
}

runTests();

