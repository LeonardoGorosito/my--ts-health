import { useMemo, useState } from 'react'
import { Link, Navigate, useOutletContext } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, Download, FileSpreadsheet, Upload } from 'lucide-react'
import { api } from '../../lib/axios'
import { apiMessage, canManage } from '../../lib/clinic'
import { FIELDS, buildClients, guessMapping, readSpreadsheet, templateCsv } from '../../lib/clientImport'
import type { Cell, FieldKey, Mapping } from '../../lib/clientImport'
import { speciesName } from '../../lib/species'
import { card, inputClass, primaryButton, secondaryButton } from '../../components/clinic/ui'
import type { ClinicOutlet } from './ClinicShell'

// ==========================================================
// IMPORTAR CLIENTES Y PACIENTES (/clinica/clientes/importar) — solo quien administra
// 1) subir Excel o CSV  2) revisar columnas  3) vista previa  4) importar en tandas
// ==========================================================

const BATCH = 100
type Result = { clientsCreated: number; clientsMatched: number; patientsCreated: number; patientsSkipped: number }

export function ImportClients() {
  const { membership } = useOutletContext<ClinicOutlet>()
  const clinicId = membership.clinic.id
  const queryClient = useQueryClient()
  const [fileName, setFileName] = useState('')
  const [headers, setHeaders] = useState<string[]>([])
  const [rows, setRows] = useState<Cell[][]>([])
  const [map, setMap] = useState<Mapping>({})
  const [reading, setReading] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<Result | null>(null)

  const built = useMemo(() => (rows.length ? buildClients(rows, map) : null), [rows, map])
  if (!canManage(membership.role)) return <Navigate to="/clinica/clientes" replace />

  const onFile = async (file: File | undefined) => {
    if (!file) return
    if (file.size > 5 * 1024 * 1024) return toast.error('El archivo es muy grande (máximo 5 MB)')
    setReading(true)
    setResult(null)
    try {
      const data = await readSpreadsheet(file)
      if (data.length < 2) { toast.error('El archivo no tiene filas para importar'); return }
      if (data.length > 5001) { toast.error('Máximo 5.000 filas por archivo: dividilo en partes'); return }
      const head = data[0].map((c) => String(c ?? '').trim())
      setFileName(file.name)
      setHeaders(head)
      setRows(data.slice(1))
      setMap(guessMapping(head))
    } catch {
      toast.error('No pudimos leer el archivo. Probá guardarlo como .xlsx o .csv')
    } finally {
      setReading(false)
    }
  }

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([templateCsv()], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'plantilla-clientes-pethealth.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const runImport = async () => {
    if (!built?.clients.length) return
    const patients = built.clients.reduce((s, c) => s + c.patients.length, 0)
    if (!window.confirm(`Se van a importar ${built.clients.length} clientes y ${patients} pacientes. Los clientes que ya existen (mismo DNI o teléfono) no se duplican. ¿Seguir?`)) return
    const total: Result = { clientsCreated: 0, clientsMatched: 0, patientsCreated: 0, patientsSkipped: 0 }
    setProgress(0)
    try {
      for (let i = 0; i < built.clients.length; i += BATCH) {
        const chunk = built.clients.slice(i, i + BATCH).map((c) => ({ name: c.name, lastname: c.lastname, dni: c.dni, phone: c.phone, email: c.email, address: c.address, notes: c.notes, patients: c.patients }))
        const { data } = await api.post<Result>(`/clinics/${clinicId}/import`, { clients: chunk })
        for (const k of Object.keys(total) as (keyof Result)[]) total[k] += data[k]
        setProgress(Math.min(built.clients.length, i + BATCH))
      }
      setResult(total)
      setRows([])
      toast.success('Importación terminada')
    } catch (err) {
      setResult(total.clientsCreated || total.patientsCreated ? total : null)
      toast.error(apiMessage(err, 'Se cortó la importación. Lo que ya entró quedó guardado: podés volver a subir el archivo sin duplicar.'))
    } finally {
      setProgress(null)
      queryClient.invalidateQueries({ queryKey: ['clinic', clinicId] })
    }
  }

  const missingName = map.lastname === undefined && map.name === undefined && map.fullName === undefined
  const errors = built?.issues.filter((i) => i.level === 'error') ?? []
  const warnings = built?.issues.filter((i) => i.level === 'warning') ?? []
  const patientCount = built?.clients.reduce((s, c) => s + c.patients.length, 0) ?? 0

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/clinica/clientes" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-700 hover:underline dark:text-gray-300"><ArrowLeft size={16} aria-hidden="true" /> Clientes</Link>
      <div>
        <h2 className="font-brand text-2xl font-bold text-gray-900 dark:text-white">Importar clientes y pacientes</h2>
        <p className="mt-1 max-w-2xl text-gray-600 dark:text-gray-400">
          Subí un Excel o CSV con una fila por mascota y los datos del dueño. Las filas del mismo dueño (mismo DNI, teléfono o nombre) se juntan en un solo cliente. Podés exportarlo de tu sistema anterior o completar nuestra plantilla.
        </p>
      </div>

      {result && (
        <section role="status" className="rounded-3xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-900/20 dark:text-emerald-100">
          <h3 className="font-semibold">Listo</h3>
          <ul className="mt-2 space-y-1 text-sm">
            <li><strong className="tabular-nums">{result.clientsCreated}</strong> clientes nuevos{result.clientsMatched > 0 && <> · <strong className="tabular-nums">{result.clientsMatched}</strong> ya estaban cargados</>}</li>
            <li><strong className="tabular-nums">{result.patientsCreated}</strong> pacientes nuevos{result.patientsSkipped > 0 && <> · <strong className="tabular-nums">{result.patientsSkipped}</strong> ya existían y no se duplicaron</>}</li>
          </ul>
          <Link to="/clinica/clientes" className={`${primaryButton} mt-4`}>Ver clientes</Link>
        </section>
      )}

      <section className={`${card} flex flex-col gap-4 sm:flex-row sm:items-center`}>
        <label className={`${primaryButton} cursor-pointer`}>
          <Upload size={18} aria-hidden="true" /> {reading ? 'Leyendo...' : rows.length ? 'Elegir otro archivo' : 'Elegir archivo'}
          <input type="file" accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" className="sr-only" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
        </label>
        <p className="flex-1 text-sm text-gray-600 dark:text-gray-400">
          {fileName && rows.length ? <><FileSpreadsheet size={16} aria-hidden="true" className="mr-1 inline align-[-3px]" />{fileName} · {rows.length} filas</> : 'Formatos: .xlsx o .csv, hasta 5.000 filas. Si tenés un .xls viejo, guardalo como .xlsx.'}
        </p>
        <button type="button" onClick={downloadTemplate} className={secondaryButton}><Download size={16} aria-hidden="true" /> Descargar plantilla</button>
      </section>

      {rows.length > 0 && built && (
        <>
          <section className={card} aria-labelledby="map-title">
            <h3 id="map-title" className="font-semibold text-gray-900 dark:text-white">Columnas</h3>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Las reconocimos por el título. Revisá que cada dato apunte a la columna correcta.</p>
            {(['client', 'patient'] as const).map((group) => (
              <div key={group} className="mt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{group === 'client' ? 'Dueño' : 'Mascota'}</p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {FIELDS.filter((f) => f.group === group).map((f) => (
                    <div key={f.key}>
                      <label htmlFor={`map-${f.key}`} className="mb-1 block text-sm font-semibold text-gray-800 dark:text-gray-200">{f.label}</label>
                      <select
                        id={`map-${f.key}`}
                        value={map[f.key] ?? ''}
                        onChange={(e) => setMap((m) => { const next = { ...m }; if (e.target.value === '') delete next[f.key as FieldKey]; else next[f.key as FieldKey] = Number(e.target.value); return next })}
                        className={`${inputClass} py-2`}
                      >
                        <option value="">— No está —</option>
                        {headers.map((h, i) => <option key={i} value={i}>{h || `Columna ${i + 1}`}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>

          <section className={card} aria-labelledby="preview-title">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h3 id="preview-title" className="font-semibold text-gray-900 dark:text-white">Vista previa</h3>
              <p className="text-sm text-gray-700 dark:text-gray-300"><strong className="tabular-nums">{built.clients.length}</strong> clientes · <strong className="tabular-nums">{patientCount}</strong> pacientes</p>
            </div>
            {missingName && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-900 dark:bg-red-900/20 dark:text-red-100">Elegí la columna del nombre o apellido del dueño.</p>}
            {(errors.length > 0 || warnings.length > 0) && (
              <details className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-900/20 dark:text-amber-100" open={errors.length > 0 && errors.length < 20}>
                <summary className="cursor-pointer font-semibold">
                  {errors.length > 0 && `${errors.length} ${errors.length === 1 ? 'fila no se importa' : 'filas no se importan'}`}{errors.length > 0 && warnings.length > 0 && ' · '}{warnings.length > 0 && `${warnings.length} ${warnings.length === 1 ? 'aviso' : 'avisos'}`}
                </summary>
                <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto">
                  {[...errors, ...warnings].slice(0, 300).map((i, n) => <li key={n}><span className="tabular-nums">Fila {i.row}:</span> {i.message}</li>)}
                </ul>
              </details>
            )}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs text-gray-600 dark:text-gray-400">
                  <tr><th scope="col" className="pb-2 font-semibold">Dueño</th><th scope="col" className="pb-2 font-semibold">DNI / teléfono</th><th scope="col" className="pb-2 font-semibold">Mascotas</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-zinc-800">
                  {built.clients.slice(0, 50).map((c) => (
                    <tr key={c.key} className="align-top">
                      <td className="py-2 font-semibold text-gray-900 dark:text-white">{c.lastname}, {c.name}</td>
                      <td className="py-2 text-gray-700 dark:text-gray-300">{[c.dni && `DNI ${c.dni}`, c.phone].filter(Boolean).join(' · ') || '—'}</td>
                      <td className="py-2 text-gray-700 dark:text-gray-300">
                        {c.patients.length ? c.patients.map((p) => `${p.name} (${speciesName(p.species, p.sex)}${p.breed ? `, ${p.breed}` : ''})`).join(', ') : <span className="text-gray-500">sin mascotas</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {built.clients.length > 50 && <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">Y {built.clients.length - 50} clientes más.</p>}
            </div>
          </section>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            {progress !== null && <p className="text-sm text-gray-700 dark:text-gray-300" role="status">Importando {progress} de {built.clients.length} clientes...</p>}
            <button type="button" onClick={runImport} disabled={progress !== null || missingName || built.clients.length === 0} className={`${primaryButton} px-8`}>
              Importar {built.clients.length} clientes
            </button>
          </div>
        </>
      )}
    </div>
  )
}
