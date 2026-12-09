// src/pages/OrganisationManagementPage.tsx
import React, { useState, useEffect, useCallback } from "react";
import { Layout } from "@/components/layout/Layout";
import { useAuth } from "@/context/AuthContext";
import { Building2, PlusCircle, Users, ShieldCheck, CheckCircle2, ArrowRight } from "lucide-react";

export default function OrganisationManagementPage() {
  const { company, refreshUser } = useAuth();
  const [section, setSection] = useState<"orgs" | "add" | "details" | "members" | "roles">("orgs");
  const [orgs, setOrgs] = useState<any[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const [newOrg, setNewOrg] = useState({
    companyName: "",
    entityType: "Private Limited",
    cinOrLlpin: "",
    registeredAddress: "",
    state: "",
    city: "",
    country: "India",
    primaryIndustry: "Manufacturing & Industrial",
    businessActivities: "",
    mcaClassification: "",
    nicCode: "",
    employeeCount: "",
    turnoverRange: "10 Cr - 50 Cr",
    establishmentsCount: "1",
    gstDetails: "",
  });

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("Compliance Officer");

  const loadData = useCallback(async () => {
    const res = await fetch("/api/organizations/manage", { credentials: "include" });
    if (res.ok) {
      const j = await res.json();
      if (j.success) {
        setOrgs(j.organizations || []);
        setMembers(j.members || []);
      }
    }
  }, []);

  useEffect(() => {
    document.title = "Organisation Management | GOVENICS";
    loadData();
  }, [loadData]);

  const handleSwitch = async (companyId: string) => {
    const res = await fetch("/api/organizations/manage", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "switch", companyId }),
    });
    if (res.ok) {
      await refreshUser();
      await loadData();
      setToast("Workspace switched.");
    }
  };

  const handleAddOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrg.companyName.trim()) return;
    const res = await fetch("/api/organizations/manage", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", organization: newOrg }),
    });
    if (res.ok) {
      setToast(`Organisation "${newOrg.companyName}" added to your account.`);
      setNewOrg({ ...newOrg, companyName: "", cinOrLlpin: "", gstDetails: "" });
      setSection("orgs");
      await loadData();
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    const res = await fetch("/api/organizations/manage", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "addMember",
        companyId: company?.companyId,
        member: { email: inviteEmail, role: inviteRole },
      }),
    });
    if (res.ok) {
      setInviteEmail("");
      setToast("Member invited to active organisation.");
      await loadData();
    }
  };

  return (
    <Layout>
      <div className="min-h-screen bg-slate-50 pt-24 pb-16 px-4 sm:px-6 lg:px-8 text-left">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="bg-slate-900 text-white rounded-2xl p-6">
            <h1 className="text-2xl font-black font-heading">Organisation Management</h1>
            <p className="text-xs text-slate-300 mt-1">
              Manage your organisations, add new legal entities, and configure organisation-level members and roles.
            </p>
          </div>

          {toast && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>{toast}</span>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl p-1.5 flex flex-wrap gap-1">
            {[
              { id: "orgs", label: "1. My Organisations", icon: Building2 },
              { id: "add", label: "2. Add New Organisation", icon: PlusCircle },
              { id: "details", label: "3. Organisation Details", icon: Building2 },
              { id: "members", label: "4. Members", icon: Users },
              { id: "roles", label: "5. Roles & Permissions", icon: ShieldCheck },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setSection(t.id as any)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold ${
                    section === t.id ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {section === "orgs" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {orgs.map((o) => (
                <div key={o.companyId} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
                  <div className="flex justify-between items-start">
                    <div className="text-sm font-black text-slate-900">{o.companyName}</div>
                    {o.companyId === company?.companyId && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600">{o.industrySector} · {[o.city, o.state, o.country].filter(Boolean).join(", ")}</div>
                  <div className="text-[11px] text-slate-500">Role: {o.role}</div>
                  <button
                    onClick={() => handleSwitch(o.companyId)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold mt-2"
                  >
                    <span>Open Workspace</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {section === "add" && (
            <form onSubmit={handleAddOrg} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h2 className="text-sm font-black text-slate-900">Add New Organisation (Same Account)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input type="text" required placeholder="Organisation / Company Name *" value={newOrg.companyName} onChange={(e) => setNewOrg({ ...newOrg, companyName: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl" />
                <input type="text" placeholder="Legal Entity Type (e.g., Private Limited)" value={newOrg.entityType} onChange={(e) => setNewOrg({ ...newOrg, entityType: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl" />
                <input type="text" placeholder="CIN / LLPIN" value={newOrg.cinOrLlpin} onChange={(e) => setNewOrg({ ...newOrg, cinOrLlpin: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl" />
                <input type="text" placeholder="Registered Address" value={newOrg.registeredAddress} onChange={(e) => setNewOrg({ ...newOrg, registeredAddress: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl" />
                <input type="text" placeholder="State" value={newOrg.state} onChange={(e) => setNewOrg({ ...newOrg, state: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl" />
                <input type="text" placeholder="City" value={newOrg.city} onChange={(e) => setNewOrg({ ...newOrg, city: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl" />
                <input type="text" placeholder="Primary Industry" value={newOrg.primaryIndustry} onChange={(e) => setNewOrg({ ...newOrg, primaryIndustry: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl" />
                <input type="text" placeholder="GST Registration Details" value={newOrg.gstDetails} onChange={(e) => setNewOrg({ ...newOrg, gstDetails: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl" />
              </div>
              <button type="submit" className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold">
                Create Organisation Workspace
              </button>
            </form>
          )}

          {section === "details" && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2 text-xs">
              <h2 className="text-sm font-black text-slate-900">Active Organisation Details</h2>
              <div><strong>Name:</strong> {company?.companyName}</div>
              <div><strong>Industry:</strong> {company?.industrySector}</div>
              <div><strong>Location:</strong> {[company?.city, company?.state, company?.country].filter(Boolean).join(", ")}</div>
              <div><strong>Size:</strong> {company?.companySize}</div>
            </div>
          )}

          {section === "members" && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <h2 className="text-sm font-black text-slate-900">Organisation Members ({members.length})</h2>
              <form onSubmit={handleInvite} className="flex flex-col sm:flex-row gap-2">
                <input type="email" required placeholder="Member email..." value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl" />
                <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
                  <option value="Organization Administrator">Organization Administrator</option>
                  <option value="Chief Compliance Officer">Chief Compliance Officer</option>
                  <option value="Financial Compliance Officer">Financial Compliance Officer</option>
                  <option value="Compliance Officer">Compliance Officer</option>
                  <option value="Read-only Auditor">Read-only Auditor</option>
                </select>
                <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">Invite Member</button>
              </form>
              <div className="divide-y divide-slate-100">
                {members.map((m, i) => (
                  <div key={i} className="py-2.5 flex justify-between text-xs">
                    <span><strong>{m.fullName}</strong> ({m.email})</span>
                    <span className="font-bold text-blue-700">{m.role} · {m.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === "roles" && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2 text-xs">
              <h2 className="text-sm font-black text-slate-900">Organisation Roles &amp; Permissions</h2>
              <p className="text-slate-600">
                Permissions are isolated per organisation workspace. Switching organisations dynamically loads that organisation&apos;s own compliance records, roles, and permissions.
              </p>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
