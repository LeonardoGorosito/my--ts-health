import { useState } from 'react'
import { toast } from 'sonner'
import { Copy, MessageCircle } from 'lucide-react'
import { api } from '../lib/axios'
import { apiMessage } from '../lib/clinic'
import { transferUrl } from '../lib/shelter'
import { Modal, primaryButton, secondaryButton } from './clinic/ui'

// Pasar una mascota a otra cuenta: adopción desde un refugio o un dueño que la da.
// Genera un link de un solo uso (7 días) que la otra persona acepta con su cuenta.
export function TransferModal({ petId, petName, adoption = false, onClose }: { petId: string; petName: string; adoption?: boolean; onClose: () => void }) {
  const [link, setLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const create = async () => {
    setBusy(true)
    try {
      const { data } = await api.post(`/transfers/pets/${petId}`)
      setLink(transferUrl(data.token))
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo crear el link'))
    } finally {
      setBusy(false)
    }
  }
  const revoke = async () => {
    try { await api.delete(`/transfers/pets/${petId}`); setLink(null); toast.success('Link anulado') } catch (err) { toast.error(apiMessage(err, 'No se pudo anular')) }
  }
  const copy = async () => {
    if (!link) return
    try { await navigator.clipboard.writeText(link); toast.success('Link copiado') } catch { toast.error('No se pudo copiar: seleccionalo a mano') }
  }
  const message = adoption
    ? `¡Hola! Para completar la adopción de ${petName}, entrá a este link con tu cuenta de PetHealth (o creá una gratis): vas a recibir su ficha completa, con vacunas e historial. ${link}`
    : `Te paso a ${petName} en PetHealth: entrá a este link con tu cuenta (o creá una gratis) y vas a recibir su ficha completa. ${link}`

  return (
    <Modal title={adoption ? `Adopción de ${petName}` : `Transferir a ${petName}`} onClose={onClose}>
      <div className="space-y-4 text-sm text-gray-700 dark:text-gray-300">
        <p>
          {adoption
            ? 'Mandale este link a la familia adoptante. Cuando lo acepte con su cuenta, recibe la ficha completa (vacunas, castración, historial, peso, tratamientos y archivos) y el animal sale del refugio.'
            : 'Mandale este link a quien va a tener a la mascota. Cuando lo acepte con su cuenta, recibe la ficha completa y deja de estar en la tuya.'}
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Sirve una sola vez y vence en 7 días.</li>
          <li>Se cortan los accesos compartidos, los links de veterinario y el vínculo con veterinarias.</li>
          <li>La placa QR sigue funcionando, ahora con los datos de contacto de la nueva familia.</li>
        </ul>

        {link ? (
          <>
            <div className="flex items-center gap-2 rounded-xl bg-gray-50 p-2 dark:bg-black/30">
              <span className="min-w-0 flex-1 truncate px-2 font-mono text-xs">{link}</span>
              <button type="button" onClick={copy} className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/20"><Copy size={14} aria-hidden="true" /> Copiar</button>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className={primaryButton}><MessageCircle size={16} aria-hidden="true" /> Mandar por WhatsApp</a>
              <button type="button" onClick={revoke} className={secondaryButton}>Anular link</button>
            </div>
          </>
        ) : (
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className={secondaryButton}>Cancelar</button>
            <button type="button" onClick={create} disabled={busy} className={primaryButton}>{busy ? 'Creando...' : 'Crear link'}</button>
          </div>
        )}
      </div>
    </Modal>
  )
}
