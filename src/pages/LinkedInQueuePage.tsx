import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  History,
  MapPin,
  RefreshCw,
  Send,
  ShieldCheck,
  SkipForward,
  UserCheck,
  Users,
  XCircle,
} from "lucide-react";

type OutreachStatus =
  | "NEW"
  | "READY"
  | "OPENED"
  | "SENT"
  | "PENDING"
  | "ACCEPTED"
  | "ALREADY_CONNECTED"
  | "SKIPPED"
  | "INVALID"
  | "WITHDRAWN";

type ActionType =
  | "OPEN_PROFILE"
  | "MARK_SENT"
  | "MARK_PENDING"
  | "MARK_ACCEPTED"
  | "ALREADY_CONNECTED"
  | "SKIP"
  | "INVALID_PROFILE"
  | "WITHDRAW"
  | "RESET_READY";

interface Prospect {
  id: string;
  record_id: string;
  worksheet_name: string;
  full_name: string;
  company: string;
  designation?: string | null;
  industry?: string | null;
  location?: string | null;
  linkedin_url: string;
  outreach_status: OutreachStatus;
  queue_position: number;
  notes?: string | null;
  opened_at?: string | null;
  sent_at?: string | null;
  created_at: string;
  updated_at: string;
}

interface OutreachStats {
  total_imported: number;
  new: number;
  ready: number;
  opened: number;
  sent: number;
  pending: number;
  accepted: number;
  already_connected: number;
  skipped: number;
  invalid: number;
  withdrawn: number;
  storage_mode: string;
}

interface HistoryItem {
  id: string;
  prospect_id: string;
  previous_status?: string | null;
  new_status: string;
  action_type: string;
  action_timestamp: string;
  performed_by: string;
  notes?: string | null;
}

interface ImportSummary {
  worksheet: string;
  requested_limit: number;
  scanned_rows: number;
  imported_count: number;
  duplicate_count: number;
  validation_error_count: number;
  storage_mode: string;
  duplicates: string[];
  validation_errors: { row_number: number; record_id?: string | null; reason: string }[];
}

