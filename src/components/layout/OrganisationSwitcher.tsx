// src/components/layout/OrganisationSwitcher.tsx
import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { Building2, ChevronDown, Check, PlusCircle, Settings } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export const OrganisationSwitcher: React.FC = () => {
  const { isAuthenticated, company, refreshUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [orgs, setOrgs] = useState<any[]>([]);
  const [switching, setSwitching] = useState(false);

  const fetchOrgs = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await fetch("/api/organizations/manage", { credentials: "include" });
      if (res.ok) {
        const j = await res.json();
        if (j.success) setOrgs(j.organizations || []);
      }
    } catch {
      /* non-fatal */
    }
  }, [isAuthenticated]);

  useEffect(() => {
    fetchOrgs();
  }, [fetchOrgs, company?.companyId]);

  if (!isAuthenticated) return null;

  const handleSwitch = async (companyId: string) => {
    setSwitching(true);
    try {
      const res = await fetch("/api/organizations/manage", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "switch", companyId }),
      });
      if (res.ok) {
        await refreshUser();
        await fetchOrgs();
        setOpen(false);
        window.location.reload();
      }
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#0C2D9C] border border-blue-200 text-xs font-bold transition-colors max-w-[200px]"
      >
        <Building2 className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">{company?.companyName || "Workspace"}</span>
        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-slate-200 z-50 overflow-hidden text-left">
          <div className="px-4 py-2.5 border-b border-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-400">
            My Organisations ({orgs.length || 1})
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
            {orgs.map((o) => {
              const active = o.companyId === company?.companyId;
              return (
                <button
                  key={o.companyId}
                  type="button"
                  disabled={switching}
                  onClick={() => handleSwitch(o.companyId)}
                  className="w-full text-left px-4 py-2.5 hover:bg-blue-50/60 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{o.companyName}</div>
                    <div className="text-[10px] text-slate-500 truncate">{o.role || "Member"} · {o.industrySector || "Enterprise"}</div>
                  </div>
                  {active && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                </button>
              );
            })}
          </div>
          <div className="p-2 border-t border-slate-100 bg-slate-50/70 space-y-1">
            <Link
              to="/organisation-management"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-[#0C2D9C] hover:bg-blue-100/60"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Add New Organisation</span>
            </Link>
            <Link
              to="/organisation-management"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-200/60"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Organisation Management</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};
