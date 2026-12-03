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
import ComplianceAssessmentPage from "@/pages/ComplianceAssessmentPage";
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
import { AuthProvider } from "@/context/AuthContext";
import { AdminAuthProvider, AdminProtectedRoute } from "@/context/AdminAuthContext";
import AdminLoginPage from "@/pages/admin/AdminLoginPage";
import AdminOverviewPage from "@/pages/admin/AdminOverviewPage";
import AdminUsersPage from "@/pages/admin/AdminUsersPage";
import AdminApplicationsPage from "@/pages/admin/AdminApplicationsPage";
import AdminLeadsPage from "@/pages/admin/AdminLeadsPage";
import AdminConsultationsPage from "@/pages/admin/AdminConsultationsPage";
import AdminAnalyticsPage from "@/pages/admin/AdminAnalyticsPage";
import AdminContentPage from "@/pages/admin/AdminContentPage";
import AdminKnowledgeLibraryPage from "@/pages/admin/AdminKnowledgeLibraryPage";
import AdminKnowledgeGraphPage from "@/pages/admin/AdminKnowledgeGraphPage";
import AdminAgentsPage from "@/pages/admin/AdminAgentsPage";
import AdminRolesPage from "@/pages/admin/AdminRolesPage";
import AdminIntegrationsPage from "@/pages/admin/AdminIntegrationsPage";
import AdminAuditLogsPage from "@/pages/admin/AdminAuditLogsPage";
import AdminSettingsPage from "@/pages/admin/AdminSettingsPage";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { TelemetryTracker } from "@/components/analytics/TelemetryTracker";

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AdminAuthProvider>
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
          <Route
            path="/compliance-assessment"
            element={
              <ProtectedRoute>
                <ComplianceAssessmentPage />
              </ProtectedRoute>
            }
          />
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

          {/* GOVENICS Super Admin Portal (/admin/*) */}
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/admin" element={<AdminProtectedRoute><AdminOverviewPage /></AdminProtectedRoute>} />
          <Route path="/admin/users" element={<AdminProtectedRoute><AdminUsersPage /></AdminProtectedRoute>} />
          <Route path="/admin/applications" element={<AdminProtectedRoute><AdminApplicationsPage /></AdminProtectedRoute>} />
          <Route path="/admin/leads" element={<AdminProtectedRoute><AdminLeadsPage /></AdminProtectedRoute>} />
          <Route path="/admin/consultations" element={<AdminProtectedRoute><AdminConsultationsPage /></AdminProtectedRoute>} />
          <Route path="/admin/analytics" element={<AdminProtectedRoute><AdminAnalyticsPage /></AdminProtectedRoute>} />
          <Route path="/admin/content" element={<AdminProtectedRoute><AdminContentPage /></AdminProtectedRoute>} />
          <Route path="/admin/knowledge-library" element={<AdminProtectedRoute><AdminKnowledgeLibraryPage /></AdminProtectedRoute>} />
          <Route path="/admin/knowledge-graph" element={<AdminProtectedRoute><AdminKnowledgeGraphPage /></AdminProtectedRoute>} />
          <Route path="/admin/agents" element={<AdminProtectedRoute><AdminAgentsPage /></AdminProtectedRoute>} />
          <Route path="/admin/roles" element={<AdminProtectedRoute><AdminRolesPage /></AdminProtectedRoute>} />
          <Route path="/admin/integrations" element={<AdminProtectedRoute><AdminIntegrationsPage /></AdminProtectedRoute>} />
          <Route path="/admin/audit-logs" element={<AdminProtectedRoute><AdminAuditLogsPage /></AdminProtectedRoute>} />
          <Route path="/admin/settings" element={<AdminProtectedRoute><AdminSettingsPage /></AdminProtectedRoute>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </AdminAuthProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;

