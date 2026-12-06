// Only the aid workflow stays merged into one page with tabs. The rest of the
// admin screens are separate sidebar items again, so Donations, Inventory,
// Reports, and the others each open their own page.
export const ADMIN_GROUPS = {
  aid: {
    label: 'Aid distribution',
    description: 'Give aid, release it, and check what was handed over.',
    tabs: [
      { label: 'Batch distribution', to: '/admin/batches' },
      { label: 'Individual aid', to: '/admin/batches/individual' },
      { label: 'Release aid', to: '/admin/distribution' },
      { label: 'Distribution record', to: '/admin/distribution-record' },
      { label: 'Aid limits', to: '/admin/aid-limits' },
    ],
  },
}

/* Sidebar destinations. Only "Aid distribution" opens a grouped/tabbed page;
   every other entry is its own screen. */
export const ADMIN_NAV = [
  { label: 'Overview', to: '/admin/dashboard', icon: 'overview', hint: 'Live summary and alerts' },
  { label: 'Aid distribution', group: 'aid', icon: 'batch', hint: 'Give, release and record aid' },
  { label: 'Donations', to: '/admin/donations', icon: 'donations', hint: 'Record items received' },
  { label: 'Inventory', to: '/admin/inventory', icon: 'inventory', hint: 'Stock and expiration dates' },
  { label: 'Reports', to: '/admin/reports', icon: 'reports', hint: 'Totals and barangay reports' },
  { label: 'Report generator', to: '/admin/report-generator', icon: 'generator', hint: 'Printable accomplishment report' },
  { label: 'Requisition (RIS)', to: '/admin/ris', icon: 'doc', hint: 'Create and track requisitions' },
  { label: 'Archive', to: '/admin/archive', icon: 'archive', hint: 'Restore or delete forever' },
  { label: 'News', to: '/admin/news', icon: 'news', hint: 'Photos and updates for donors' },
  { label: 'Staff profile', to: '/admin/staff-profile', icon: 'staff', hint: 'Your name, appearance, and guide' },
  { label: 'Messages', to: '/admin/messages', icon: 'chat', hint: 'Comments from donors and households' },
]

/** First tab of a group — where its sidebar link points. */
export function groupLanding(group) {
  return ADMIN_GROUPS[group]?.tabs[0]?.to
}

/** True when the current path is one of the group's tabs. */
export function groupMatches(group, pathname) {
  return ADMIN_GROUPS[group]?.tabs.some((tab) => tab.to === pathname) ?? false
}
