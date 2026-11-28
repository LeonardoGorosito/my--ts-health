// ==========================================================
// IMPORTAR CLIENTES Y PACIENTES desde Excel o CSV
// Una fila por mascota con los datos del dueño; las filas del mismo dueño
// (mismo DNI, teléfono o nombre y apellido) se agrupan en un solo cliente.
// Backend: my-pet-api/src/routes/clinic-import.ts
// ==========================================================

import type { Species } from './species'

export type FieldKey =
  | 'lastname' | 'name' | 'fullName' | 'dni' | 'phone' | 'email' | 'address' | 'notes'
  | 'petName' | 'species' | 'breed' | 'sex' | 'birthDate' | 'isCastrated' | 'microchip' | 'coat' | 'alerts'

export const FIELDS: { key: FieldKey; label: string; group: 'client' | 'patient'; synonyms: string[] }[] = [
  { key: 'lastname', label: 'Apellido', group: 'client', synonyms: ['apellido', 'apellidos', 'apellido dueno', 'apellido propietario'] },
  { key: 'name', label: 'Nombre', group: 'client', synonyms: ['nombre', 'nombres', 'nombre dueno', 'nombre propietario'] },
  { key: 'fullName', label: 'Nombre y apellido (juntos)', group: 'client', synonyms: ['dueno', 'propietario', 'cliente', 'responsable', 'nombre y apellido', 'apellido y nombre', 'tutor'] },
  { key: 'dni', label: 'DNI', group: 'client', synonyms: ['dni', 'documento', 'doc', 'nro documento', 'cuit', 'cuil'] },
  { key: 'phone', label: 'Teléfono', group: 'client', synonyms: ['telefono', 'tel', 'celular', 'cel', 'movil', 'whatsapp', 'telefono celular'] },
  { key: 'email', label: 'Email', group: 'client', synonyms: ['email', 'e-mail', 'mail', 'correo', 'correo electronico'] },
  { key: 'address', label: 'Dirección', group: 'client', synonyms: ['direccion', 'domicilio', 'calle', 'dir'] },
  { key: 'notes', label: 'Notas del cliente', group: 'client', synonyms: ['notas', 'observaciones', 'obs', 'comentarios'] },
  { key: 'petName', label: 'Nombre de la mascota', group: 'patient', synonyms: ['mascota', 'paciente', 'nombre mascota', 'nombre paciente', 'animal', 'nombre del animal'] },
  { key: 'species', label: 'Especie', group: 'patient', synonyms: ['especie', 'tipo', 'tipo de animal'] },
  { key: 'breed', label: 'Raza', group: 'patient', synonyms: ['raza'] },
  { key: 'sex', label: 'Sexo', group: 'patient', synonyms: ['sexo', 'genero'] },
  { key: 'birthDate', label: 'Fecha de nacimiento', group: 'patient', synonyms: ['nacimiento', 'fecha nacimiento', 'fecha de nacimiento', 'f nac', 'fnac', 'nac'] },
  { key: 'isCastrated', label: 'Castrado/a', group: 'patient', synonyms: ['castrado', 'castrada', 'castrado/a', 'esterilizado', 'esterilizada', 'castracion'] },
  { key: 'microchip', label: 'Microchip', group: 'patient', synonyms: ['microchip', 'chip'] },
  { key: 'coat', label: 'Pelaje / señas', group: 'patient', synonyms: ['pelaje', 'color', 'senas', 'senas particulares'] },
  { key: 'alerts', label: 'Alertas', group: 'patient', synonyms: ['alertas', 'alergias', 'alerta', 'cuidado'] },
]

export const norm = (s: unknown) =>
  String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9/ ]+/g, ' ').replace(/\s+/g, ' ').trim()

export type Cell = string | number | boolean | Date | null
export type Mapping = Partial<Record<FieldKey, number>> // campo -> índice de columna

// Encuentra las columnas por el título (exacto primero, después "empieza con")
export function guessMapping(headers: string[]): Mapping {
  const h = headers.map(norm)
  const used = new Set<number>()
  const map: Mapping = {}
  for (const pass of ['exact', 'prefix'] as const) {
    for (const f of FIELDS) {
      if (map[f.key] !== undefined) continue
      const idx = h.findIndex((t, i) => !used.has(i) && t && f.synonyms.some((s) => (pass === 'exact' ? t === s : t.startsWith(s))))
      if (idx >= 0) { map[f.key] = idx; used.add(idx) }
    }
  }
  // Si hay nombre y apellido separados, no usamos la columna "juntos"
  if (map.name !== undefined && map.lastname !== undefined) delete map.fullName
  return map
}

// ---------- Lectura de archivos ----------

// CSV con , o ; (Excel en español guarda con ;), comillas y saltos de línea dentro de comillas
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim()))
}

