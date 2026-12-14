import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Card from '../../components/ui/Card.jsx'
import PageBanner from '../../components/ui/PageBanner.jsx'

/**
 * In-app user manual for MSWDO / LGU staff.
 * Written around the real labels inside the admin pages, so a staff member can
 * search for the button they see on screen and follow the steps.
 */

function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {path}
    </svg>
  )
}

const icons = {
  book: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  print: <><path d="M6 9V2h12v7" /><rect x="6" y="14" width="12" height="8" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /></>,
  check: <path d="m20 6-11 11-5-5" />,
  tip: <><circle cx="12" cy="12" r="9" /><path d="M12 8v.5" /><path d="M12 11v5" /></>,
  warn: <><path d="M10.3 3.9 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4" /><path d="M12 17v.5" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
  arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
  back: <><path d="M19 12H5" /><path d="m11 18-6-6 6-6" /></>,
  login: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></>,
  overview: <><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>,
  architecture: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="8.5" y="14" width="7" height="7" rx="1.5" /><path d="M6.5 10v2h11v-2" /><path d="M12 12v2" /></>,
  donations: <><path d="M20 12v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8" /><path d="M2 7h20v5H2z" /><path d="M12 22V7" /><path d="M12 7c-1.5 0-4-1-4-3.2A2.3 2.3 0 0 1 10.3 2 3 3 0 0 1 12 3" /><path d="M12 7c1.5 0 4-1 4-3.2A2.3 2.3 0 0 0 13.7 2 3 3 0 0 0 12 3" /></>,
  beneficiaries: <><circle cx="9" cy="8" r="3.2" /><path d="M2.5 20c0-3.6 2.9-6.3 6.5-6.3S15.5 16.4 15.5 20" /><circle cx="17.5" cy="8.5" r="2.6" /><path d="M15.9 13.8c2.8.4 4.6 2.6 4.6 6.2" /></>,
  distribution: <><rect x="1" y="7" width="13" height="10" rx="1" /><path d="M14 10h4l3 3v4h-3" /><circle cx="6" cy="19" r="1.6" /><circle cx="17" cy="19" r="1.6" /></>,
  inventory: <><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="M3 8l9 5 9-5" /><path d="M12 13v8" /></>,
  reports: <><path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-7" /><path d="M22 20H2" /></>,
  chat: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  batch: <><path d="M3 7h18v4H3z" /><path d="M5 11v9h14v-9" /><path d="M12 11v9" /><path d="M12 7V4" /><path d="M9 7c0-2 1.5-3 3-3s3 1 3 3" /></>,
  limit: <><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" /><path d="M9 15V9l3 3 3-3v6" /></>,
  privacy: <><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" /><rect x="9" y="11" width="6" height="5" rx="1" /><path d="M10.5 11V9.5a1.5 1.5 0 0 1 3 0V11" /></>,
  generator: <><path d="M6 2h9l5 5v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" /><path d="M15 2v5h5" /><path d="M8 13h8" /><path d="M8 17h5" /></>,
  record: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6" /><path d="M9 17h4" /></>,
  archive: <><rect x="2.5" y="4" width="19" height="4.5" rx="1" /><path d="M4 8.5V19a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V8.5" /><path d="M10 12.5h4" /></>,
  staff: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>,
  offline: <><path d="M2 2l20 20" /><path d="M8.5 16.5a5 5 0 0 1 7 0" /><path d="M5 12a10 10 0 0 1 3-2" /><path d="M19 12a10 10 0 0 0-9-3" /><path d="M12 20v.5" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18z" /></>,
  wrench: <><path d="M14.7 6.3a4 4 0 0 0 5 5L21 21H3l7.7-7.7a4 4 0 0 0 4-7z" /></>,
}

const QUICK_START = [
  { label: 'Sign in', hint: 'Staff email and password, then set your PIN.' },
  { label: 'Verify your name', hint: 'Staff profile → Verify my name.' },
  { label: 'Record a donation', hint: 'Donations → Record donation.' },
  { label: 'Verify & assign aid', hint: 'Individual aid → Verify & assign aid → item + donation → QR.' },
  { label: 'Release aid', hint: 'Release aid → scan the beneficiary’s QR → confirm hand-over.' },
  { label: 'Check the record', hint: 'Distribution record → see what was given, to whom and when.' },
]

