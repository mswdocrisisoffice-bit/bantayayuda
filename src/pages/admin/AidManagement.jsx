import { useSearchParams } from 'react-router-dom'
import PageBanner from '../../components/ui/PageBanner.jsx'
import { icons as adminIcons } from './AdminDashboard.jsx'
import BatchManagementTab from './BatchManagementTab.jsx'
import BeneficiaryRegistryTab from './BeneficiaryRegistryTab.jsx'

function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {path}
    </svg>
  )
}

const VIEWS = [
  {
    key: 'batches',
    label: 'Batch distribution',
    icon: 'batch',
    description: 'Plan one distribution event for many households, then track its QR releases.',
  },
  {
    key: 'individual',
    label: 'Individual aid',
    icon: 'beneficiaries',
    description: 'Verify one household and assign its aid and QR, including walk-ins.',
  },
]

/** One admin destination with two branches, so staff do not have to guess
 *  which of the old registry / batch pages to open. */
export default function AidManagement() {
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'individual' ? 'individual' : 'batches'
  const active = VIEWS.find((v) => v.key === view) || VIEWS[0]

  function switchView(key) {
    setParams(key === 'batches' ? {} : { view: key })
  }

  return (
    <>
      <PageBanner
        title="Batch Management"
        description="Plan group distributions and handle one-off household assignments in one place."
        icon={<Icon path={adminIcons.batch} className="h-6 w-6" />}
        className="mb-3"
      />

      <div role="tablist" aria-label="Batch Management views"
        className="mb-2 flex gap-1.5 overflow-x-auto border-b border-line-soft pb-2">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            role="tab"
            aria-selected={view === v.key}
            onClick={() => switchView(v.key)}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-bold transition ${
              view === v.key
                ? 'border-admin bg-admin text-white'
                : 'border-line-soft bg-white text-muted hover:border-admin hover:text-admin-dark'
            }`}
          >
            <Icon path={adminIcons[v.icon]} className="h-3.5 w-3.5" />
            {v.label}
          </button>
        ))}
      </div>
      <p className="mb-3 text-[11px] text-faint">{active.description}</p>

      {view === 'batches'
        ? <BatchManagementTab embedded />
        : <BeneficiaryRegistryTab embedded />}
    </>
  )
}
