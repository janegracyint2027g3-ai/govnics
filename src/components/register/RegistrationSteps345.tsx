// src/components/register/RegistrationSteps345.tsx
import React, { useState } from "react";
import {
  Building2,
  PlusCircle,
  Trash2,
  Edit3,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Sparkles,
  MapPin,
  Briefcase,
} from "lucide-react";

export interface AdditionalOrgItem {
  id: string;
  companyName: string;
  entityType: string;
  cinOrLlpin: string;
  registeredAddress: string;
  state: string;
  city: string;
  country: string;
  primaryIndustry: string;
  secondaryIndustries: string;
  businessActivities: string;
  mcaClassification: string;
  nicCode: string;
  employeeCount: string;
  turnoverRange: string;
  establishmentsCount: string;
  gstDetails: string;
}

const EMPTY_ORG: Omit<AdditionalOrgItem, "id"> = {
  companyName: "",
  entityType: "Private Limited",
  cinOrLlpin: "",
  registeredAddress: "",
  state: "",
  city: "",
  country: "India",
  primaryIndustry: "Manufacturing & Industrial",
  secondaryIndustries: "",
  businessActivities: "",
  mcaClassification: "",
  nicCode: "",
  employeeCount: "",
  turnoverRange: "10 Cr - 50 Cr",
  establishmentsCount: "1",
  gstDetails: "",
};

interface Step3Props {
  managesMultiple: boolean;
  setManagesMultiple: (val: boolean) => void;
  additionalOrgs: AdditionalOrgItem[];
  setAdditionalOrgs: React.Dispatch<React.SetStateAction<AdditionalOrgItem[]>>;
  onBack: () => void;
  onContinue: () => void;
}