const SECTIONS = [
  {
    id: 'signing-in',
    title: 'Signing in and the PIN lock',
    icon: 'login',
    summary: 'Open the workspace, log in as staff, and lock the device when you leave.',
    steps: [
      'Open the admin login page and type your Staff email and Password, then tap Log in to workspace. Signing in needs an internet connection.',
      'Only accounts with the admin role are accepted. If your account is rejected, ask the system administrator to check your role.',
      'On a shared device, tap Set PIN (or Change PIN) and choose a 4–6 digit PIN. Use Lock whenever you step away.',
      'Unlock with your PIN. After five wrong attempts the screen waits 30 seconds before you can try again.',
      'If you forgot the PIN, tap Forgot PIN — sign in again. This needs internet.',
    ],
    tips: [
      'The workspace locks by itself after 5 minutes in the background.',
      'The PIN is stored on this device only. It is a convenience lock, not a replacement for your password.',
    ],
    warn: 'Never share your PIN or password. Every record you save carries the staff name that was signed in.',
  },
  {
    id: 'dashboard',
    title: 'Overview (Administrator dashboard)',
    icon: 'overview',
    summary: 'A live summary of donations, households, barangay coverage, and stock alerts.',
    steps: [
      'The three stat cards show Total donations recorded, Registered beneficiary households, and Barangays covered.',
      'Tap Donations or Households to open the full page. Tap Barangays to jump to the aid map.',
      'Stock alerts lists items that are out of stock or at or below 10 units, and items expiring within 30 days with their expiration dates. Open Inventory for the full list.',
      'The Live badge shows the last updated time. Numbers refresh every 30 seconds and whenever you return to the tab.',
      'Tap ↻ Refresh to reload right away.',
      'The bell at the top-right of the page header shows donor and household comments that still need a reply. Tap it to open Messages.',
    ],
    tips: [
      'Barangay totals merge spelling variants (for example Alae, alae, and Brgy. ALAE count as one barangay).',
      'Archived records are excluded. Assigned aid counts as confirmed, but it only counts as received once its QR is scanned in Release aid.',
      'Stock alerts use the same cutoff of 10 or fewer as the Inventory and Reports pages, so the counts match.',
    ],
    warn: null,
  },
  {
    id: 'donations',
    title: 'Recording and managing donations',
    icon: 'donations',
    summary: 'Enter a donation on behalf of a donor, and correct or archive it later.',
    steps: [
      'Open Donations → Record donation. The Priority items to donate list shows out-of-stock and low-stock items; tap one to fill the category and item for you.',
      'The item dropdown also marks items with No stock or a low remaining quantity.',
      'In Who donated?, fill in the donor details. Leave the name as Anonymous if the donor prefers not to be named.',
      'In What was donated?, choose the category and item, then enter the quantity and unit. Type the unit if it is not in the list — for example bags for blood. If the item is missing, use the custom category controls to add it. The form will not save an impossible pair: a house cannot be measured in mL, for example. Use the suggested unit (house for housing, pcs for countable items). The expiration date only appears for items that can expire, like food, medicine, hygiene supplies, and blood.',
      'If the item expires, set Expiration date in the same step. It is copied to Inventory automatically; when several dated donations feed the same item, Inventory uses the earliest date.',
      'In Where from & who recorded it, enter the barangay and confirm the recorder.',
      'Tick Keep donor private to hide the entry from the public dashboard.',
      'For blood or health-related items, the form shows a Data Privacy Act consent box. Tick it only after the donor has agreed to how their information will be used.',
      'Save the entry. Donations are saved as confirmed, so the stock in Inventory increases immediately.',
      'Open Reports → Donor registry tab → Private donor list so staff can choose this private donation as the aid source. It appears as the donor’s first initial only.',
      'To fix a mistake, go to Inventory → find the item → View donors → Edit. You can correct the quantity, item, and expiration date there; Inventory follows the saved donation.',
    ],
    tips: [
      'No internet? The entry is saved on this device and uploads automatically when the connection is back.',
      'Archiving is reversible from the Archive page. Permanent deletion is not.',
    ],
    warn: 'Archiving a donation removes it from Inventory, reports, and the public dashboard at the same time.',
  },
  {
    id: 'data-privacy',
    title: 'Data privacy and blood donations (RA 10173)',
    icon: 'privacy',
    summary: 'Handle donor and household information carefully, especially blood and health records.',
    steps: [
      'Record only the personal data the MSWDO actually needs: donor name, contact email when the donor agrees, barangay, item, and quantity.',
      'Tick Keep donor private when the donor asks not to appear on the public dashboard. Staff still see the full record.',
      'Blood and health-related donations are sensitive personal information under the Data Privacy Act. Get the donor’s explicit consent first, then tick the consent box in the donation form.',
      'Never put blood type, diagnosis, medical notes, or donor identity in the public description, news, or public dashboard.',
      'Share donor and household data only with authorized MSWDO staff for aid, verification, and official reports.',
      'When someone asks to correct or remove their data, correct the record, or archive it from the donor registry / Archive page. Permanent deletion is only for approved requests.',
      'A data breach or lost device must be reported to the MSWDO data protection officer right away.',
    ],
    tips: [
      'The donation form blocks a blood entry until the consent box is ticked.',
      'Private donations are hidden from the public feed only; they are not hidden from staff.',
    ],
    warn: 'Do not copy donor lists to personal phones, chats, or email. Personal data must stay inside the authorized MSWDO workspace.',
  },
  {
    id: 'beneficiaries',
    title: 'Individual aid',
    icon: 'beneficiaries',
    summary: 'Open Aid distribution in the blue Admin menu, then choose Individual aid to assign aid to one household at a time.',
    steps: [
      'Use the filter chips: All, Pending verification, Verified, Pending profile, Deceased, Eligible, Logged in within 7 days, No login for 30+ days, Aid in last 30 days, 4Ps, and Possible duplicate registrations.',
      'This page is for one household at a time (including walk-ins). To give the same aid to several households, open Aid distribution in the blue Admin menu, then choose Batch distribution — that is the only multi-household assignment tool.',
      'Each household shows an account activity badge (Active now, days, weeks, months, or years inactive) based on the beneficiary’s last login.',
      'Tap Verify household to review the details, then Confirm & verify household. Verification and aid assignment are separate actions.',
      'Once the household is verified, tap Assign aid: choose the item, quantity, unit, and which confirmed donation it comes from. The unit list only offers units that match the item. Tap Assign aid & create QR.',
      'Step 3 shows the QR. It appears immediately in the household’s beneficiary dashboard — show them where to find it under My aid & QR.',
      'For a household that is already verified, tap Assign aid to give more aid without repeating the check.',
      'Tap Edit to correct the household head, barangay, household size, or contact number. The barangay list only has the 22 barangays of Manolo Fortich. Changing the barangay (for example Alae → Damilag) keeps the old barangay as a transfer note in the registry and Reports. A household outside Manolo Fortich is automatically unverified and cannot be given aid. When staff move it back to an official barangay, it is verified again automatically.',
      'If a beneficiary has died, tap Mark deceased and add an optional note. The record stays visible with a Deceased badge and cannot be given new aid; use Restore as active if the status was wrong.',
      'Tap Archive to remove a household that is no longer part of the program. In the archive window you can tick Return the items… to inventory, then confirm with Archive & return stock.',
    ],
    tips: [
      'Beneficiaries no longer choose items. They only fill in their household details once (name, barangay, home address, contact number, family members, and 4Ps status); staff decide what each household receives.',
      'The household fill-up form is always available in the beneficiary dashboard under Profile → Household details for the registry, and appears on Overview / My aid & QR whenever details are incomplete. Saving there updates the registry row, including family members and household size.',
      'Multi-household assignment happens only in Batch Management. Its quantity is per household (total = quantity × households); assigning aid never deducts inventory.',
      'Newly assigned QRs appear in the beneficiary dashboard right away while it is open; no refresh is needed.',
      'Only verified households can be assigned aid. Use Remove verification in the modal to undo a mistaken check.',
      'If a household says Aid limit reached, open Aid distribution in the blue Admin menu, then choose Aid limits to raise its limit or see how many slots it has used.',
      'Possible duplicates helps you spot the same family entered twice before you assign more aid.',
      'Last online is based on the account’s last sign-in, not live location. Use it as a guide when checking whether an account is still active.',
      'Donor and beneficiary accounts are separate. A donor account cannot log in to the beneficiary portal or receive aid unless it registered as a beneficiary.',
      'Anything archived here can be restored from the Archive page.',
    ],
    warn: 'If a household returned its items to inventory, restoring it later takes that stock out of inventory again.',
  },
  {
    id: 'batches',
    title: 'Batch Management',
    icon: 'batch',
    summary: 'Batch distribution plans events for many households; Individual aid handles one household or a walk-in.',
    steps: [
      'Open Aid distribution in the blue Admin menu, choose Batch distribution (or the Aid button on a phone), and tap New batch distribution.',
      'Enter the batch name and number, distribution date, barangay, status and any notes.',
      'Tick confirmed donations. Each one shows its recorded quantity and current stock. Choose Qty / household to enter the amount for each household, or Split total to enter one amount (for example 5000) that is divided equally among the selected households — 5 households would get 1000 each. Any remainder is shown as "left over".',
      'Choose the barangay (or All barangays) in Select households. Every registered account in that barangay is listed, but only verified households can be ticked — verify unverified ones first in Individual aid. An account with an unreleased QR shows QR ready: that QR is reused, not duplicated. Accounts already in another Pending or Ongoing batch cannot be selected.',
      'Tap Create batch & QRs. One QR is created per household per selected item and appears in that household’s My aid & QR tab.',
      'Open a batch’s Details to see its donations, households, QR codes and release progress. Change its status to Ongoing, then Completed when the hand-over is finished.',
      'Scan each QR in Release aid to record the actual hand-over; the batch progress updates with the released count.',
    ],
    tips: [
      'In the blue Admin menu, open Aid distribution, then choose Individual aid for one household or a walk-in, or Batch distribution to plan an event for many households. Old links to the beneficiary registry still open Individual aid.',
      'Batch totals are checked against the donation record and Inventory on hand before saving. Creating a batch does not reduce stock. Stock changes only when a confirmed donation is recorded, corrected or archived.',
      'A donation or household already in a Pending or Ongoing batch cannot be added to a new batch. Mark the old batch Completed before reusing them.',
      'Households that have reached their aid limit are disabled in the batch list. If the planned QRs would push a household over its limit, the form lists the affected households before saving.',
      'Batches use the same aid records as the registry, so reports and aid history stay consistent.',
      'There is no separate bulk button in the registry anymore — every multi-household assignment is a batch, keeping the plan, QRs and release progress in one place.',
      'Run 20261202_batch_management.sql in the Supabase SQL Editor again after updating so the form accepts an existing unreleased QR in a batch.',
    ],
    warn: 'Run 20261202_batch_management.sql in the Supabase SQL Editor once before using Batch Management.',
  },
  {
    id: 'aid-limits',
    title: 'Aid limits',
    icon: 'limit',
    summary: 'Set how many times a household may receive aid, and give one household a different limit when needed.',
    steps: [
      'Open Aid limits under Release aid in the blue Admin menu.',
      'Enter the Maximum aid for every household, choose whether it counts over Lifetime, Per year, or Per month, then tap Save global limit. Leave the number blank for no limit.',
      'The top cards show how many households have a limit, how many have reached it, and how many have a custom limit.',
      'In Household limits, each row shows the household’s used and remaining slots. Type a custom number and tap Save limit to replace the global limit for that household.',
      'Tap Use global to remove a custom limit so the household follows the default again.',
      'The limit counts assigned QRs that are not yet released, plus aid released inside the selected period. Archiving an unreleased QR frees its slot.',
    ],
    tips: [
      'The database checks the limit when staff assign aid and again when a QR is released, so lowering the limit can block a release until extra QRs are archived or the limit is raised.',
      'A household at its limit shows Aid limit reached in Individual aid and is disabled in Batch distribution, so staff cannot accidentally create an extra QR.',
      'Use a per-household custom limit for special cases, such as a household that should receive one extra round.',
    ],
    warn: 'Run 20261204_beneficiary_aid_limits.sql in the Supabase SQL Editor once before using Aid limits.',
  },
  {
    id: 'distribution',
    title: 'Releasing assigned aid',
    icon: 'distribution',
    summary: 'Scan the household’s QR and confirm the aid you hand over.',
    steps: [
      'Households do not file claims. Staff verify the household and assign the item + donation in Individual aid (open Aid distribution in the blue Admin menu); the QR then appears in the household’s My aid & QR tab.',
      'Open Release aid and scan the QR shown on the beneficiary’s screen, or type/paste the code underneath it.',
      'Check the Aid to give panel: item, quantity, household, barangay, QR code and donation source.',
      'Tap Give this aid & confirm release once the household actually receives the item. The record then shows as Released in their aid history.',
      'If the wrong beneficiary or item was assigned, tap Decline / cancel this aid instead of releasing it. The QR is hidden from the beneficiary, moved to Archive, and the household’s aid slot is freed for a corrected assignment.',
      'Use the Ready to release / Released / All filters and the Day / Weekly / Monthly / All period chips to shorten the list. Find a record by household name, item, or code.',
    ],
    tips: [
      'Assigning aid does not change inventory. Stock still moves only when a confirmed donation is recorded, corrected, or archived.',
      'Staff pick the donation source in the registry, so it appears here for the hand-over record. Private donors show only their first initial; open the Donations record if you need the full name.',
      'The QR contains the claim code, so typing the code also works if the camera cannot scan it.',
      'A code can only be released once. Scanning it again shows the original release date.',
      'Declined aid is not released. It stays in Archive → Distributions, where it can be restored if the decline was a mistake.',
      'Period chips use the hand-over date for released aid and the assignment date for aid still waiting. Tap All under Period to clear it.',
    ],
    warn: 'Scan and release only when the item and quantity in the panel match what you are actually giving.',
  },
  {
    id: 'distribution-record',
    title: 'Distribution record',
    icon: 'record',
    summary: 'See exactly what was handed over, to which household, in which batch, and by whom.',
    steps: [
      'Open Aid distribution in the blue Admin menu, then choose Distribution record, or tap Distribution record → on the Release aid page.',
      'The What was distributed panel totals the quantity per item and unit for the current filter — this is the list of items actually given out.',
      'Use the search box to find an item, household, QR code, batch or staff member. Filter by release date, batch (or walk-in aid) and barangay; use Day, Weekly, Monthly or All for quick dates.',
      'Each record shows the item and quantity, household, barangay, batch, releasing staff and QR code. Records are newest first.',
      'Tap Print for a paper copy of the filtered record.',
    ],
    tips: [
      'Only QRs confirmed in Release aid appear here. Aid that is assigned but not yet released remains in Reports and Release aid.',
      'Totals are never added across different units: 5 sacks and 3 kg stay as separate item lines.',
      'Archived records stay in the Archive tab; they are not part of this record.',
      'The page shows the latest 1,000 released records.',
    ],
    warn: null,
  },
  {
    id: 'inventory',
    title: 'Inventory and stock details',
    icon: 'inventory',
    summary: 'See what is on hand and open the donations behind each item.',
    steps: [
      'The stat cards show Total items, Low stock (10 or fewer), Out of stock, and Expiring soon (within 30 days).',
      'Use the search box or the category chips to find an item.',
      'An item card shows its expiration date if one was set. Tap View donors → to open its stock details.',
      'Expiry dates entered while recording or editing a donation are copied to Inventory automatically. In stock details you can still set or clear the Expiration date and tap Save date. Expired and expiring-soon items also appear on the admin and donor dashboards.',
      'Inside the window, Edit corrects a donation (including its expiry date) and Archive removes a wrong one.',
      'When an item has no active donations left, use Delete item from inventory to remove an empty or misspelled item.',
    ],
    tips: [
      'Stock goes up when a confirmed whole-number donation is recorded, and adjusts back if it is corrected or archived. Negative amounts and decimals are rejected; assigning or releasing aid does not reduce stock.',
      'Items at or below 10 are flagged as low stock so you can request a new requisition early.',
      'An item is "expiring soon" from 30 days before its expiration date, and shows as "Expired" once that date has passed.',
    ],
    warn: 'Archiving a donation is the correct way to fix a wrong entry. Deleting the item itself only removes the empty stock card.',
  },
  {
    id: 'reports',
    title: 'Reports',
    icon: 'reports',
    summary: 'Print or export activity reports for a chosen period. Report generator and Requisition (RIS) are separate pages in the blue Admin menu.',
    steps: [
      'Open Reports, Report generator, or Requisition (RIS) directly in the blue Admin menu.',
      'Pick a quick date range or set your own dates. Dates with records shows how many records fall on each day.',
      'Switch between Charts & insights, Summary, Stock status, Beneficiaries, Barangay summary, Donors, and Donor registry.',
      'Summary shows totals and a bar chart. Tap Days, Weeks, Months, or Years to change the grouping, and use Previous / Next / Latest to move the window. The chart is not affected by the date filter. Below it are the per-barangay and per-donor bars and the households served.',
      'In the Beneficiaries tab, every registered household is listed — including those that have not been given aid yet, accounts still pending profile completion, and households marked deceased. They show a No aid yet, Pending profile, or Deceased badge; transfers and status notes appear as text. Tap one to see its details. Households that received aid show their serial and distribution records.',
      'Claimed means the QR was scanned in Release aid and the item was actually handed over. Unclaimed means the aid is assigned but still waiting for release. Reports shows both together: the summary cards show claimed and unclaimed counts and item totals, and each household card shows its own claimed/unclaimed badges.',
      'Tap Print report for a paper copy. It prints the formal report (donations, distributions, inventory, beneficiaries) for the selected dates; when Summary is open, the graphical summary is added before it.',
      'Tap Download CSV to save the tab that is open (with the current date filter) as a spreadsheet file. Summary exports the selected window.',
      'The Donors tab shows what each registered donor gave and when. Messages and replies are handled in the Messenger inbox, not here.',
      'In the Donor registry tab, the Donor list and Private donor list sit side by side. The Donor list includes guests who donated without an account and shows the items they gave. Use the Private donor list to Enable or Disable a private donor as an aid source. Enabled donors appear in the staff assignment list with only the first letter of the name.',
      'Distribution records can be corrected with Edit or removed with Archive.',
    ],
    tips: [
      'Exports follow the dates and tab selected on screen, so check both before sending a file.',
      'Disabling a private donor only hides it from the aid assignment list; the donation record and stock stay unchanged.',
      'Comments and records you archive leave the active reports and appear in the Archive page.',
    ],
    warn: null,
  },
  {
    id: 'messages',
    title: 'Messages and notifications',
    icon: 'chat',
    summary: 'Chat with donors and households in one simple inbox.',
    steps: [
      'Tap the bell at the top-right of the page header (same as the beneficiary dashboard), or open Messages in the blue Admin menu. The red number shows comments that still need a reply.',
      'The list on the left shows donors and beneficiary households. Tap a person to open the chat on the right.',
      'The chat shows their comments and your replies in order. A red number beside a name means that person still has a message waiting for a reply.',
      'Type in the box at the bottom and tap the send button (or press Enter). Your message goes to their notification bell.',
      'Use the search box to find a person by name.',
      'On a phone, tap a person to open the chat, then tap the back arrow to return to the list.',
    ],
    tips: [
      'Every message is saved in the same conversation, so it is easy to follow what was already said.',
      'The Messages button updates live when a donor or household sends a new comment.',
    ],
    warn: 'Only MSWDO admin accounts can open Messages. If sending a new message says it is not set up, run 20261208_admin_inbox.sql in the Supabase SQL Editor.',
  },
  {
    id: 'report-generator',
    title: 'Report generator',
    icon: 'generator',
    summary: 'Prepare the editable accomplishment report for printing or PDF.',
    steps: [
      'Open Report generator in the blue Admin menu, then fill in the editable template fields.',
      'Edit the accomplishment lists so they match the period you are reporting.',
      'Add photos to the photo slots and complete the signature blocks.',
      'Tap Print / Save as PDF when the report is ready.',
    ],
    tips: [
      'Signature and date lines are left blank on purpose so they can be signed by hand.',
    ],
    warn: 'Changes are only included if they are typed into the template before you print.',
  },
  {
    id: 'ris',
    title: 'Requisition (RIS)',
    icon: 'generator',
    summary: 'Create, issue, and track Requisition and Issue Slips.',
    steps: [
      'Open Requisition (RIS) in the blue Admin menu.',
      'Filter the list by Draft, Issued, or Cancelled.',
      'Tap New RIS, fill in the request, then choose Save & preview or Save & mark as issued.',
      'Use View / Print to produce a paper copy, or Edit to correct a draft.',
      'Tap Mark issued when the items are actually released, or Cancel if the request will not be completed.',
    ],
    tips: [
      'RIS numbers are generated automatically when you save, so leave the number field alone.',
    ],
    warn: 'Cancelling keeps the slip on record under Cancelled. It does not delete it.',
  },
  {
    id: 'archive',
    title: 'Archive, restore, and delete forever',
    icon: 'archive',
    summary: 'Review removed records, bring them back, or delete them permanently.',
    steps: [
      'Open Archive and choose All, Donations, Distributions, Beneficiaries, or Comments.',
      'Use the search box and the Newest / Oldest sort to find the record.',
      'Tap Restore to return a record to the active lists and reports.',
      'Tap Delete, then confirm with Yes, delete to remove it permanently.',
    ],
    tips: [
      'Restoring a donation makes it count in Inventory and reports again.',
      'Check the record twice before deleting — there is no undo.',
    ],
    warn: 'Delete forever cannot be undone. Restoring a household that had its stock returned will deduct that stock again.',
  },
  {
    id: 'staff-profile',
    title: 'Staff profile',
    icon: 'staff',
    summary: 'Set the name that appears on the records you save.',
    steps: [
      'Open Staff profile and enter your First name and Last name.',
      'Tap Verify my name to confirm the spelling is correct.',
      'Tap Save changes.',
      'Under Appearance, choose Light or Dark. Your choice is saved to this account on this device.',
      'The User manual card at the bottom of Staff profile opens this guide at any time.',
      'To add another MSWDO account, give the staff member the single MSWDO code privately.',
      'They open Admin login → Register, enter their name, email, password, and that code, then log in.',
    ],
    tips: [
      'The page lists where your name is used, so you can check before saving.',
      'There is only one MSWDO code. It never expires, so there is no generator or revoke list to manage.',
      'Treat the code like a password. Never post it in chat groups or public pages.',
    ],
    warn: 'Your staff name appears on donations and official reports. Verify it before you record anything official.',
  },
  {
    id: 'offline',
    title: 'Offline mode and syncing',
    icon: 'offline',
    summary: 'Keep working without signal and upload once the connection returns.',
    steps: [
      'When there is no signal, the status pill says Offline — entries are saved on this device.',
      'Keep recording donations as usual — they are stored in a queue on the device until you are online again.',
      'Tap Upload now to sync immediately, or wait — the app retries every 30 seconds.',
      'If an upload fails, the pill shows the failed count and the error. Fix the connection and retry.',
      'Verifying a household, assigning aid, and scanning a QR to release aid need an internet connection — do these at the distribution table or once signal returns.',
    ],
    tips: [
      'Open the app once while online before going to the field so the pages are cached.',
      'Donations can be recorded offline; household verification and aid release cannot.',
    ],
    warn: 'Do not clear the browser data or uninstall the app while entries are still waiting to upload.',
  },
  {
    id: 'public-view',
    title: 'What the public dashboard shows',
    icon: 'globe',
    summary: 'The public page only shows confirmed, public, non-archived donations.',
    steps: [
      'Visitors see the total donations, households, and served counts, plus the recent donations feed.',
      'Private donations stay hidden, and the donor shows as Anonymous where a name is not public.',
      'Donations you archive disappear from the public feed automatically.',
      'The feed refreshes every 60 seconds and shows an Updated time.',
    ],
    tips: [
      'If a visitor still sees an old entry, press Ctrl + Shift + R (hard refresh) to load the newest app version.',
    ],
    warn: 'Never write a household contact number or full address in the item or donor name fields — the public feed can show them.',
  },
  {
    id: 'architecture',
    title: 'How the system is built (architecture)',
    icon: 'architecture',
    summary: 'The three parts of BantayAyuda, and which one holds the official record.',
    steps: [
      'BantayAyuda has three parts: the app on your device (the screens you tap), the Supabase cloud service (sign-in, database, and photos), and the internet connection between them.',
      'There is no separate office server. The app talks directly to Supabase, and the database decides what each signed-in account is allowed to see or change.',
      'Every account has one role: donor, beneficiary, or admin. The role decides which portal opens after sign-in, and the database enforces the same rule.',
      'The app is installed from the web page and keeps a copy on your device. That is why some pages open, and donations can still be recorded, without signal.',
      'Stock in Inventory only moves when a donation is recorded, corrected, or archived. Assigning or releasing aid does not subtract stock.',
      'Notifications and stock counts update live from Supabase whenever the connection is available.',
      'The app is hosted on Vercel and the data lives in Supabase. Both accounts should belong to the MSWDO after turnover.',
    ],
    tips: [
      'Because the database enforces security, never share your account or try to open another portal with it.',
      'If the app looks outdated, hard refresh (Ctrl + Shift + R) to load the newest version.',
    ],
    warn: 'The app on your device is only a window into the database. A record is official once it is saved in Supabase — check that offline entries have uploaded before closing.',
  },
  {
    id: 'troubleshooting',
    title: 'Troubleshooting',
    icon: 'wrench',
    summary: 'Quick fixes for the problems staff meet most often.',
    steps: [
      'Archive shows a message about a missing database update: ask the system administrator to run the donation archive migration in the Supabase SQL Editor, then try again.',
      'An archived donation is still on the public dashboard: wait one minute, then hard refresh the browser. The database policy and the app cache both need to update once.',
      'The PIN no longer works: use Forgot PIN — sign in again, which needs internet.',
      'Stock looks wrong after fixing a donation: open Inventory, find the item, and check the remaining active donations with View donors.',
      'Entries recorded offline are missing online: check the status pill, then tap Upload now.',
      'Verify & assign aid or Release aid says a database update is needed: ask the system administrator to run 20261201_verified_assigned_aid.sql in the Supabase SQL Editor, then try again.',
      'Aid limits shows a one-time database setup message: ask the system administrator to run 20261204_beneficiary_aid_limits.sql in the Supabase SQL Editor, then reload the page.',
      'The notification bell says notifications are not available yet: ask the system administrator to run 20261206_notifications.sql in the Supabase SQL Editor, then reload the page.',
      'A newly registered beneficiary still shows Pending profile or cannot be given aid: ask the system administrator to run 20261207_beneficiary_signup_household.sql in the Supabase SQL Editor, then reload the page.',
    ],
    tips: [
      'When reporting a problem, include the page name, what you tapped, and the exact message on screen.',
    ],
    warn: null,
  },
]

