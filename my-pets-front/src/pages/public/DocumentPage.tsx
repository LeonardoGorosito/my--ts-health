import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import QRCode from 'react-qr-code'
import { isAxiosError } from 'axios'
import { BadgeCheck, Download, XCircle } from 'lucide-react'
import { api } from '../../lib/axios'
import { DOC_KIND_LABEL, ageFrom, documentUrl } from '../../lib/clinic'
import type { CertificateContent, DocumentKind, PrescriptionItem } from '../../lib/clinic'
import { formatDay } from '../../lib/dates'
import { frequencyLabel } from '../../lib/treatments'
import { breedOrDefault, speciesName } from '../../lib/species'
import { Loader } from '../../components/Loader'
import { Placo } from '../../components/brand/Placo'

// ==========================================================
// DOCUMENTO VETERINARIO (/documento/:code) — público
// Receta o certificado firmado en una clínica de PetHealth. Sirve para:
// - verificarlo (el QR impreso apunta acá): auténtico, anulado o matrícula suspendida;
// - imprimirlo o guardarlo en PDF (la clínica y el dueño usan esta misma página).
// ==========================================================

type Doc = {
  kind: DocumentKind
  number: number
  date: string
  content: { items?: PrescriptionItem[]; notes?: string } & Partial<CertificateContent>
  voidedAt: string | null
  verifyCode: string
  clinic: { name: string; address: string; city: string; province: string; phone: string; email: string | null; logoUrl: string | null }
  patient: {
    name: string; species: string; breed: string | null; sex: string | null; birthDate: string | null; coat: string | null
    microchip: string | null; isCastrated: boolean; weightKg: number | null
    client: { name: string; lastname: string; dni: string | null; address: string | null; phone: string | null }
  }
  author: { name: string; license: string; issuer: string; signatureUrl: string | null; licenseActive: boolean }
}

