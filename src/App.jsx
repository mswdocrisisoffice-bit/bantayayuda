import { useEffect } from 'react'
import { Navigate, Routes, Route, useLocation } from 'react-router-dom'

import LandingPage from './pages/LandingPage.jsx'
import PrivacyNotice from './pages/PrivacyNotice.jsx'
import PortalGuard from './components/PortalGuard.jsx'
import PortalThemeScope from './components/PortalThemeScope.jsx'
import ResetPassword from './pages/auth/ResetPassword.jsx'

import DonorLogin from './pages/donor/DonorLogin.jsx'
import DonorDashboard from './pages/donor/DonorDashboard.jsx'
import DistributionStatus from './pages/donor/DistributionStatus.jsx'

import AdminLogin from './pages/admin/AdminLogin.jsx'
import AdminLayout from './pages/admin/AdminLayout.jsx'
import AdminGroupTabs from './pages/admin/AdminGroupTabs.jsx'
import AdminDashboard from './pages/admin/AdminDashboard.jsx'
import AdminMessages from './pages/admin/AdminMessages.jsx'
import AdminManual from './pages/admin/AdminManual.jsx'
import DonationsTab from './pages/admin/DonationsTab.jsx'
import BatchManagementTab from './pages/admin/BatchManagementTab.jsx'
import BeneficiaryRegistryTab from './pages/admin/BeneficiaryRegistryTab.jsx'
import ReviewDistributionsTab from './pages/admin/ReviewDistributionsTab.jsx'
import DistributionRecordTab from './pages/admin/DistributionRecordTab.jsx'
import AidLimitsTab from './pages/admin/AidLimitsTab.jsx'
import InventoryTab from './pages/admin/InventoryTab.jsx'
import ReportsTab from './pages/admin/ReportsTab.jsx'
import RisTab from './pages/admin/RisTab.jsx'
import ReportGenerator from './pages/admin/ReportGenerator.jsx'
import ArchiveTab from './pages/admin/ArchiveTab.jsx'
import NewsTab from './pages/admin/NewsTab.jsx'
import StaffProfileTab from './pages/admin/StaffProfileTab.jsx'

import BeneficiaryLogin from './pages/beneficiary/BeneficiaryLogin.jsx'
import BeneficiaryRegister from './pages/beneficiary/BeneficiaryRegister.jsx'
import BeneficiaryDashboard from './pages/beneficiary/BeneficiaryDashboard.jsx'
import AidHistory from './pages/beneficiary/AidHistory.jsx'

/* A phone keeps the old scroll position when only the route changes.
   Start every page at the top so a new screen never opens halfway down. */
function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return null
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/privacy" element={<PrivacyNotice />} />

        {/* Password recovery link target for donor and beneficiary portals */}
        <Route path="/reset-password" element={<ResetPassword />} />

        {/* Donor */}
        <Route path="/donor/login" element={<DonorLogin />} />
        <Route
          path="/donor/dashboard"
          element={
            <PortalGuard role="donor" login="/donor/login">
              <PortalThemeScope>
                <DonorDashboard />
              </PortalThemeScope>
            </PortalGuard>
          }
        />
        <Route path="/donor/status" element={<DistributionStatus />} />

        {/* Administrator login stays outside the layout (no tabs/background needed there) */}
        <Route path="/admin/login" element={<AdminLogin />} />

        {/* Administrator — all pages inside share the background photo + tab bar */}
        <Route
          element={
            <PortalGuard role="admin" login="/admin/login">
              <AdminLayout />
            </PortalGuard>
          }
        >
          <Route path="/admin/dashboard" element={<AdminDashboard />} />
          <Route path="/admin/messages" element={<AdminMessages />} />
          <Route path="/admin/beneficiaries" element={<Navigate to="/admin/batches/individual" replace />} />

          {/* One sidebar destination per group; the group page shows tabs for
              its related screens. Old URLs stay valid so links keep working. */}
          <Route element={<AdminGroupTabs group="aid" />}>
            <Route path="/admin/batches" element={<BatchManagementTab />} />
            <Route path="/admin/batches/individual" element={<BeneficiaryRegistryTab />} />
            <Route path="/admin/distribution" element={<ReviewDistributionsTab />} />
            <Route path="/admin/distribution-record" element={<DistributionRecordTab />} />
            <Route path="/admin/aid-limits" element={<AidLimitsTab />} />
          </Route>

          {/* The remaining screens each have their own page. */}
          <Route path="/admin/donations" element={<DonationsTab />} />
          <Route path="/admin/inventory" element={<InventoryTab />} />
          <Route path="/admin/reports" element={<ReportsTab />} />
          <Route path="/admin/report-generator" element={<ReportGenerator />} />
          <Route path="/admin/ris" element={<RisTab />} />
          <Route path="/admin/archive" element={<ArchiveTab />} />
          <Route path="/admin/news" element={<NewsTab />} />
          <Route path="/admin/staff-profile" element={<StaffProfileTab />} />
          <Route path="/admin/manual" element={<AdminManual />} />
        </Route>

        {/* Beneficiary: households register and keep details; staff assign aid here */}
        <Route path="/beneficiary/login" element={<BeneficiaryLogin />} />
        <Route path="/beneficiary/register" element={<BeneficiaryRegister />} />
        <Route
          element={
            <PortalGuard role="beneficiary" login="/beneficiary/login">
              <PortalThemeScope />
            </PortalGuard>
          }
        >
          <Route path="/beneficiary/dashboard" element={<BeneficiaryDashboard />} />
          <Route path="/beneficiary/history" element={<AidHistory />} />
        </Route>
      </Routes>
    </>
  )
}