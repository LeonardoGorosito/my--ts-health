import { useRef, useState } from 'react'
import type React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { PenLine } from 'lucide-react'
import { api } from '../../lib/axios'
import { apiMessage } from '../../lib/clinic'
import { card, primaryButton } from './ui'

// Firma del veterinario: una imagen que se imprime en sus recetas y certificados
export function SignatureCard({ clinicId }: { clinicId: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const queryClient = useQueryClient()
  const key = ['clinic', clinicId, 'my-signature']
  const { data } = useQuery<{ signatureUrl: string | null }>({
    queryKey: key,
    queryFn: async () => (await api.get(`/clinics/${clinicId}/me/signature`)).data,
  })

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 5 * 1024 * 1024) return toast.error('La imagen supera los 5 MB')
    setUploading(true)
    const body = new FormData()
    body.append('file', file)
    try {
      await api.put(`/clinics/${clinicId}/me/signature`, body)
      toast.success('Firma guardada')
      queryClient.invalidateQueries({ queryKey: key })
    } catch (err) {
      toast.error(apiMessage(err, 'No se pudo subir la firma'))
    } finally {
      setUploading(false)
    }
  }

  return (
    <section className={card} aria-labelledby="signature-title">
      <h2 id="signature-title" className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white">
        <PenLine size={18} aria-hidden="true" className="text-emerald-600 dark:text-emerald-400" /> Mi firma
      </h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
        Se imprime en tus recetas y certificados, arriba de tu nombre y matrícula. Firmá en una hoja blanca con birome oscura y sacale una foto bien recortada. Si no la subís, el documento sale con una línea para firmar a mano.
      </p>
      <div className="mt-4 flex h-28 items-center justify-center rounded-2xl border border-dashed border-gray-300 bg-white dark:border-zinc-700">
        {data?.signatureUrl ? (
          <img src={data.signatureUrl} alt="Tu firma" className="max-h-24 object-contain" />
        ) : (
          <span className="text-sm text-gray-500">Todavía no subiste tu firma</span>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" className="sr-only" onChange={upload} aria-label="Elegir imagen de la firma" />
      <button type="button" onClick={() => input.current?.click()} disabled={uploading} className={`${primaryButton} mt-4`}>
        {uploading ? 'Subiendo...' : data?.signatureUrl ? 'Cambiar firma' : 'Subir firma'}
      </button>
    </section>
  )
}