const STATUS_STYLES: Record<OutreachStatus, { bg: string; text: string; border: string }> = {
  NEW: { bg: "bg-slate-100", text: "text-slate-700", border: "border-slate-200" },
  READY: { bg: "bg-blue-50", text: "text-[#0C2D9C]", border: "border-blue-200" },
  OPENED: { bg: "bg-sky-50", text: "text-sky-700", border: "border-sky-200" },
  SENT: { bg: "bg-indigo-50", text: "text-indigo-700", border: "border-indigo-200" },
  PENDING: { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200" },
  ACCEPTED: { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200" },
  ALREADY_CONNECTED: { bg: "bg-teal-50", text: "text-teal-700", border: "border-teal-200" },
  SKIPPED: { bg: "bg-slate-100", text: "text-slate-600", border: "border-slate-200" },
  INVALID: { bg: "bg-rose-50", text: "text-rose-700", border: "border-rose-200" },
  WITHDRAWN: { bg: "bg-orange-50", text: "text-orange-700", border: "border-orange-200" },
};

const ELIGIBLE_QUEUE_STATUSES: OutreachStatus[] = ["NEW", "READY", "OPENED"];

export default function LinkedInQueuePage() {
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [stats, setStats] = useState<OutreachStats | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notes, setNotes] = useState<string>("");
  const [operatorName, setOperatorName] = useState<string>("operator");
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);

  const loadAll = useCallback(async () => {
    setErrorMsg(null);
    try {
      const [pRes, sRes, hRes] = await Promise.all([
        fetch("/api/linkedin/prospects"),
        fetch("/api/linkedin/stats"),
        fetch("/api/linkedin/history?limit=25"),
      ]);
      if (!pRes.ok || !sRes.ok || !hRes.ok) {
        throw new Error("Unable to reach LinkedIn Queue API service");
      }
      const [pJson, sJson, hJson] = await Promise.all([pRes.json(), sRes.json(), hRes.json()]);
      const list: Prospect[] = pJson.prospects || [];
      setProspects(list);
      setStats(sJson);
      setHistory(hJson.history || []);

      setSelectedId((prev) => {
        if (prev && list.some((item) => item.id === prev)) return prev;
        const firstEligible = list.find((item) => ELIGIBLE_QUEUE_STATUSES.includes(item.outreach_status));
        return firstEligible?.id || list[0]?.id || null;
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load LinkedIn queue data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const currentProspect = useMemo(
    () => prospects.find((p) => p.id === selectedId) || null,
    [prospects, selectedId]
  );

  useEffect(() => {
    setNotes(currentProspect?.notes || "");
  }, [currentProspect?.id, currentProspect?.notes]);

  const prospectIndex = useMemo(() => {
    if (!currentProspect) return -1;
    return prospects.findIndex((p) => p.id === currentProspect.id);
  }, [prospects, currentProspect]);

  const prospectLookup = useMemo(() => {
    const map = new Map<string, Prospect>();
    for (const p of prospects) map.set(p.id, p);
    return map;
  }, [prospects]);

  const moveToNextEligible = useCallback(
    (afterId?: string | null, listOverride?: Prospect[]) => {
      const list = listOverride || prospects;
      if (list.length === 0) return;
      const startIdx = afterId ? list.findIndex((p) => p.id === afterId) : prospectIndex;
      for (let offset = 1; offset <= list.length; offset++) {
        const candidate = list[(startIdx + offset) % list.length];
        if (ELIGIBLE_QUEUE_STATUSES.includes(candidate.outreach_status)) {
          setSelectedId(candidate.id);
          return;
        }
      }
      if (startIdx >= 0 && startIdx + 1 < list.length) {
        setSelectedId(list[startIdx + 1].id);
      }
    },
    [prospects, prospectIndex]
  );

  const handleImportBatch = async () => {
    setBusyAction("IMPORT");
    setErrorMsg(null);
    try {
      const res = await fetch("/api/linkedin/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ worksheet: "AA01", limit: 5, dry_run: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.detail || "Excel import failed");
      }
      setImportSummary(data);
      await loadAll();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to import AA01 batch");
    } finally {
      setBusyAction(null);
    }
  };

  const handleAction = async (actionType: ActionType, advanceAfter = false) => {
    if (!currentProspect) return;
    setBusyAction(actionType);
    setErrorMsg(null);

    // Open normal HTTPS LinkedIn URL in a new tab without any JS injection or scraping
    if (actionType === "OPEN_PROFILE") {
      window.open(currentProspect.linkedin_url, "_blank", "noopener,noreferrer");
    }

    try {
      const res = await fetch(`/api/linkedin/prospects/${currentProspect.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action_type: actionType,
          performed_by: operatorName.trim() || "operator",
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.detail || "Action update failed");
      }
      const updatedProspect: Prospect = data.prospect;
      const updatedList = prospects.map((p) => (p.id === updatedProspect.id ? updatedProspect : p));
      setProspects(updatedList);

      const [sRes, hRes] = await Promise.all([
        fetch("/api/linkedin/stats"),
        fetch("/api/linkedin/history?limit=25"),
      ]);
      if (sRes.ok) setStats(await sRes.json());
      if (hRes.ok) {
        const hJson = await hRes.json();
        setHistory(hJson.history || []);
      }

      if (advanceAfter) {
        moveToNextEligible(updatedProspect.id, updatedList);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to record action");
    } finally {
      setBusyAction(null);
    }
  };

  const kpiCards = [
    { label: "Total Imported", value: stats?.total_imported ?? 0, tone: "border-blue-200 bg-blue-50/70 text-[#0C2D9C]" },
    { label: "Ready", value: stats?.ready ?? 0, tone: "border-sky-200 bg-sky-50/70 text-sky-800" },
    { label: "Opened", value: stats?.opened ?? 0, tone: "border-cyan-200 bg-cyan-50/70 text-cyan-800" },
    { label: "Sent", value: stats?.sent ?? 0, tone: "border-indigo-200 bg-indigo-50/70 text-indigo-800" },
    { label: "Pending", value: stats?.pending ?? 0, tone: "border-amber-200 bg-amber-50/70 text-amber-800" },
    { label: "Accepted", value: stats?.accepted ?? 0, tone: "border-emerald-200 bg-emerald-50/70 text-emerald-800" },
    { label: "Already Connected", value: stats?.already_connected ?? 0, tone: "border-teal-200 bg-teal-50/70 text-teal-800" },
    { label: "Skipped", value: stats?.skipped ?? 0, tone: "border-slate-200 bg-slate-50 text-slate-700" },
  ];

  return (
    <div className="min-h-screen bg-white text-slate-900 font-sans">
      {/* Top Enterprise Header */}
      <header className="border-b border-blue-100 bg-[#0C2D9C] text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-4">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-blue-50 hover:bg-white/20 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              GOVENICS Home
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-sky-300" />
                <h1 className="text-lg font-bold tracking-tight">
                  GOVENICS — LinkedIn Connection Queue
                </h1>
              </div>
              <p className="text-xs text-blue-100">
                Browser-Assisted Sequential Outreach • EEPC Worksheet AA01 (Human-in-the-Loop)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-blue-50">
              Storage: {stats?.storage_mode === "supabase" ? "Supabase PostgreSQL" : "Local SQLite Fallback"}
            </span>
            <button
              type="button"
              onClick={handleImportBatch}
              disabled={busyAction === "IMPORT"}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-[#0C2D9C] shadow-sm hover:bg-blue-50 disabled:opacity-60 transition"
            >
              <FileSpreadsheet className="h-4 w-4" />
              {busyAction === "IMPORT" ? "Importing AA01..." : "Import First 5 (AA01)"}
            </button>
            <button
              type="button"
              onClick={loadAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 px-3 py-2 text-xs font-medium text-white hover:bg-white/10 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        {/* Safety Compliance Banner */}
        <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-sm text-[#0C2D9C]">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0C2D9C]" />
          <div>
            <span className="font-semibold">Operator-Controlled Workflow:</span> Clicking{" "}
            <span className="font-semibold">Open Profile</span> launches the standard HTTPS LinkedIn URL in a
            normal browser tab with no JavaScript injection or scraping. You manually review and send the
            invitation on LinkedIn, then click <span className="font-semibold">Mark Sent</span> to record it.
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {importSummary && (
          <div className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#0C2D9C]">
                AA01 Import Result — Batch Limit {importSummary.requested_limit}
              </h2>
              <button
                type="button"
                onClick={() => setImportSummary(null)}
                className="text-xs text-slate-500 hover:text-slate-700"
              >
                Dismiss
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-700">
              <span>Scanned: <strong>{importSummary.scanned_rows}</strong></span>
              <span>Imported: <strong className="text-emerald-700">{importSummary.imported_count}</strong></span>
              <span>Duplicates Skipped: <strong className="text-amber-700">{importSummary.duplicate_count}</strong></span>
              <span>Validation Errors: <strong className="text-rose-700">{importSummary.validation_error_count}</strong></span>
            </div>
          </div>
        )}

        {/* 8 KPI Cards */}
        <section aria-label="Outreach KPIs" className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {kpiCards.map((card) => (
            <div
              key={card.label}
              className={`rounded-xl border p-3.5 shadow-sm transition ${card.tone}`}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider opacity-80">
                {card.label}
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums">{card.value}</div>
            </div>
          ))}
        </section>

        {/* Sequential Processing Panel + Queue List */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sequential Processing Panel */}
          <section className="lg:col-span-7 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-[#0C2D9C]">Sequential Processing Panel</h2>
                <p className="text-xs text-slate-500">
                  {currentProspect
                    ? `Prospect #${currentProspect.queue_position} • Position ${prospectIndex + 1} of ${prospects.length}`
                    : "No prospects loaded yet"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-500" htmlFor="operator-input">
                  Operator:
                </label>
                <input
                  id="operator-input"
                  type="text"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className="w-28 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-800 focus:border-[#0C2D9C] focus:outline-none"
                />
              </div>
            </div>

            {loading ? (
              <div className="py-12 text-center text-sm text-slate-500">Loading prospect queue...</div>
            ) : !currentProspect ? (
              <div className="py-12 text-center">
                <p className="text-sm text-slate-600">
                  Queue is empty. Click <strong>Import First 5 (AA01)</strong> above to load the initial batch.
                </p>
              </div>
            ) : (
              <div className="mt-5 space-y-5">
                {/* Prospect Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50/40 p-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-[#0C2D9C] px-2 py-0.5 text-xs font-bold text-white">
                        #{currentProspect.queue_position}
                      </span>
                      <span className="text-xs font-mono text-slate-500">{currentProspect.record_id}</span>
                    </div>
                    <h3 className="mt-1.5 text-xl font-bold text-slate-900">{currentProspect.full_name}</h3>
                    <p className="text-sm font-medium text-[#0C2D9C]">
                      {currentProspect.designation || "Executive"}
                    </p>
                  </div>

                  <span
                    data-testid="current-prospect-status"
                    className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${
                      STATUS_STYLES[currentProspect.outreach_status].bg
                    } ${STATUS_STYLES[currentProspect.outreach_status].text} ${
                      STATUS_STYLES[currentProspect.outreach_status].border
                    }`}
                  >
                    {currentProspect.outreach_status}
                  </span>
                </div>

                {/* Prospect Metadata */}
                <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                  <div className="flex items-start gap-2 rounded-lg border border-slate-100 p-3">
                    <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0C2D9C]" />
                    <div>
                      <div className="text-[11px] font-semibold uppercase text-slate-400">Company</div>
                      <div className="font-medium text-slate-800">{currentProspect.company}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 rounded-lg border border-slate-100 p-3">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0C2D9C]" />
                    <div>
                      <div className="text-[11px] font-semibold uppercase text-slate-400">Location</div>
                      <div className="font-medium text-slate-800">{currentProspect.location || "—"}</div>
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-100 p-3">
                    <div className="text-[11px] font-semibold uppercase text-slate-400">Industry</div>
                    <div className="font-medium text-slate-800">{currentProspect.industry || "—"}</div>
                  </div>
                  <div className="rounded-lg border border-slate-100 p-3">
                    <div className="text-[11px] font-semibold uppercase text-slate-400">LinkedIn Profile</div>
                    <a
                      href={currentProspect.linkedin_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 break-all text-xs font-medium text-[#0C2D9C] hover:underline"
                    >
                      {currentProspect.linkedin_url}
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </div>
                </div>

                {/* Operator Notes */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600" htmlFor="prospect-notes">
                    Operator Notes (optional)
                  </label>
                  <input
                    id="prospect-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add context before recording status..."
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-[#0C2D9C] focus:outline-none"
                  />
                </div>

                {/* Primary Sequential Actions */}
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => handleAction("OPEN_PROFILE", false)}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#0C2D9C] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#092278] disabled:opacity-50 transition"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Open Profile
                  </button>

                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => handleAction("MARK_SENT", true)}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition"
                  >
                    <Send className="h-4 w-4" />
                    Mark Sent
                  </button>

                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => handleAction("ALREADY_CONNECTED", true)}
                    className="inline-flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-sm font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50 transition"
                  >
                    <UserCheck className="h-4 w-4" />
                    Already Connected
                  </button>

                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => handleAction("SKIP", true)}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition"
                  >
                    <SkipForward className="h-4 w-4" />
                    Skip
                  </button>

                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => handleAction("INVALID_PROFILE", true)}
                    className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 transition"
                  >
                    <XCircle className="h-4 w-4" />
                    Invalid Profile
                  </button>

                  <button
                    type="button"
                    onClick={() => moveToNextEligible()}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-[#0C2D9C] hover:bg-blue-100 transition"
                  >
                    Next Prospect
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                {/* Secondary Manual Lifecycle Updates */}
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs">
                  <span className="font-semibold text-slate-500">Manual Lifecycle:</span>
                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => handleAction("MARK_PENDING", false)}
                    className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-800 hover:bg-amber-100"
                  >
                    <Clock className="h-3 w-3" /> Pending
                  </button>
                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => handleAction("MARK_ACCEPTED", false)}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800 hover:bg-emerald-100"
                  >
                    <CheckCircle2 className="h-3 w-3" /> Accepted
                  </button>
                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => handleAction("WITHDRAW", false)}
                    className="rounded-md border border-orange-200 bg-orange-50 px-2.5 py-1 font-medium text-orange-800 hover:bg-orange-100"
                  >
                    Withdrawn
                  </button>
                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => handleAction("RESET_READY", false)}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Reset Ready
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Queue List */}
          <section className="lg:col-span-5 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h2 className="text-base font-bold text-[#0C2D9C]">AA01 Outreach Queue ({prospects.length})</h2>
              <span className="text-xs text-slate-500">Original spreadsheet order</span>
            </div>

            <div className="mt-4 max-h-[430px] space-y-2 overflow-y-auto pr-1">
              {prospects.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">No imported records in queue.</p>
              ) : (
                prospects.map((p) => {
                  const isActive = p.id === currentProspect?.id;
                  const style = STATUS_STYLES[p.outreach_status];
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedId(p.id)}
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        isActive
                          ? "border-[#0C2D9C] bg-blue-50/70 ring-1 ring-[#0C2D9C]"
                          : "border-slate-100 bg-white hover:border-blue-200 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0C2D9C]">
                          #{p.queue_position} • {p.record_id}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${style.bg} ${style.text} ${style.border}`}>
                          {p.outreach_status}
                        </span>
                      </div>
                      <div className="mt-1 font-semibold text-sm text-slate-900">{p.full_name}</div>
                      <div className="text-xs text-slate-500 truncate">{p.company}</div>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* Outreach History Audit Log */}
        <section className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <History className="h-4 w-4 text-[#0C2D9C]" />
            <h2 className="text-base font-bold text-[#0C2D9C]">Outreach History Audit Log</h2>
          </div>

          {history.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No operator actions recorded yet.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="py-2 pr-4 font-semibold">Timestamp</th>
                    <th className="py-2 pr-4 font-semibold">Prospect</th>
                    <th className="py-2 pr-4 font-semibold">Action</th>
                    <th className="py-2 pr-4 font-semibold">Transition</th>
                    <th className="py-2 pr-4 font-semibold">Operator</th>
                    <th className="py-2 font-semibold">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((item) => {
                    const p = prospectLookup.get(item.prospect_id);
                    return (
                      <tr key={item.id}>
                        <td className="py-2 pr-4 font-mono text-slate-500">
                          {new Date(item.action_timestamp).toLocaleString()}
                        </td>
                        <td className="py-2 pr-4 font-medium text-slate-800">
                          {p ? `${p.full_name} (${p.record_id})` : item.prospect_id}
                        </td>
                        <td className="py-2 pr-4 font-semibold text-[#0C2D9C]">{item.action_type}</td>
                        <td className="py-2 pr-4 text-slate-600">
                          {item.previous_status || "—"} → <strong>{item.new_status}</strong>
                        </td>
                        <td className="py-2 pr-4 text-slate-600">{item.performed_by}</td>
                        <td className="py-2 text-slate-500">{item.notes || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
