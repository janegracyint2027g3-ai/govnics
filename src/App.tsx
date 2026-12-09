import { useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Index from "@/pages/Index";
import IndustryDetailPage from "@/pages/IndustryDetailPage";
import ServiceDetailPage from "@/pages/ServiceDetailPage";
import ResourceHubPage from "@/pages/ResourceHubPage";
import ContactPage from "@/pages/ContactPage";
import PrivacyPolicyPage from "@/pages/PrivacyPolicyPage";
import TermsOfServicePage from "@/pages/TermsOfServicePage";
import CookiePolicyPage from "@/pages/CookiePolicyPage";
import ManageStaffingPage from "@/pages/ManageStaffingPage";
import CyberSecurityPage from "@/pages/CyberSecurityPage";
import AboutPage from "@/pages/AboutPage";
import ESGPage from "@/pages/ESGPage";
import ManpowerServiceDetailPage from "@/pages/ManpowerServiceDetailPage";
import PartnersPage from "@/pages/PartnersPage";
import GrcPage from "@/pages/GrcPage";
import IndustriesPage from "@/pages/IndustriesPage";
import SgrcServiceDetailPage from "@/pages/SgrcServiceDetailPage";
import SgrceLibraryPage from "@/pages/SgrceLibraryPage";
import SgrcEstimatorPage from "@/pages/SgrcEstimatorPage";
import SgrcServicesListPage from "@/pages/SgrcServicesListPage";
import SgrcResourcesListPage from "@/pages/SgrcResourcesListPage";
import AnalyticsPage from "@/pages/AnalyticsPage";
import LoginPage from "@/pages/LoginPage";
import RegisterPage from "@/pages/RegisterPage";
import DashboardPage from "@/pages/DashboardPage";
import ComplianceOverviewPage from "@/pages/grc/ComplianceOverviewPage";
import ComplianceAssessmentsPage from "@/pages/grc/ComplianceAssessmentsPage";
import GapAnalysisPage from "@/pages/grc/GapAnalysisPage";
import RiskAssessmentPage from "@/pages/grc/RiskAssessmentPage";
import RemediationCapaPage from "@/pages/grc/RemediationCapaPage";
import EvidenceRepositoryPage from "@/pages/grc/EvidenceRepositoryPage";
import RegulatoryMonitoringPage from "@/pages/grc/RegulatoryMonitoringPage";
import RegulatoryVersionIntelligencePage from "@/pages/grc/RegulatoryVersionIntelligencePage";
import AutomationMonitoringPage from "@/pages/grc/AutomationMonitoringPage";
import DepartmentScorecardsPage from "@/pages/grc/DepartmentScorecardsPage";
import CompanyScorecardsPage from "@/pages/grc/CompanyScorecardsPage";
import ReportsAnalyticsPage from "@/pages/grc/ReportsAnalyticsPage";
import AuditTrailPage from "@/pages/grc/AuditTrailPage";
import SolutionsPage from "@/pages/SolutionsPage";
import CertificationsPage from "@/pages/CertificationsPage";
import CaseStudiesPage from "@/pages/CaseStudiesPage";
import LinkedInQueuePage from "@/pages/LinkedInQueuePage";
import { AuthProvider, getStoredToken } from "@/context/AuthContext";

const ExternalAdminRedirect = () => {
  useEffect(() => {
    const target = import.meta.env.VITE_ADMIN_APP_URL || "https://govenics-admin.vercel.app";
    window.location.replace(target);
  }, []);
  return null;
};

const ExternalComplianceRedirect = () => {
  useEffect(() => {
    const targetPath = window.location.pathname || "/grc/overview";
    const base = (import.meta.env.VITE_COMPLIANCE_APP_URL || "https://govenics-compliance.vercel.app").replace(/\/$/, "");
    const jwt = getStoredToken();
    fetch("/api/auth/compliance-handoff", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
      },
      body: JSON.stringify({ next: targetPath }),
    })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (ok && d?.redirectUrl) {
          window.location.replace(d.redirectUrl);
        } else {
          window.location.replace(`${base}${targetPath}`);
        }
      })
      .catch(() => {
        window.location.replace(`${base}${targetPath}`);
      });
  }, []);
  return null;
};
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { TelemetryTracker } from "@/components/analytics/TelemetryTracker";
import OrganisationManagementPage from "@/pages/OrganisationManagementPage";

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <TelemetryTracker />
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route path="/compliance-assessment" element={<ExternalComplianceRedirect />} />
          <Route
            path="/grc/overview"
            element={
              <ProtectedRoute>
                <ComplianceOverviewPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/grc/assessments"
            element={
              <ProtectedRoute>
                <ComplianceAssessmentsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/grc/gap-analysis"
            element={
              <ProtectedRoute>
                <GapAnalysisPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/grc/risk-register"
            element={
              <ProtectedRoute>
                <RiskAssessmentPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/grc/remediation"
            element={
              <ProtectedRoute>
                <RemediationCapaPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/grc/evidence"
            element={
              <ProtectedRoute>
                <EvidenceRepositoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/grc/regulatory-monitoring"
            element={
              <ProtectedRoute>
                <RegulatoryMonitoringPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/grc/version-intelligence"
            element={
              <ProtectedRoute>
                <RegulatoryVersionIntelligencePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/grc/automation-monitoring"
            element={
              <ProtectedRoute>
                <AutomationMonitoringPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/organisation-management"
            element={
              <ProtectedRoute>
                <OrganisationManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/grc/department-scorecards"
            element={
              <ProtectedRoute>
                <DepartmentScorecardsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/grc/company-scorecards"
            element={
              <ProtectedRoute>
                <CompanyScorecardsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/grc/reports"
            element={
              <ProtectedRoute>
                <ReportsAnalyticsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/grc/audit-trail"
            element={
              <ProtectedRoute>
                <AuditTrailPage />
              </ProtectedRoute>
            }
          />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/solutions" element={<SolutionsPage />} />
          <Route path="/certifications" element={<CertificationsPage />} />
          <Route path="/solutions/certifications" element={<CertificationsPage />} />
          <Route path="/case-studies" element={<CaseStudiesPage />} />
          <Route path="/grc" element={<GrcPage />} />
          <Route path="/cybersecurity" element={<CyberSecurityPage />} />
          <Route path="/esg" element={<ESGPage />} />
          <Route path="/industries" element={<IndustriesPage />} />
          <Route path="/industries/:clusterId" element={<IndustryDetailPage />} />
          <Route path="/services/:serviceId" element={<ServiceDetailPage />} />
          <Route path="/sgrc/services" element={<SgrcServicesListPage />} />
          <Route path="/sgrc/services/:serviceId" element={<SgrcServiceDetailPage />} />
          <Route path="/sgrc/resources" element={<SgrcResourcesListPage />} />
          <Route path="/sgrc/e-library" element={<SgrceLibraryPage />} />
          <Route path="/sgrc/estimator" element={<SgrcEstimatorPage />} />
          <Route path="/resources" element={<ResourceHubPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/privacy" element={<PrivacyPolicyPage />} />
          <Route path="/terms" element={<TermsOfServicePage />} />
          <Route path="/cookies" element={<CookiePolicyPage />} />
          <Route path="/staffing" element={<ManageStaffingPage />} />
          <Route path="/staffing/:serviceId" element={<ManpowerServiceDetailPage />} />
          <Route path="/partners" element={<PartnersPage />} />
          <Route path="/careers" element={<Navigate to="/about" replace />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/linkedin-queue" element={<LinkedInQueuePage />} />
          <Route path="/admin/*" element={<ExternalAdminRedirect />} />
          <Route path="/admin" element={<ExternalAdminRedirect />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;