function Section({ section, open, onToggle }) {
  return (
    <Card className="overflow-hidden break-inside-avoid">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-line-soft/30 sm:p-5"
      >
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-admin-light text-admin-dark">
          <Icon path={icons[section.icon] || icons.book} className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-ink">{section.title}</span>
          <span className="mt-0.5 block text-[11px] leading-snug text-faint sm:text-xs">{section.summary}</span>
        </span>
        <Icon
          path={icons.chevron}
          className={`mt-1 h-4 w-4 shrink-0 text-faint transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="space-y-3 border-t border-line-soft px-4 pb-4 pt-3 sm:px-5 sm:pb-5">
          <ol className="space-y-2">
            {section.steps.map((step, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-line-soft text-[10px] font-bold text-muted">
                  {i + 1}
                </span>
                <span className="text-xs leading-relaxed text-muted sm:text-[13px]">{step}</span>
              </li>
            ))}
          </ol>

          {section.tips?.length > 0 && (
            <div className="rounded-lg border border-donor/20 bg-donor-light/40 px-3 py-2">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-donor-dark">
                <Icon path={icons.tip} className="h-3.5 w-3.5" />
                Good to know
              </div>
              <ul className="mt-1 space-y-1">
                {section.tips.map((tip, i) => (
                  <li key={i} className="text-[11px] leading-relaxed text-donor-dark sm:text-xs">
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {section.warn && (
            <div className="flex gap-2 rounded-lg border border-warn-text/30 bg-warn-bg px-3 py-2">
              <Icon path={icons.warn} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn-text" />
              <p className="text-[11px] font-semibold leading-relaxed text-warn-text sm:text-xs">{section.warn}</p>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

export default function AdminManual() {
  const [query, setQuery] = useState('')
  const [openIds, setOpenIds] = useState(() => new Set([SECTIONS[0].id]))
  const [printing, setPrinting] = useState(false)

  // Printing should include every section, even the ones that are collapsed.
  useEffect(() => {
    const before = () => setPrinting(true)
    const after = () => setPrinting(false)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return SECTIONS
    return SECTIONS.filter((s) =>
      [s.title, s.summary, ...s.steps, ...(s.tips || []), s.warn || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    )
  }, [query])

  function toggle(id) {
    setOpenIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function jumpTo(id) {
    setOpenIds((prev) => new Set(prev).add(id))
    requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  return (
    <>
      <PageBanner
        title="User manual"
        description="How to use every admin page — search for the button you see on screen."
        icon={<Icon path={icons.book} className="h-6 w-6 sm:h-7 sm:w-7" />}
      >
        <Link
          to="/admin/staff-profile"
          className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/25"
        >
          <Icon path={icons.back} className="h-3.5 w-3.5" />
          Staff profile
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-bold text-admin-dark shadow-sm transition hover:bg-white/90"
        >
          <Icon path={icons.print} className="h-3.5 w-3.5" />
          Print manual
        </button>
      </PageBanner>

      {/* Quick start */}
      <Card className="mb-3 p-4 sm:mb-4 sm:p-5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-donor-light text-donor-dark">
            <Icon path={icons.check} className="h-3.5 w-3.5" />
          </span>
          <h2 className="text-sm font-bold text-ink">Quick start</h2>
        </div>
        <ol className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-5 sm:gap-2.5">
          {QUICK_START.map((item, i) => (
            <li key={item.label} className="rounded-lg border border-line-soft bg-line-soft/25 px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-wide text-admin-dark">Step {i + 1}</div>
              <div className="mt-0.5 text-xs font-bold text-ink">{item.label}</div>
              <div className="mt-0.5 text-[11px] leading-snug text-faint">{item.hint}</div>
            </li>
          ))}
        </ol>
      </Card>

      {/* Search + jump links */}
      <div className="no-print sticky top-0 z-20 -mx-3 mb-3 bg-cream/95 px-3 py-2 backdrop-blur sm:mx-0 sm:rounded-card sm:px-3">
        <label className="relative block">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint">
            <Icon path={icons.search} className="h-4 w-4" />
          </span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the manual — e.g. archive, private, offline…"
            className="w-full rounded-lg border border-line bg-white py-2.5 pl-9 pr-3 text-xs text-ink shadow-sm outline-none transition focus:border-admin/50 focus:ring-2 focus:ring-admin/20 sm:text-sm"
          />
        </label>
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => jumpTo(s.id)}
              className="shrink-0 rounded-full border border-line bg-white px-2.5 py-1 text-[10px] font-semibold text-muted transition hover:border-admin/40 hover:text-admin-dark"
            >
              {s.title}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2.5 sm:space-y-3">
        {results.map((section) => (
          <div key={section.id} id={section.id} className="scroll-mt-28">
            <Section
              section={section}
              open={printing || query.trim() !== '' || openIds.has(section.id)}
              onToggle={() => toggle(section.id)}
            />
          </div>
        ))}

        {results.length === 0 && (
          <Card className="p-5 text-center">
            <p className="text-sm font-semibold text-ink">No topic matched “{query}”.</p>
            <p className="mt-1 text-xs text-faint">
              Try a simpler word like archive, donation, release, verify, stock, or offline.
            </p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="no-print mt-3 rounded-lg bg-admin px-4 py-2 text-xs font-bold text-white transition hover:bg-admin-dark"
            >
              Clear search
            </button>
          </Card>
        )}
      </div>

      <Card className="mt-3 p-4 sm:mt-4 sm:p-5">
        <h2 className="text-sm font-bold text-ink">Still stuck?</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Ask the system administrator to check the database side. When reporting a problem, include the page you were
          on, the button you tapped, and the exact message that appeared.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            to="/admin/dashboard"
            className="inline-flex items-center gap-1.5 rounded-lg bg-admin px-4 py-2 text-xs font-bold text-white transition hover:bg-admin-dark"
          >
            <Icon path={icons.overview} className="h-3.5 w-3.5" />
            Back to dashboard
          </Link>
          <Link
            to="/admin/donations"
            className="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-xs font-bold text-muted transition hover:bg-line-soft/40"
          >
            Start recording donations
            <Icon path={icons.arrow} className="h-3.5 w-3.5" />
          </Link>
        </div>
      </Card>
    </>
  )
}
