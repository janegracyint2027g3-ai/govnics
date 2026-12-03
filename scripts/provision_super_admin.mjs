// scripts/provision_super_admin.mjs
// Idempotent server-side Super Admin provisioning script.
// Uses Supabase Auth Admin API (service-role) + public.admin_profiles.
// Run: node scripts/provision_super_admin.mjs

import bcrypt from "bcryptjs";
import { getSupabaseAdmin } from "../api/_lib/supabase.js";

const INITIAL_EMAIL = process.env.GOVENICS_SUPER_ADMIN_EMAIL || "admin@gmail.com";
const INITIAL_PASSWORD = process.env.GOVENICS_SUPER_ADMIN_INITIAL_PASSWORD || "admin123";
const BCRYPT_ROUNDS = 12;

export async function provisionSuperAdmin() {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new Error("Supabase is not configured. Check Project_URL and Secret_key in .env.");
  }

  // 1. Ensure SUPER_ADMIN role exists
  const { data: roleRow, error: roleErr } = await supabase
    .from("admin_roles")
    .select("id, role_code")
    .eq("role_code", "SUPER_ADMIN")
    .maybeSingle();

  if (roleErr || !roleRow) {
    throw new Error("admin_roles table or SUPER_ADMIN role not found. Apply migration 009_super_admin_portal_schema.sql first.");
  }

  // 2. Check if admin_profiles already has this email (idempotent)
  const { data: existingProfile } = await supabase
    .from("admin_profiles")
    .select("id, email, auth_user_id, role_code, must_change_password")
    .eq("email", INITIAL_EMAIL)
    .maybeSingle();

  if (existingProfile) {
    console.log(`[provision] Super Admin '${INITIAL_EMAIL}' already exists (id=${existingProfile.id}). Skipping duplicate creation.`);
    return existingProfile;
  }

  // 3. Create or locate user in Supabase Auth via Admin API
  let authUserId = null;
  try {
    const { data: listData } = await supabase.auth.admin.listUsers({ page: 1, perPage: 200 });
    const foundAuthUser = (listData?.users || []).find(
      (u) => (u.email || "").toLowerCase() === INITIAL_EMAIL.toLowerCase()
    );
    if (foundAuthUser) {
      authUserId = foundAuthUser.id;
    } else {
      const { data: createdAuth, error: createAuthErr } = await supabase.auth.admin.createUser({
        email: INITIAL_EMAIL,
        password: INITIAL_PASSWORD,
        email_confirm: true,
        user_metadata: { role: "SUPER_ADMIN", full_name: "GOVENICS Super Admin" },
      });
      if (createAuthErr) {
        console.warn("[provision] Supabase Auth createUser warning:", createAuthErr.message);
      } else {
        authUserId = createdAuth?.user?.id || null;
      }
    }
  } catch (err) {
    console.warn("[provision] Supabase Auth Admin API fallback:", err.message);
  }

  // 4. Insert into public.admin_profiles with bcrypt hash & must_change_password=true
  const passwordHash = await bcrypt.hash(INITIAL_PASSWORD, BCRYPT_ROUNDS);
  const { data: inserted, error: insertErr } = await supabase
    .from("admin_profiles")
    .insert({
      auth_user_id: authUserId,
      email: INITIAL_EMAIL,
      full_name: "GOVENICS Super Admin",
      password_hash: passwordHash,
      role_id: roleRow.id,
      role_code: "SUPER_ADMIN",
      status: "ACTIVE",
      must_change_password: true,
    })
    .select("id, email, role_code, status, must_change_password")
    .single();

  if (insertErr) {
    throw new Error(`Failed to provision admin_profiles: ${insertErr.message}`);
  }

  await supabase.from("admin_activity_logs").insert({
    activity_id: `ACT-PROV-${Date.now()}`,
    admin_user_id: inserted.id,
    admin_email: INITIAL_EMAIL,
    action: "SUPER_ADMIN_PROVISIONED",
    module: "auth",
    record_id: inserted.id,
    result: "SUCCESS",
    description: "Initial SUPER_ADMIN account provisioned idempotently.",
  });

  console.log("[provision] Provisioned Super Admin:", inserted);
  return inserted;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("provision_super_admin.mjs")) {
  provisionSuperAdmin()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[provision] Error:", err.message);
      process.exit(1);
    });
}
