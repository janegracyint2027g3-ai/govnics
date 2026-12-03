import { useEffect, useState } from "react";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { AdminDataTable } from "@/components/admin/AdminDataTable";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { RefreshCw } from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell,
} from "recharts";

const CHART_COLORS = ["#0C2D9C", "#2563EB", "#4F46E5", "#60A5FA", "#818CF8", "#1D4ED8"];

export default function AdminOverviewPage() {
  const { adminFetch } = useAdminAuth();
  const [range, setRange] = useState("30d");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const qs = new URLSearchParams({ range });
    if (range === "custom" && fromDate && toDate) {
      qs.set("from", fromDate);
      qs.set("to", toDate);
    }
    const r = await adminFetch(`/api/admin/overview?${qs.toString()}`);
    if (r.ok && r.data) setData(r.data);
    setLoading(false);
  };

  useEffect(() => { load(); }, [range]);

  const kpis = data?.kpis || {};
  const trends = data?.trends || [];
  const sources = data?.trafficSources || [];
  const geo = data?.geoDistribution || [];
  const activities = data?.recentActivities || [];

  const kpiCards = [
    { label: "Total Registered Users", value: kpis.totalRegisteredUsers ?? 0 },
    { label: "Verified Users", value: kpis.verifiedUsers ?? 0 },
    { label: "Active Users", value: kpis.activeUsers ?? 0 },
    { label: "Suspended Users", value: kpis.suspendedUsers ?? 0 },
    { label: "Total Administrators", value: kpis.totalAdministrators ?? 0 },
    { label: "Total Leads", value: kpis.totalLeads ?? 0, sub: `Prev: ${kpis.previousPeriod?.leads ?? 0}` },
    { label: "Total Consultations", value: kpis.totalConsultations ?? 0 },
    { label: "Total Applications", value: kpis.totalApplications ?? 0 },
    { label: "Website Page Views", value: kpis.websitePageViews ?? 0, sub: `Prev: ${kpis.previousPeriod?.pageViews ?? 0}` },
    { label: "CTA Interactions", value: kpis.ctaInteractions ?? 0 },
  ];

  return (
    <AdminLayout title="Overview">
      <div className="space-y-6">
        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: "today", label: "Today" },
              { id: "7d", label: "7 Days" },
              { id: "30d", label: "30 Days" },
              { id: "90d", label: "90 Days" },
              { id: "custom", label: "Custom" },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setRange(f.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                  range === f.id
                    ? "bg-gradient-to-r from-[#0C2D9C] to-[#4F46E5] text-white shadow-sm"
                    : "bg-[#F8FAFC] text-slate-700 hover:bg-blue-50"
                }`}
              >
                {f.label}
              </button>
            ))}
            {range === "custom" && (
              <div className="flex items-center gap-2 ml-2">
                <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="text-xs border rounded-lg px-2 py-1" />
                <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="text-xs border rounded-lg px-2 py-1" />
                <button onClick={load} className="px-3 py-1 bg-[#2563EB] text-white text-xs rounded-lg">Apply</button>
              </div>
            )}
          </div>
          <button onClick={load} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8F0] text-xs font-semibold hover:bg-slate-50">
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        {/* 10 KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {kpiCards.map((c) => (
            <div key={c.label} className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 p-4 shadow-sm">
              <div className="text-2xl font-bold text-[#0C2D9C] dark:text-blue-400">{loading ? "—" : c.value}</div>
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-1">{c.label}</div>
              {c.sub && <div className="text-[11px] text-slate-400 mt-0.5">{c.sub}</div>}
            </div>
          ))}
        </div>

        {/* Charts Row 1 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 p-5 shadow-sm">
            <h3 className="text-sm font-bold mb-4">Website Traffic &amp; CTA Trends</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="pageViews" stroke="#0C2D9C" fill="#2563EB" fillOpacity={0.18} name="Page Views" />
                  <Area type="monotone" dataKey="cta" stroke="#4F46E5" fill="#4F46E5" fillOpacity={0.15} name="CTA Events" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 p-5 shadow-sm">
            <h3 className="text-sm font-bold mb-4">Lead, Consultation &amp; Registration Trends</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="leads" fill="#0C2D9C" radius={[4, 4, 0, 0]} name="Leads" />
                  <Bar dataKey="consultations" fill="#2563EB" radius={[4, 4, 0, 0]} name="Consultations" />
                  <Bar dataKey="registrations" fill="#4F46E5" radius={[4, 4, 0, 0]} name="Registrations" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Charts Row 2 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 p-5 shadow-sm">
            <h3 className="text-sm font-bold mb-4">Traffic Source Distribution</h3>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={sources} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} label>
                    {sources.map((_: any, idx: number) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 p-5 shadow-sm">
            <h3 className="text-sm font-bold mb-4">Geographic Traffic Distribution</h3>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={geo} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="value" fill="#2563EB" radius={[0, 4, 4, 0]} name="Visits" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Recent Activities */}
        <AdminDataTable
          title="Recent Administrative Activities"
          rows={activities}
          loading={loading}
          exportFilename="admin-recent-activities.csv"
          columns={[
            { key: "activity_id", label: "Activity ID" },
            { key: "admin_email", label: "Admin" },
            { key: "action", label: "Action" },
            { key: "module", label: "Module" },
            { key: "result", label: "Result" },
            { key: "description", label: "Description" },
            { key: "created_at", label: "Timestamp", render: (r) => new Date(r.created_at).toLocaleString() },
          ]}
        />
      </div>
    </AdminLayout>
  );
}