export async function readSpreadsheet(file: File): Promise<Cell[][]> {
  if (/\.(csv|txt)$/i.test(file.name) || file.type === 'text/csv') {
    const buf = await file.arrayBuffer()
    // UTF-8; si no es válido, Latin-1 (CSV viejos de Excel en Windows)
    let text: string
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { text = new TextDecoder('windows-1252').decode(buf) }
    return parseCsv(text)
  }
  const { readSheet } = await import('read-excel-file/browser')
  const data = await readSheet(file)
  return (data as Cell[][]).filter((r) => r.some((c) => c !== null && String(c).trim() !== ''))
}

// ---------- Normalización de valores ----------

const SPECIES_WORDS: [Species, string[]][] = [
  ['DOG', ['perro', 'perra', 'canino', 'canina', 'can', 'dog']],
  ['CAT', ['gato', 'gata', 'felino', 'felina', 'cat']],
  ['BIRD', ['ave', 'pajaro', 'loro', 'cotorra', 'canario', 'periquito', 'cacatua', 'gallina', 'paloma', 'bird']],
  ['RABBIT', ['conejo', 'coneja', 'lagomorfo']],
  ['RODENT', ['roedor', 'hamster', 'cobayo', 'cobaya', 'chinchilla', 'rata', 'raton', 'jerbo', 'degu']],
  ['FERRET', ['huron', 'hurona']],
  ['REPTILE', ['reptil', 'tortuga', 'iguana', 'gecko', 'serpiente', 'vibora', 'lagarto', 'camaleon']],
  ['FISH', ['pez', 'peces', 'pescado']],
  ['HORSE', ['caballo', 'yegua', 'equino', 'equina', 'potro', 'potranca', 'pony', 'petiso']],
]

export function parseSpecies(v: Cell): { species: Species; guessed: boolean } {
  const t = norm(v)
  if (!t) return { species: 'DOG', guessed: true }
  const words = t.split(' ')
  for (const [sp, list] of SPECIES_WORDS) if (list.some((w) => words.includes(w))) return { species: sp, guessed: false }
  return { species: 'OTHER', guessed: true }
}

export function parseSex(v: Cell): 'Macho' | 'Hembra' | null {
  const t = norm(v)
  if (['m', 'macho', 'masculino', 'male'].includes(t)) return 'Macho'
  if (['h', 'f', 'hembra', 'femenino', 'female'].includes(t)) return 'Hembra'
  return null
}

export function parseBool(v: Cell) {
  if (typeof v === 'boolean') return v
  return ['si', 's', 'x', 'yes', 'true', '1', 'castrado', 'castrada'].includes(norm(v))
}

const pad = (n: number) => String(n).padStart(2, '0')
// Devuelve "AAAA-MM-DD" o null. Acepta fechas de Excel, dd/mm/aaaa, aaaa-mm-dd y números de serie.
export function parseDate(v: Cell): string | null {
  if (v === null || v === '') return null
  let d: Date | null = null
  if (v instanceof Date) d = v
  else if (typeof v === 'number' && v > 1000 && v < 80000) d = new Date(Math.round((v - 25569) * 86_400_000)) // serie de Excel
  else {
    const t = String(v).trim()
    let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
    if (m) {
      const y = m[3].length === 2 ? (Number(m[3]) > 50 ? 1900 : 2000) + Number(m[3]) : Number(m[3])
      d = new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1])))
      if (d.getUTCDate() !== Number(m[1])) return null
    } else if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) {
      d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
    }
  }
  if (!d || Number.isNaN(d.getTime())) return null
  const iso = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  if (iso > new Date().toISOString().slice(0, 10) || d.getUTCFullYear() < 1980) return null
  return iso
}

const text = (v: Cell) => {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return String(v)
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  return String(v).trim()
}
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())

// ---------- Armado de clientes ----------

export type ImportPatient = { name: string; species: Species; breed: string | null; sex: 'Macho' | 'Hembra' | null; birthDate: string | null; isCastrated: boolean; microchip: string | null; coat: string | null; alerts: string | null }
export type ImportClient = { key: string; name: string; lastname: string; dni: string | null; phone: string | null; email: string | null; address: string | null; notes: string | null; patients: ImportPatient[]; rows: number[] }
export type RowIssue = { row: number; message: string; level: 'error' | 'warning' }

