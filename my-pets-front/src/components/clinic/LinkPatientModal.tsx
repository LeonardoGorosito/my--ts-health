import { useState } from 'react'
import type React from 'react'
import { toast } from 'sonner'
import { api } from '../../lib/axios'
import { apiMessage, fullName } from '../../lib/clinic'
import { speciesName } from '../../lib/species'
import { SpeciesIcon } from '../SpeciesIcon'
import { Field, Modal, inputClass, primaryButton, secondaryButton } from './ui'

// ==========================================================
// VINCULAR CON PETHEALTH un paciente que ya estaba cargado a mano
// Con el código del dueño: se elige cuál de sus mascotas es y queda vinculado,
// sin crear otro cliente (ver POST /clinics/:clinicId/patients/:patientId/link).
// ==========================================================

type Preview = {
  name: string
  lastname: string
  pets: { id: string; name: string; species: string; gender: string | null }[]
  importedPetIds: string[]
}

export function LinkPatientModal({ clinicId, patient, onClose, onLinked }: {
  clinicId: string
  patient: { id: string; name: string }
  onClose: () => void
  onLinked: () => void
}) {
  const [code, setCode] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [petId, setPetId] = useState('')
  const [busy, setBusy] = useState(false)

  const lookup = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const { data } = await api.get<Preview>(`/clinics/${clinicId}/link-code/${encodeURIComponent(code)}`)
      setPreview(data)
      // Si hay una mascota con el mismo nombre, la proponemos
      const same = data.pets.find((p) => p.name.trim().toLowerCase() === patient.name.trim().toLowerCase() && !data.importedPetIds.includes(p.id))
      setPetId(same?.id ?? '')
    } catch (err) {
      toast.error(apiMessage(err, 'No encontramos ese código'))
    } finally {
      setBusy(false)
    }
  }

  const link = async () => {
    if (!petId) return toast.error('Elegí cuál de sus mascotas es')
    setBusy(true)
    try {
      await api.post(`/clinics/${clinicId}/patients/${patient.id}/link`, { code, petId })
      toast.success(`${patient.name} quedó vinculado con PetHealth`)
      onLinked()
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo vincular'))
      setBusy(false)
    }
  }

  return (
    <Modal title={`Vincular a ${patient.name} con PetHealth`} onClose={onClose}>
      {!preview ? (
        <form onSubmit={lookup}>
          <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
            Pedile al dueño su código (en la app: <strong>Mi Perfil → Código para mi veterinaria</strong>). Vas a ver su ficha de la familia y lo que apliques le llega a su app.
          </p>
          <Field label="Código del cliente">
            {(id) => (
              <input id={id} required autoFocus autoComplete="off" maxLength={6} value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                className={`${inputClass} font-brand text-2xl uppercase tracking-[0.3em]`} placeholder="ABC123" />
            )}
          </Field>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} className={secondaryButton}>Cancelar</button>
            <button type="submit" disabled={busy || code.length < 6} className={primaryButton}>{busy ? 'Buscando...' : 'Buscar'}</button>
          </div>
        </form>
      ) : (
        <div>
          <p className="text-sm text-gray-700 dark:text-gray-300">¿Cuál de las mascotas de <strong>{fullName(preview)}</strong> es {patient.name}?</p>
          {preview.pets.length === 0 ? (
            <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">No tiene mascotas cargadas en PetHealth.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {preview.pets.map((p) => {
                const taken = preview.importedPetIds.includes(p.id)
                return (
                  <li key={p.id}>
                    <label className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm ${taken ? 'border-gray-200 opacity-60 dark:border-zinc-800' : petId === p.id ? 'cursor-pointer border-emerald-600 bg-emerald-50 dark:bg-emerald-900/20' : 'cursor-pointer border-gray-200 dark:border-zinc-700'}`}>
                      <input type="radio" name="pet" disabled={taken} checked={petId === p.id} onChange={() => setPetId(p.id)} />
                      <SpeciesIcon species={p.species} size={18} className="text-emerald-600 dark:text-emerald-400" />
                      <span className="flex-1"><span className="font-semibold text-gray-900 dark:text-white">{p.name}</span> <span className="text-gray-600 dark:text-gray-400">· {speciesName(p.species, p.gender)}</span></span>
                      {taken && <span className="text-xs text-gray-500">Ya vinculada con otro paciente</span>}
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => { setPreview(null); setCode('') }} className={secondaryButton}>Otro código</button>
            <button type="button" onClick={link} disabled={busy || !petId} className={primaryButton}>{busy ? 'Vinculando...' : 'Vincular'}</button>
          </div>
        </div>
      )}
    </Modal>
  )
}
