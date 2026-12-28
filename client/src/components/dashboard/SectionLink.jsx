import { Link } from 'react-router'

export default function SectionLink({ to, children }) {
  return (
    <Link
      to={to}
      className="text-sm font-semibold whitespace-nowrap text-brand-600 hover:text-brand-700"
    >
      {children}
    </Link>
  )
}
