import { useState } from 'react'
import type React from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { HeartHandshake } from 'lucide-react'
import { api } from '../../lib/axios'
import { PROVINCES, apiMessage } from '../../lib/clinic'
import { KIND_LABEL, useMyShelters } from '../../lib/shelter'
import type { ShelterKind } from '../../lib/shelter'
import { Field, card, inputClass, primaryButton } from '../../components/clinic/ui'
import { FilePick } from '../clinic/ClinicSignup'
import { Loader } from '../../components/Loader'

// ==========================================================
// REGISTRAR UN REFUGIO O RESCATISTA (/refugios/registro)
// Queda pendiente hasta que lo verificamos a mano (/admin). Verificado: plan Refugio gratis.
// ==========================================================

export function ShelterSignup() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: mine, isLoading } = useMyShelters()
  const [f, setF] = useState({ kind: 'SHELTER' as ShelterKind, name: '', city: '', province: '', phone: '', email: '', instagram: '', taxId: '', description: '' })
  const [doc, setDoc] = useState<File | null>(null)
  const [logo, setLogo] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)

  if (isLoading) return <Loader text="Cargando..." />
  if (mine?.length) return <Navigate to="/refugio" replace />
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!doc) return toast.error('Subí una foto que respalde que son un refugio o rescatistas')
    const data = new FormData()
    Object.entries(f).forEach(([k, v]) => data.append(k, v))
    data.append('docPhoto', doc)
    if (logo) data.append('logo', logo)
    setSaving(true)
    try {
      await api.post('/shelters', data)
      await queryClient.invalidateQueries({ queryKey: ['shelters', 'mine'] })
      toast.success('¡Listo! Lo vamos a revisar y te avisamos')
      navigate('/refugio', { replace: true })
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo registrar'))
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-6 py-6">
      <header className="flex gap-4">
        <HeartHandshake size={36} aria-hidden="true" className="flex-shrink-0 text-emerald-600" />
        <div>
          <h1 className="font-brand text-3xl font-bold text-gray-900 dark:text-white">Refugios y rescatistas</h1>
          <p className="mt-1 text-gray-600 dark:text-gray-400">
            Llevá la ficha de salud de cada animal, publicalos en adopción y, cuando se adopten, pasá la ficha completa a la familia. Para refugios y rescatistas verificados, <strong>PetHealth es gratis</strong>.
          </p>
        </div>
      </header>

      <section className={`${card} space-y-4`} aria-labelledby="who">
        <h2 id="who" className="font-semibold text-gray-900 dark:text-white">¿Quiénes son?</h2>
        <div role="radiogroup" aria-label="Tipo" className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(KIND_LABEL) as ShelterKind[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={f.kind === k} onClick={() => setF((s) => ({ ...s, kind: k }))} className={`rounded-xl px-3 py-2.5 text-sm font-semibold ring-1 ${f.kind === k ? 'bg-emerald-50 text-emerald-800 ring-emerald-500 dark:bg-emerald-900/30 dark:text-emerald-200' : 'bg-white text-gray-700 ring-gray-200 hover:bg-gray-50 dark:bg-zinc-900 dark:text-gray-300 dark:ring-zinc-700'}`}>
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre" className="sm:col-span-2">{(id) => <input id={id} required maxLength={80} value={f.name} onChange={set('name')} className={inputClass} placeholder="Ej: Refugio Huellitas del Sur" />}</Field>
          <Field label="Ciudad">{(id) => <input id={id} required value={f.city} onChange={set('city')} className={inputClass} />}</Field>
          <Field label="Provincia">
            {(id) => (
              <select id={id} required value={f.province} onChange={set('province')} className={inputClass}>
                <option value="">Elegí…</option>
                {PROVINCES.map((p) => <option key={p}>{p}</option>)}
              </select>
            )}
          </Field>
          <Field label="Teléfono o WhatsApp" hint="Para que las familias consulten por las adopciones.">{(id) => <input id={id} type="tel" required value={f.phone} onChange={set('phone')} className={inputClass} />}</Field>
          <Field label="Email (opcional)">{(id) => <input id={id} type="email" value={f.email} onChange={set('email')} className={inputClass} />}</Field>
          <Field label="Instagram (opcional)">{(id) => <input id={id} value={f.instagram} onChange={set('instagram')} className={inputClass} placeholder="@huellitasdelsur" />}</Field>
          <Field label="CUIT o personería (opcional)">{(id) => <input id={id} value={f.taxId} onChange={set('taxId')} className={inputClass} />}</Field>
          <Field label="Contá quiénes son (opcional)" className="sm:col-span-2" hint="Aparece en su página de adopciones.">{(id) => <textarea id={id} rows={3} maxLength={1000} value={f.description} onChange={set('description')} className={inputClass} />}</Field>
          <Field label="Logo (opcional)" className="sm:col-span-2">{(id) => <FilePick id={id} file={logo} onChange={setLogo} accept="image/*" placeholder="Elegí una imagen" />}</Field>
        </div>
      </section>

      <section className={`${card} space-y-3`} aria-labelledby="verify">
        <h2 id="verify" className="font-semibold text-gray-900 dark:text-white">Verificación</h2>
        <p className="text-sm text-gray-700 dark:text-gray-300">
          Para dar el plan gratis revisamos a mano que sean un refugio o rescatistas de verdad. Subí una foto de algo que lo respalde: personería jurídica, inscripción municipal, una nota de la veterinaria con la que trabajan o una captura de sus redes con la trayectoria de rescates. Solo la ve quien revisa.
        </p>
        <Field label="Foto de respaldo">{(id) => <FilePick id={id} file={doc} onChange={setDoc} accept="image/*" placeholder="Elegí una foto o captura" />}</Field>
        <p className="text-xs text-gray-600 dark:text-gray-400">Mientras lo revisamos ya podés cargar a tus animales. La página pública de adopciones se activa cuando quede verificado.</p>
      </section>

      <div className="flex justify-end">
        <button type="submit" disabled={saving} className={`${primaryButton} px-8`}>{saving ? 'Enviando...' : 'Registrar'}</button>
      </div>
    </form>
  )
}
