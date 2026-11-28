import { NavLink, Outlet, useOutletContext } from 'react-router-dom'
import { canManage } from '../../../lib/clinic'
import type { ClinicOutlet } from '../ClinicShell'

// Pestaña "Caja": caja del día, cobros y (solo quien administra) precios y reportes
export function CashLayout() {
  const outlet = useOutletContext<ClinicOutlet>()
  const owner = canManage(outlet.membership.role)
  const links = [
    { to: '/clinica/caja', label: 'Caja del día', end: true },
    { to: '/clinica/caja/cobros', label: 'Cobros', end: false },
    ...(owner ? [{ to: '/clinica/caja/precios', label: 'Precios', end: false }, { to: '/clinica/caja/reportes', label: 'Reportes', end: false }] : []),
  ]
  return (
    <div className="space-y-6">
      <nav aria-label="Caja" className="inline-flex flex-wrap gap-1 rounded-xl bg-gray-100 p-1 dark:bg-zinc-800">
        {links.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) => `rounded-lg px-3 py-1.5 text-sm font-semibold ${isActive ? 'bg-white text-emerald-800 shadow-sm dark:bg-zinc-900 dark:text-emerald-300' : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'}`}
          >
            {l.label}
          </NavLink>
        ))}
      </nav>
      <Outlet context={outlet} />
    </div>
  )
}
