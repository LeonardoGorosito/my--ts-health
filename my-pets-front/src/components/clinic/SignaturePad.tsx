import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type React from 'react'
import { Eraser } from 'lucide-react'

// Firma con el dedo, el lápiz o el mouse. toBlob() devuelve un PNG con fondo blanco,
// recortado a lo dibujado (null si está vacío).
export type SignaturePadHandle = { toBlob: () => Promise<Blob | null>; clear: () => void; isEmpty: () => boolean }

export const SignaturePad = forwardRef<SignaturePadHandle, { label: string; onChange?: (empty: boolean) => void }>(function SignaturePad({ label, onChange }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const last = useRef<{ x: number; y: number } | null>(null)
  const bounds = useRef<{ minX: number; minY: number; maxX: number; maxY: number } | null>(null)
  const [empty, setEmpty] = useState(true)

  // Ajusta el tamaño real del canvas a la pantalla (nitidez en celulares)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const resize = () => {
      const ratio = Math.max(window.devicePixelRatio || 1, 1)
      const { width, height } = canvas.getBoundingClientRect()
      if (canvas.width === Math.round(width * ratio)) return
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      const ctx = canvas.getContext('2d')!
      ctx.scale(ratio, ratio)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 2.4
      ctx.strokeStyle = '#111827'
      bounds.current = null
      setEmpty(true)
      onChange?.(true)
    }
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [onChange])

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const grow = (p: { x: number; y: number }) => {
    const b = bounds.current
    bounds.current = b
      ? { minX: Math.min(b.minX, p.x), minY: Math.min(b.minY, p.y), maxX: Math.max(b.maxX, p.x), maxY: Math.max(b.maxY, p.y) }
      : { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }
  }

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drawing.current = true
    const p = point(e)
    last.current = p
    const ctx = e.currentTarget.getContext('2d')!
    ctx.beginPath()
    ctx.arc(p.x, p.y, 1.2, 0, Math.PI * 2)
    ctx.fillStyle = '#111827'
    ctx.fill()
    grow(p)
  }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return
    const p = point(e)
    const ctx = e.currentTarget.getContext('2d')!
    ctx.beginPath()
    ctx.moveTo(last.current.x, last.current.y)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
    last.current = p
    grow(p)
    if (empty) { setEmpty(false); onChange?.(false) }
  }
  const up = () => { drawing.current = false; last.current = null }

  const clear = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height)
    bounds.current = null
    setEmpty(true)
    onChange?.(true)
  }

  useImperativeHandle(ref, () => ({
    clear,
    isEmpty: () => empty,
    toBlob: async () => {
      const canvas = canvasRef.current
      const b = bounds.current
      if (!canvas || !b || empty) return null
      const ratio = canvas.width / canvas.getBoundingClientRect().width
      const pad = 12
      const x = Math.max(0, (b.minX - pad) * ratio)
      const y = Math.max(0, (b.minY - pad) * ratio)
      const w = Math.min(canvas.width - x, (b.maxX - b.minX + pad * 2) * ratio)
      const h = Math.min(canvas.height - y, (b.maxY - b.minY + pad * 2) * ratio)
      const out = document.createElement('canvas')
      out.width = Math.round(w)
      out.height = Math.round(h)
      const ctx = out.getContext('2d')!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, out.width, out.height)
      ctx.drawImage(canvas, x, y, w, h, 0, 0, out.width, out.height)
      return new Promise((resolve) => out.toBlob((blob) => resolve(blob), 'image/png'))
    },
  }))

  return (
    <div>
      <div className="relative overflow-hidden rounded-2xl border-2 border-dashed border-gray-300 bg-white dark:border-zinc-600">
        <canvas
          ref={canvasRef}
          aria-label={label}
          role="img"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          className="block h-48 w-full cursor-crosshair touch-none sm:h-56"
        />
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-6 bottom-10 border-b border-gray-300" />
        {empty && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-gray-400">Firmá acá con el dedo</span>}
      </div>
      <button type="button" onClick={clear} disabled={empty} className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-gray-700 hover:underline disabled:opacity-40 dark:text-gray-300">
        <Eraser size={15} aria-hidden="true" /> Borrar y volver a firmar
      </button>
    </div>
  )
})
