export default function Card({ children, className = '', style, interactive = false, ...rest }) {
  return (
    <div
      className={`${interactive ? 'app-card-interactive' : 'app-card'} ${className}`}
      style={style}
      {...rest}
    >
      {children}
    </div>
  )
}