export function DocumentPage() {
  const { code } = useParams()
  const [doc, setDoc] = useState<Doc | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.get(`/documents/verify/${code}`)
      .then((r) => setDoc(r.data))
      .catch((e) => setError((isAxiosError(e) && e.response?.data?.message) || 'No pudimos abrir el documento.'))
  }, [code])

  useEffect(() => {
    if (!doc) return
    const previous = document.title
    document.title = `${DOC_KIND_LABEL[doc.kind]} N° ${doc.number} - ${doc.patient.name}`
    return () => { document.title = previous }
  }, [doc])

  if (error) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 px-6 text-center dark:bg-gray-950">
        <Placo size={110} mood="sad" title="Placo triste" />
        <h1 className="font-brand text-2xl font-bold text-gray-900 dark:text-white">Documento no encontrado</h1>
        <p className="max-w-md text-gray-600 dark:text-gray-400">{error} Revisá el código o el QR.</p>
      </main>
    )
  }
  if (!doc) return <Loader text="Verificando el documento..." />

  const valid = !doc.voidedAt && doc.author.licenseActive
  const p = doc.patient
  const facts = [
    speciesName(p.species, p.sex), breedOrDefault(p.breed, p.species, p.sex), p.sex, ageFrom(p.birthDate),
    p.isCastrated ? (p.sex === 'Hembra' ? 'Castrada' : 'Castrado') : null,
    p.weightKg ? `${p.weightKg.toLocaleString('es-AR')} kg` : null,
  ].filter((v, i, a) => v && a.indexOf(v) === i)

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-950 print:bg-white">
      {/* Estado de verificación + acciones: no se imprime */}
      <header className="border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 print:hidden">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          {valid ? (
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
              <BadgeCheck size={20} aria-hidden="true" /> Documento auténtico, emitido en PetHealth por {doc.author.name} (Mat. {doc.author.license}).
            </p>
          ) : (
            <p className="flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-400">
              <XCircle size={20} aria-hidden="true" />
              {doc.voidedAt ? `Este documento fue anulado el ${new Date(doc.voidedAt).toLocaleDateString('es-AR')}. No es válido.` : 'La matrícula de quien lo firmó no está vigente en PetHealth.'}
            </p>
          )}
          {!doc.voidedAt && (
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">
              <Download size={18} aria-hidden="true" /> Descargar PDF
            </button>
          )}
        </div>
      </header>

      <main className="px-2 py-6 sm:px-4 print:p-0">
        <article className="record-sheet relative mx-auto max-w-[210mm] bg-white px-6 py-8 text-[13px] leading-relaxed text-gray-900 shadow-xl ring-1 ring-gray-200 sm:px-12 sm:py-12 print:max-w-none print:p-0 print:shadow-none print:ring-0">
          {doc.voidedAt && (
            <p aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center font-brand text-8xl font-bold text-red-600/15 [transform:rotate(-20deg)]">ANULADO</p>
          )}

          {/* Membrete */}
          <header className="flex items-start justify-between gap-4 border-b-2 border-emerald-600 pb-4">
            <div className="flex items-center gap-3">
              {doc.clinic.logoUrl && <img src={doc.clinic.logoUrl} alt="" className="h-14 w-14 rounded-xl object-cover" />}
              <div>
                <p className="font-brand text-lg font-bold">{doc.clinic.name}</p>
                <p className="text-xs text-gray-600">{doc.clinic.address}, {doc.clinic.city}, {doc.clinic.province}</p>
                <p className="text-xs text-gray-600">Tel. {doc.clinic.phone}{doc.clinic.email ? ` · ${doc.clinic.email}` : ''}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="font-brand text-base font-bold">{DOC_KIND_LABEL[doc.kind]}</p>
              <p className="text-xs text-gray-600">N° {String(doc.number).padStart(6, '0')}</p>
              <p className="text-xs text-gray-600">{formatDay(doc.date, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
            </div>
          </header>

          {/* Paciente y responsable */}
          <section className="mt-5 grid gap-4 rounded-xl bg-gray-50 p-4 sm:grid-cols-2 print:grid-cols-2" aria-label="Paciente">
            <div>
              <p className="text-xs font-semibold text-gray-600">Paciente</p>
              <p className="font-semibold">{p.name}</p>
              <p className="text-gray-700">{facts.join(' · ')}</p>
              {(p.coat || p.microchip) && <p className="text-gray-700">{[p.coat, p.microchip && `Microchip ${p.microchip}`].filter(Boolean).join(' · ')}</p>}
            </div>
            <div>
              <p className="text-xs font-semibold text-gray-600">Responsable</p>
              <p className="font-semibold">{p.client.name} {p.client.lastname}</p>
              <p className="text-gray-700">{[p.client.dni && `DNI ${p.client.dni}`, p.client.phone].filter(Boolean).join(' · ')}</p>
              {p.client.address && <p className="text-gray-700">{p.client.address}</p>}
            </div>
          </section>

          {/* Contenido */}
          {doc.kind === 'PRESCRIPTION' ? (
            <section className="mt-6" aria-label="Indicaciones">
              <p className="font-brand text-2xl font-bold italic text-emerald-800">Rp/</p>
              <ol className="mt-3 space-y-4">
                {(doc.content.items ?? []).map((it, i) => (
                  <li key={i} className="break-inside-avoid">
                    <p className="text-base font-semibold">{i + 1}. {it.drug}{it.presentation ? ` ${it.presentation}` : ''}</p>
                    <p className="pl-5 text-gray-800">
                      {[it.dose, frequencyLabel(it.frequencyHours).toLowerCase(), it.durationDays ? `durante ${it.durationDays} ${it.durationDays === 1 ? 'día' : 'días'}` : 'tratamiento continuo'].filter(Boolean).join(', ')}.
                    </p>
                    {it.instructions && <p className="pl-5 text-gray-700">{it.instructions}</p>}
                  </li>
                ))}
              </ol>
              {doc.content.notes && <p className="mt-5 whitespace-pre-line border-t border-gray-200 pt-3 text-gray-800">{doc.content.notes}</p>}
            </section>
          ) : (
            <section className="mt-6" aria-label="Certificado">
              <h1 className="text-center font-brand text-xl font-bold uppercase tracking-wide">{doc.content.title}</h1>
              <p className="mt-4 whitespace-pre-line text-justify text-gray-900">{doc.content.body}</p>
              {doc.content.destination && <p className="mt-3"><span className="font-semibold">Destino:</span> {doc.content.destination}</p>}
              {doc.content.vaccines && doc.content.vaccines.length > 0 && (
                <table className="record-table mt-4 w-full border-collapse text-left">
                  <thead><tr><th>Vacuna</th><th>Lote</th><th>Aplicada</th><th>Próxima dosis</th></tr></thead>
                  <tbody>
                    {doc.content.vaccines.map((v, i) => (
                      <tr key={i}>
                        <td className="font-medium">{v.name}</td>
                        <td>{v.lot || '—'}</td>
                        <td>{formatDay(v.dateApplied)}</td>
                        <td>{v.nextDueDate ? formatDay(v.nextDueDate) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}

          {/* Firma y verificación */}
          <footer className="mt-12 flex items-end justify-between gap-6 break-inside-avoid">
            <div className="flex flex-col items-center">
              <QRCode value={documentUrl(doc.verifyCode)} size={84} aria-label="QR para verificar el documento" />
              <p className="mt-1 max-w-[12rem] text-center text-[10px] leading-tight text-gray-600">Verificá este documento escaneando el QR o en {window.location.host}/documento/{doc.verifyCode}</p>
            </div>
            <div className="min-w-[14rem] text-center">
              {doc.author.signatureUrl ? (
                <img src={doc.author.signatureUrl} alt={`Firma de ${doc.author.name}`} className="mx-auto h-16 object-contain" />
              ) : (
                <div className="h-16" />
              )}
              <div className="border-t border-gray-800 pt-1">
                <p className="font-semibold">{doc.author.name}</p>
                <p className="text-xs text-gray-700">Médico/a veterinario/a · Mat. {doc.author.license}</p>
                <p className="text-xs text-gray-600">{doc.author.issuer}</p>
              </div>
            </div>
          </footer>
        </article>

        <p className="mx-auto mt-4 max-w-[210mm] text-center text-xs text-gray-500 dark:text-gray-400 print:hidden">
          Emitido con <Link to="/" className="underline">PetHealth</Link>. La validez profesional del documento es responsabilidad de quien lo firma.
        </p>
      </main>
    </div>
  )
}
