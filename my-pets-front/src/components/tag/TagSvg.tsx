import { forwardRef } from 'react'
import QRCode from 'react-qr-code'
import { tagMm } from '../../lib/tag'
import type { TagStyle } from '../../lib/tag'

// ==========================================================
// PLACA EN SVG (frente y reverso) con medidas reales en milímetros.
// Es la misma imagen que se ve, se imprime y se descarga (SVG para grabado láser, PNG para imprenta).
// ==========================================================

type Props = {
  side: 'front' | 'back'
  style: TagStyle
  petName: string
  url: string
  phones?: { label: string; phone: string }[]
  className?: string
  title?: string
}

// Ojo: en react-qr-code el tamaño va en `size` (pisa width/height). Acá son milímetros, igual que el viewBox.
const FONT = "'Space Grotesk', Arial, Helvetica, sans-serif"
// Achica la letra para que el texto entre en el ancho disponible
const fit = (text: string, maxW: number, maxFont: number) => Math.min(maxFont, maxW / Math.max(1, text.length * 0.6))

function Outline({ shape, w, h, bg, accent }: { shape: TagStyle['shape']; w: number; h: number; bg: string; accent: string }) {
  const sw = Math.max(0.8, h * 0.035) // borde
  if (shape === 'circle') {
    return <circle cx={w / 2} cy={h / 2} r={h / 2 - sw / 2} fill={bg} stroke={accent} strokeWidth={sw} />
  }
  if (shape === 'rect') {
    return <rect x={sw / 2} y={sw / 2} width={w - sw} height={h - sw} rx={h * 0.18} fill={bg} stroke={accent} strokeWidth={sw} />
  }
  // Hueso: se dibuja la silueta con borde grueso y encima el relleno, así queda solo el contorno exterior
  const r = h * 0.27
  const shaft = { x: r * 0.9, y: h * 0.24, w: w - r * 1.8, h: h * 0.52 }
  const parts = (extra: number, fill: string) => (
    <g fill={fill}>
      <rect x={shaft.x - extra} y={shaft.y - extra} width={shaft.w + extra * 2} height={shaft.h + extra * 2} />
      {[[r, r], [r, h - r], [w - r, r], [w - r, h - r]].map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r={r - sw + extra} />)}
    </g>
  )
  return <>{parts(sw, accent)}{parts(0, bg)}</>
}

export const TagSvg = forwardRef<SVGSVGElement, Props>(function TagSvg({ side, style, petName, url, phones = [], className, title }, ref) {
  const { w, h } = tagMm(style.shape, style.size)
  const { fg, bg, accent, shape } = style
  const name = petName.trim().slice(0, 18) || 'Mi mascota'

  // Agujero para la argolla
  const hole = shape === 'circle'
    ? { cx: w / 2, cy: h * 0.075, r: h * 0.035 }
    : shape === 'bone'
      ? { cx: h * 0.27, cy: h / 2, r: h * 0.06 }
      : { cx: h * 0.17, cy: h / 2, r: h * 0.07 }
  const holeEl = <circle cx={hole.cx} cy={hole.cy} r={hole.r} fill="#ffffff" stroke={accent} strokeWidth={h * 0.02} />

  let content
  if (side === 'front') {
    if (shape === 'circle') {
      const qr = h * 0.48
      content = (
        <>
          <text x={w / 2} y={h * 0.235} textAnchor="middle" fontFamily={FONT} fontWeight={700} fontSize={fit(name, h * 0.62, h * 0.11)} fill={fg}>{name}</text>
          <QRCode value={url} level="H" fgColor={fg} bgColor={bg} x={(w - qr) / 2} y={h * 0.28} size={qr} />
          <text x={w / 2} y={h * 0.86} textAnchor="middle" fontFamily={FONT} fontWeight={700} fontSize={h * 0.058} letterSpacing={h * 0.006} fill={accent}>PETHEALTH</text>
        </>
      )
    } else {
      const qr = shape === 'bone' ? h * 0.48 : h * 0.68
      const qrX = shape === 'bone' ? h * 0.5 : h * 0.31
      const textX = qrX + qr + h * 0.08
      const textW = (shape === 'bone' ? w - h * 0.5 : w - h * 0.08) - textX
      content = (
        <>
          <QRCode value={url} level="H" fgColor={fg} bgColor={bg} x={qrX} y={(h - qr) / 2} size={qr} />
          <text x={textX} y={h * 0.49} fontFamily={FONT} fontWeight={700} fontSize={fit(name, textW, h * 0.17)} fill={fg}>{name}</text>
          <text x={textX} y={h * 0.66} fontFamily={FONT} fontWeight={700} fontSize={fit('PETHEALTH', textW, h * 0.075)} letterSpacing={h * 0.005} fill={accent}>PETHEALTH</text>
        </>
      )
    }
  } else {
    // Reverso: frase + teléfonos (o la indicación de escanear si no hay)
    const heading = (style.backText || (phones.length ? 'Si me encontrás, llamá' : 'Escaneá el QR del frente')).slice(0, 40)
    const left = shape === 'circle' ? w * 0.14 : shape === 'bone' ? h * 0.5 : h * 0.31
    const right = shape === 'circle' ? w * 0.86 : shape === 'bone' ? w - h * 0.5 : w - h * 0.08
    const cx = (left + right) / 2
    const maxW = right - left
    const lines = phones.slice(0, 2)
    const top = lines.length === 0 ? h * 0.5 : lines.length === 1 ? h * 0.4 : shape === 'bone' ? h * 0.3 : h * 0.33
    // El hueso tiene menos alto útil (el centro es angosto): las líneas van más juntas
    const step = shape === 'bone' ? 0.2 : 0.25
    const phoneDy = shape === 'bone' ? 0.15 : 0.17
    const labelDy = shape === 'bone' ? 0.21 : 0.25
    content = (
      <>
        <text x={cx} y={top} textAnchor="middle" fontFamily={FONT} fontWeight={700} fontSize={fit(heading.toUpperCase(), maxW, h * 0.07)} letterSpacing={h * 0.003} fill={accent}>{heading.toUpperCase()}</text>
        {lines.map((p, i) => (
          <g key={p.phone}>
            <text x={cx} y={top + h * (phoneDy + i * step)} textAnchor="middle" fontFamily={FONT} fontWeight={700} fontSize={fit(p.phone, maxW, h * (i === 0 ? 0.13 : 0.11))} fill={fg}>{p.phone}</text>
            {lines.length > 1 && <text x={cx} y={top + h * (labelDy + i * step)} textAnchor="middle" fontFamily={FONT} fontSize={fit(p.label, maxW, h * 0.055)} fill={fg} opacity={0.75}>{p.label}</text>}
          </g>
        ))}
        {shape === 'circle' && <text x={w / 2} y={h * 0.9} textAnchor="middle" fontFamily={FONT} fontWeight={700} fontSize={h * 0.05} fill={fg} opacity={0.7}>{name}</text>}
      </>
    )
  }

  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      width={`${w}mm`}
      height={`${h}mm`}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={title ?? (side === 'front' ? `Frente de la placa de ${name}: código QR` : `Reverso de la placa de ${name}${phones.length ? `: ${phones.map((p) => p.phone).join(', ')}` : ''}`)}
      className={className}
    >
      <Outline shape={shape} w={w} h={h} bg={bg} accent={accent} />
      {holeEl}
      {content}
    </svg>
  )
})