export function buildClients(rows: Cell[][], map: Mapping) {
  const get = (r: Cell[], k: FieldKey) => (map[k] === undefined ? null : r[map[k]!] ?? null)
  const clients = new Map<string, ImportClient>()
  const issues: RowIssue[] = []

  rows.forEach((r, i) => {
    const rowNo = i + 2 // fila 1 = títulos
    let name = text(get(r, 'name'))
    let lastname = text(get(r, 'lastname'))
    if ((!name || !lastname) && map.fullName !== undefined) {
      const full = text(get(r, 'fullName'))
      // "Pérez, Juan" -> apellido, nombre; "Juan Pérez" -> último = apellido
      if (full.includes(',')) { const [a, b] = full.split(','); lastname ||= a.trim(); name ||= b.trim() }
      else { const parts = full.split(/\s+/); if (parts.length > 1) { lastname ||= parts.pop()!; name ||= parts.join(' ') } else { lastname ||= full; name ||= '-' } }
    }
    if (!lastname && name) lastname = '-'
    if (!name && lastname) name = '-'
    if (!name || !lastname) { issues.push({ row: rowNo, message: 'Falta el nombre del dueño: la fila no se importa', level: 'error' }); return }
    name = titleCase(name).slice(0, 60)
    lastname = titleCase(lastname).slice(0, 60)

    const dni = text(get(r, 'dni')).replace(/[.\s]/g, '').slice(0, 15) || null
    const phone = text(get(r, 'phone')).slice(0, 30) || null
    const email = text(get(r, 'email')).toLowerCase()
    if (email && !/^\S+@\S+\.\S+$/.test(email)) issues.push({ row: rowNo, message: `Email inválido (${email}): se deja vacío`, level: 'warning' })
    const key = dni ? `dni:${dni}` : phone && phone.replace(/\D/g, '').length >= 8 ? `tel:${phone.replace(/\D/g, '').slice(-10)}` : `nom:${norm(`${lastname} ${name}`)}`

    const client = clients.get(key) ?? {
      key, name, lastname, dni, phone,
      email: email && /^\S+@\S+\.\S+$/.test(email) ? email : null,
      address: text(get(r, 'address')).slice(0, 200) || null,
      notes: text(get(r, 'notes')).slice(0, 1000) || null,
      patients: [], rows: [],
    }
    client.rows.push(rowNo)

    const petName = text(get(r, 'petName'))
    if (petName) {
      const sp = parseSpecies(get(r, 'species'))
      if (sp.guessed && map.species !== undefined && text(get(r, 'species'))) issues.push({ row: rowNo, message: `Especie "${text(get(r, 'species'))}" no reconocida: queda como "Otra"`, level: 'warning' })
      const rawBirth = get(r, 'birthDate')
      const birthDate = parseDate(rawBirth)
      if (rawBirth !== null && text(rawBirth) && !birthDate) issues.push({ row: rowNo, message: `Fecha de nacimiento "${text(rawBirth)}" no válida: se deja vacía`, level: 'warning' })
      if (client.patients.some((p) => norm(p.name) === norm(petName))) {
        issues.push({ row: rowNo, message: `${petName} está repetida para el mismo dueño: se importa una sola vez`, level: 'warning' })
      } else {
        client.patients.push({
          name: titleCase(petName).slice(0, 60),
          species: map.species === undefined ? 'DOG' : sp.species,
          breed: text(get(r, 'breed')).slice(0, 80) || null,
          sex: parseSex(get(r, 'sex')),
          birthDate,
          isCastrated: parseBool(get(r, 'isCastrated')),
          microchip: text(get(r, 'microchip')).slice(0, 40) || null,
          coat: text(get(r, 'coat')).slice(0, 120) || null,
          alerts: text(get(r, 'alerts')).slice(0, 300) || null,
        })
      }
    }
    clients.set(key, client)
  })
  return { clients: [...clients.values()], issues }
}

// Plantilla para descargar (CSV con ; y BOM para que Excel lo abra bien en español)
export function templateCsv() {
  const header = ['Apellido', 'Nombre', 'DNI', 'Teléfono', 'Email', 'Dirección', 'Mascota', 'Especie', 'Raza', 'Sexo', 'Nacimiento', 'Castrado', 'Microchip', 'Pelaje', 'Alertas', 'Notas']
  const rows = [
    ['Pérez', 'María', '30123456', '342 155 123456', 'maria@ejemplo.com', 'San Martín 1234', 'Toby', 'Perro', 'Mestizo', 'Macho', '15/03/2019', 'Sí', '', 'Negro con manchas blancas', 'Alérgico a la penicilina', ''],
    ['Pérez', 'María', '30123456', '342 155 123456', 'maria@ejemplo.com', 'San Martín 1234', 'Luna', 'Gato', 'Común europeo', 'Hembra', '10/01/2021', 'Sí', '', '', '', ''],
    ['Gómez', 'Juan', '', '341 4567890', '', '', 'Pancho', 'Loro', '', '', '', 'No', '', '', '', 'Cliente desde 2015'],
  ]
  return '\uFEFF' + [header, ...rows].map((r) => r.map((c) => (/[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(';')).join('\r\n')
}
