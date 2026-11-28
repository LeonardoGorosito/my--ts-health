// ==========================================================
// PLACA QR: diseño, tamaños reales, plantillas de color y control de contraste
// (backend: my-pet-api/src/routes/tag.ts)
// ==========================================================

export type TagShape = 'circle' | 'bone' | 'rect'
export type TagSize = 'sm' | 'md' | 'lg'
export type TagStyle = {
  shape: TagShape
  size: TagSize
  fg: string // QR y texto
  bg: string // fondo
  accent: string // borde y marca
  backPhone: boolean // reverso con teléfonos
  backText: string // frase del reverso ("Si me encontrás, llamá")
}

export const DEFAULT_TAG_STYLE: TagStyle = { shape: 'circle', size: 'md', fg: '#111827', bg: '#ffffff', accent: '#059669', backPhone: true, backText: '' }

export const SHAPE_LABEL: Record<TagShape, string> = { circle: 'Redonda', bone: 'Hueso', rect: 'Rectangular' }
export const SIZE_LABEL: Record<TagSize, string> = { sm: 'Chica', md: 'Mediana', lg: 'Grande' }

// Medidas reales en milímetros (ancho x alto)
const BASE_MM: Record<TagSize, number> = { sm: 30, md: 38, lg: 48 }
export function tagMm(shape: TagShape, size: TagSize) {
  const h = BASE_MM[size]
  if (shape === 'circle') return { w: h, h }
  if (shape === 'bone') return { w: Math.round(h * 1.75), h: Math.round(h * 0.8) }
  return { w: Math.round(h * 1.55), h: Math.round(h * 0.85) }
}

// Combinaciones que se leen bien con cualquier celular
export const PRESETS: { name: string; fg: string; bg: string; accent: string }[] = [
  { name: 'Clásica', fg: '#111827', bg: '#ffffff', accent: '#059669' },
  { name: 'Placo', fg: '#064e3b', bg: '#ecfdf5', accent: '#10b981' },
  { name: 'Noche', fg: '#111827', bg: '#fef3c7', accent: '#1f2937' },
  { name: 'Frutilla', fg: '#4c0519', bg: '#fff1f2', accent: '#e11d48' },
  { name: 'Cielo', fg: '#0c4a6e', bg: '#f0f9ff', accent: '#0284c7' },
  { name: 'Grabado', fg: '#000000', bg: '#ffffff', accent: '#000000' },
]

// ---------- Contraste: un QR necesita módulos oscuros sobre fondo claro ----------
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrastRatio(a: string, b: string) {
  const [la, lb] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (la + 0.05) / (lb + 0.05)
}
export function qrReadability(fg: string, bg: string): { level: 'ok' | 'warn' | 'bad'; message: string } {
  if (luminance(fg) > luminance(bg)) {
    return { level: 'bad', message: 'El QR es más claro que el fondo: muchos celulares no lo leen. Usá un color oscuro para el QR y uno claro para el fondo.' }
  }
  const ratio = contrastRatio(fg, bg)
  if (ratio < 3) return { level: 'bad', message: 'Hay muy poco contraste entre el QR y el fondo: probablemente no se pueda escanear.' }
  if (ratio < 7) return { level: 'warn', message: 'El contraste es justo: con poca luz o la placa gastada puede costar escanearlo. Mejor un QR más oscuro o un fondo más claro.' }
  return { level: 'ok', message: 'Buen contraste: se va a escanear sin problemas.' }
}

export function readTagStyle(raw: unknown): TagStyle {
  if (!raw || typeof raw !== 'object') return DEFAULT_TAG_STYLE
  return { ...DEFAULT_TAG_STYLE, ...(raw as Partial<TagStyle>) }
}

export const publicPetUrl = (id: string) => `${window.location.origin}/public/pet/${id}`

// ---------- Descargas ----------
function serialize(svg: SVGSVGElement) {
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`
}
function download(href: string, filename: string) {
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}
export function downloadSvg(svg: SVGSVGElement, filename: string) {
  const url = URL.createObjectURL(new Blob([serialize(svg)], { type: 'image/svg+xml' }))
  download(url, filename)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
// PNG a 600 ppp (lo que piden las imprentas), con el tamaño real en milímetros
export async function downloadPng(svg: SVGSVGElement, mm: { w: number; h: number }, filename: string) {
  const dpi = 600
  const width = Math.round((mm.w / 25.4) * dpi)
  const height = Math.round((mm.h / 25.4) * dpi)
  const url = URL.createObjectURL(new Blob([serialize(svg)], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('svg')); img.src = url })
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('png')
    const pngUrl = URL.createObjectURL(blob)
    download(pngUrl, filename)
    setTimeout(() => URL.revokeObjectURL(pngUrl), 1000)
  } finally {
    URL.revokeObjectURL(url)
  }
}
