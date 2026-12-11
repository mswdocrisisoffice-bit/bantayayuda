/* Role variants follow the portal's --primary tokens, so a donor button is
   green, an admin button is red, and a beneficiary button is blue without
   duplicating hex values here. */
const variants = {
  donor: 'app-btn-primary',
  admin: 'app-btn-primary',
  beneficiary: 'app-btn-primary',
  neutral: 'app-btn-neutral',
}

export default function Button({
  children,
  variant = 'neutral',
  className = '',
  ...props
}) {
  return (
    <button
      className={`app-btn w-full ${variants[variant] || variants.neutral} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