export const RegistrationStep3MultiOrg: React.FC<Step3Props> = ({
  managesMultiple,
  setManagesMultiple,
  additionalOrgs,
  setAdditionalOrgs,
  onBack,
  onContinue,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Omit<AdditionalOrgItem, "id">>(EMPTY_ORG);
  const [formErr, setFormErr] = useState<string | null>(null);

  const handleSaveOrg = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.companyName.trim()) {
      setFormErr("Organisation / Company Name is required.");
      return;
    }
    setFormErr(null);
    if (editingId) {
      setAdditionalOrgs((prev) =>
        prev.map((o) => (o.id === editingId ? { ...draft, id: editingId } : o))
      );
    } else {
      setAdditionalOrgs((prev) => [...prev, { ...draft, id: `org-${Date.now()}` }]);
    }
    setDraft(EMPTY_ORG);
    setEditingId(null);
    setShowForm(false);
  };

  const handleEdit = (org: AdditionalOrgItem) => {
    const { id, ...rest } = org;
    setDraft(rest);
    setEditingId(id);
    setShowForm(true);
  };

  const handleRemove = (id: string) => {
    setAdditionalOrgs((prev) => prev.filter((o) => o.id !== id));
  };

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs space-y-5 text-left animate-fade-in">
      <div>
        <span className="text-[10px] font-black uppercase tracking-wider text-blue-600">
          Step 3 · Multiple Organisation Management
        </span>
        <h3 className="text-lg font-black text-slate-900 font-heading mt-0.5">
          Do you manage or own multiple organisations?
        </h3>
        <p className="text-xs text-slate-500 mt-1">
          One GOVENICS account can manage multiple separate legal entities with isolated compliance workspaces.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            setManagesMultiple(false);
            setShowForm(false);
          }}
          className={`p-4 rounded-xl border text-left transition-all ${
            !managesMultiple
              ? "bg-blue-50 border-blue-600 ring-1 ring-blue-600"
              : "bg-white border-slate-200 hover:border-slate-300"
          }`}
        >
          <div className="text-xs font-black text-slate-900">No, I manage only one organisation.</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Proceed directly to Review &amp; Confirmation with your Step 2 organisation.
          </div>
        </button>

        <button
          type="button"
          onClick={() => setManagesMultiple(true)}
          className={`p-4 rounded-xl border text-left transition-all ${
            managesMultiple
              ? "bg-blue-50 border-blue-600 ring-1 ring-blue-600"
              : "bg-white border-slate-200 hover:border-slate-300"
          }`}
        >
          <div className="text-xs font-black text-slate-900">Yes, I manage multiple organisations.</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Add additional legal entities under the same login account.
          </div>
        </button>
      </div>

      {managesMultiple && (
        <div className="space-y-4 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-black text-slate-900">
              Add Your Additional Organisations ({additionalOrgs.length})
            </h4>
            {!showForm && (
              <button
                type="button"
                onClick={() => {
                  setDraft(EMPTY_ORG);
                  setEditingId(null);
                  setShowForm(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>+ Add Another Organisation</span>
              </button>
            )}
          </div>

          {additionalOrgs.length > 0 && (
            <div className="space-y-2">
              {additionalOrgs.map((org) => (
                <div
                  key={org.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-black text-slate-900">{org.companyName}</div>
                    <div className="text-[11px] text-slate-500">
                      {org.entityType} · {org.primaryIndustry} · {[org.city, org.state, org.country].filter(Boolean).join(", ")}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleEdit(org)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-600"
                      title="Edit"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(org.id)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-rose-600"
                      title="Remove"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {showForm && (
            <form onSubmit={handleSaveOrg} className="p-4 rounded-xl border border-blue-200 bg-blue-50/30 space-y-3">
              <div className="text-xs font-black text-blue-900">
                {editingId ? "Edit Additional Organisation" : "New Additional Organisation Details"}
              </div>
              {formErr && <p className="text-xs font-bold text-rose-700">{formErr}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input type="text" placeholder="Organisation / Company Name *" value={draft.companyName} onChange={(e) => setDraft({ ...draft, companyName: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white" />
                <select value={draft.entityType} onChange={(e) => setDraft({ ...draft, entityType: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
                  <option value="Private Limited">Private Limited</option>
                  <option value="Public Limited">Public Limited</option>
                  <option value="LLP">LLP</option>
                  <option value="OPC">One Person Company (OPC)</option>
                  <option value="Partnership / Proprietorship">Partnership / Proprietorship</option>
                </select>
                <input type="text" placeholder="CIN / LLPIN (where applicable)" value={draft.cinOrLlpin} onChange={(e) => setDraft({ ...draft, cinOrLlpin: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white" />
                <input type="text" placeholder="Registered Address" value={draft.registeredAddress} onChange={(e) => setDraft({ ...draft, registeredAddress: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white" />
                <input type="text" placeholder="State" value={draft.state} onChange={(e) => setDraft({ ...draft, state: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white" />
                <input type="text" placeholder="City" value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white" />
                <input type="text" placeholder="Country" value={draft.country} onChange={(e) => setDraft({ ...draft, country: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white" />
                <input type="text" placeholder="Primary Industry" value={draft.primaryIndustry} onChange={(e) => setDraft({ ...draft, primaryIndustry: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white" />
                <input type="text" placeholder="Secondary Industries / Business Activities" value={draft.businessActivities} onChange={(e) => setDraft({ ...draft, businessActivities: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white" />
                <input type="text" placeholder="MCA / NIC Classification" value={draft.mcaClassification} onChange={(e) => setDraft({ ...draft, mcaClassification: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white" />
                <input type="number" placeholder="Employee Count" value={draft.employeeCount} onChange={(e) => setDraft({ ...draft, employeeCount: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white" />
                <input type="text" placeholder="Annual Turnover Range" value={draft.turnoverRange} onChange={(e) => setDraft({ ...draft, turnoverRange: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white" />
                <input type="number" placeholder="Number of Establishments" value={draft.establishmentsCount} onChange={(e) => setDraft({ ...draft, establishmentsCount: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white" />
                <input type="text" placeholder="GST Registration Details (GSTIN)" value={draft.gstDetails} onChange={(e) => setDraft({ ...draft, gstDetails: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowForm(false)} className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold">
                  {editingId ? "Update Organisation" : "Save Organisation"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-slate-900">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Organisation Details
        </button>
        <button type="button" onClick={onContinue} className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5">
          <span>Continue to Review</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

interface Step4Props {
  personal: { fullName: string; email: string; mobileNumber: string; userId: string };
  primaryOrg: { companyName: string; industrySector: string; subIndustry: string; country: string; state: string; city: string; companySize: string; businessOperations: string[] };
  additionalOrgs: AdditionalOrgItem[];
  confirmed: boolean;
  setConfirmed: (v: boolean) => void;
  isSubmitting: boolean;
  onEditStep: (step: "basic" | "company" | "multi_org") => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const RegistrationStep4Review: React.FC<Step4Props> = ({
  personal,
  primaryOrg,
  additionalOrgs,
  confirmed,
  setConfirmed,
  isSubmitting,
  onEditStep,
  onSubmit,
}) => {
  return (
    <form onSubmit={onSubmit} className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs space-y-5 text-left animate-fade-in">
      <div>
        <span className="text-[10px] font-black uppercase tracking-wider text-blue-600">
          Step 4 · Review &amp; Confirmation
        </span>
        <h3 className="text-lg font-black text-slate-900 font-heading mt-0.5">
          Review Your Registration Details
        </h3>
      </div>

      {/* Personal Details */}
      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-1.5">
        <div className="flex justify-between items-center">
          <span className="text-xs font-black text-slate-900">Personal Details (Step 1)</span>
          <button type="button" onClick={() => onEditStep("basic")} className="text-[11px] font-bold text-blue-600 hover:underline">
            Edit
          </button>
        </div>
        <div className="text-xs text-slate-600">
          <strong>{personal.fullName}</strong> · @{personal.userId} · {personal.email} · {personal.mobileNumber}
        </div>
      </div>

      {/* Primary Organisation */}
      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-1.5">
        <div className="flex justify-between items-center">
          <span className="text-xs font-black text-slate-900">Primary Organisation (Step 2)</span>
          <button type="button" onClick={() => onEditStep("company")} className="text-[11px] font-bold text-blue-600 hover:underline">
            Edit
          </button>
        </div>
        <div className="text-xs text-slate-600">
          <strong>{primaryOrg.companyName}</strong> · {primaryOrg.industrySector} {primaryOrg.subIndustry ? `(${primaryOrg.subIndustry})` : ""} · {[primaryOrg.city, primaryOrg.state, primaryOrg.country].filter(Boolean).join(", ")} · {primaryOrg.companySize}
        </div>
      </div>

      {/* Additional Organisations */}
      {additionalOrgs.length > 0 && (
        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
          <div className="flex justify-between items-center">
            <span className="text-xs font-black text-slate-900">
              Additional Organisations ({additionalOrgs.length})
            </span>
            <button type="button" onClick={() => onEditStep("multi_org")} className="text-[11px] font-bold text-blue-600 hover:underline">
              Edit
            </button>
          </div>
          {additionalOrgs.map((o) => (
            <div key={o.id} className="text-xs text-slate-700 border-t border-slate-200/70 pt-1.5">
              <strong>{o.companyName}</strong> ({o.entityType}) · {o.primaryIndustry} · {[o.city, o.state, o.country].filter(Boolean).join(", ")}
            </div>
          ))}
        </div>
      )}

      <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="mt-0.5 rounded text-blue-600"
        />
        <span>
          I confirm that the information provided is accurate and that I am authorised to register or request access to these organisations.
        </span>
      </label>

      <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
        <button type="button" onClick={() => onEditStep("multi_org")} className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-slate-900">
          <ArrowLeft className="w-3.5 h-3.5" /> Back
        </button>
        <button
          type="submit"
          disabled={isSubmitting || !confirmed}
          className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-black shadow-md shadow-blue-500/20 flex items-center gap-1.5"
        >
          <span>{isSubmitting ? "Completing Registration..." : "Complete Registration"}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </form>
  );
};

interface Step5Props {
  fullName: string;
  organizations: any[];
  onOpenWorkspace: (companyId?: string) => void;
}

export const RegistrationStep5Success: React.FC<Step5Props> = ({
  fullName,
  organizations,
  onOpenWorkspace,
}) => {
  const hasMultiple = organizations.length > 1;

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-8 shadow-xs text-center space-y-5 animate-fade-in">
      <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
        <CheckCircle2 className="w-8 h-8" />
      </div>

      <div className="space-y-1.5">
        <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 rounded-full text-[10px] font-black uppercase tracking-wider">
          Registration Complete
        </span>
        <h3 className="text-2xl font-black text-slate-900 font-heading">
          Welcome to GOVENICS, {fullName}!
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          {hasMultiple
            ? `Your account and ${organizations.length} isolated organisation compliance workspaces are ready. Select an organisation below to open its workspace.`
            : "Your organisation workspace has been provisioned successfully."}
        </p>
      </div>

      {hasMultiple ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left pt-2">
          {organizations.map((org) => (
            <div key={org.companyId} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
              <div className="flex items-center gap-2 text-xs font-black text-slate-900">
                <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="truncate">{org.companyName}</span>
              </div>
              <div className="text-[11px] text-slate-600 flex items-center gap-1">
                <Briefcase className="w-3 h-3 text-slate-400" />
                <span className="truncate">{org.industrySector || "Enterprise"}</span>
              </div>
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <MapPin className="w-3 h-3 text-slate-400" />
                <span className="truncate">{[org.city, org.state, org.country].filter(Boolean).join(", ") || "India"}</span>
              </div>
              <button
                type="button"
                onClick={() => onOpenWorkspace(org.companyId)}
                className="w-full mt-2 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
              >
                Open Workspace
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row gap-2.5 max-w-md mx-auto pt-2">
          <button
            type="button"
            onClick={() => onOpenWorkspace(organizations[0]?.companyId)}
            className="flex-1 py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md shadow-blue-500/20 flex items-center justify-center gap-1.5"
          >
            <Sparkles className="w-4 h-4" />
            <span>Open Workspace</span>
          </button>
        </div>
      )}
    </div>
  );
};
