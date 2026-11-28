// ==========================================================
// CONSENTIMIENTOS INFORMADOS: tipos, plantillas base y completado de datos
// (backend: my-pet-api/src/routes/clinic-consents.ts)
// Las plantillas son un punto de partida: cada clínica debe revisarlas con su
// colegio profesional y puede guardar las suyas.
// ==========================================================

export type ConsentKind = 'SURGERY' | 'ANESTHESIA' | 'SEDATION' | 'EUTHANASIA' | 'HOSPITALIZATION' | 'OTHER'
export type ConsentStatus = 'PENDING' | 'SIGNED' | 'VOID'

export const CONSENT_KIND_LABEL: Record<ConsentKind, string> = {
  SURGERY: 'Cirugía',
  ANESTHESIA: 'Anestesia general',
  SEDATION: 'Sedación',
  EUTHANASIA: 'Eutanasia',
  HOSPITALIZATION: 'Internación',
  OTHER: 'Otro procedimiento',
}

export const CONSENT_STATUS_LABEL: Record<ConsentStatus, string> = { PENDING: 'Sin firmar', SIGNED: 'Firmado', VOID: 'Anulado' }
export const CONSENT_STATUS_CLASS: Record<ConsentStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200',
  SIGNED: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200',
  VOID: 'bg-gray-100 text-gray-500 line-through dark:bg-zinc-800 dark:text-gray-500',
}

// Datos que se reemplazan en el texto: {mascota}, {responsable}, etc.
export const PLACEHOLDERS: { key: string; label: string }[] = [
  { key: 'responsable', label: 'Nombre del responsable' },
  { key: 'dni', label: 'DNI del responsable' },
  { key: 'domicilio', label: 'Domicilio' },
  { key: 'telefono', label: 'Teléfono' },
  { key: 'mascota', label: 'Nombre de la mascota' },
  { key: 'especie', label: 'Especie' },
  { key: 'raza', label: 'Raza' },
  { key: 'sexo', label: 'Sexo' },
  { key: 'edad', label: 'Edad' },
  { key: 'peso', label: 'Peso' },
  { key: 'microchip', label: 'Microchip' },
  { key: 'procedimiento', label: 'Procedimiento' },
  { key: 'veterinario', label: 'Veterinario/a' },
  { key: 'matricula', label: 'Matrícula' },
  { key: 'clinica', label: 'Clínica' },
  { key: 'fecha', label: 'Fecha' },
]

export function fillTemplate(body: string, vars: Record<string, string | null | undefined>) {
  return body.replace(/\{(\w+)\}/g, (match, key: string) => {
    const v = vars[key]
    return v === undefined ? match : v || '__________'
  })
}

const COMMON_HEADER = `Yo, {responsable}, DNI {dni}, con domicilio en {domicilio}, teléfono {telefono}, en mi carácter de responsable del animal {mascota} ({especie}, {raza}, {sexo}, {edad}, {peso}, microchip {microchip}), declaro:`

const COMMON_FOOTER = `Declaro que leí este documento, que me explicaron en un lenguaje claro el procedimiento, sus riesgos y alternativas, que pude hacer todas las preguntas que quise y que me fueron respondidas. Sé que puedo revocar este consentimiento en cualquier momento antes del procedimiento.

Me comprometo a abonar los honorarios y gastos que correspondan según lo informado por {clinica}.

En {clinica}, el {fecha}.`

export const DEFAULT_TEMPLATES: { kind: ConsentKind; title: string; body: string }[] = [
  {
    kind: 'SURGERY',
    title: 'Consentimiento para cirugía',
    body: `${COMMON_HEADER}

1. Autorizo a {veterinario} (matrícula {matricula}) y al equipo de {clinica} a realizar la siguiente intervención quirúrgica: {procedimiento}.

2. Me informaron el diagnóstico, el objetivo de la cirugía, la técnica que se va a usar, las alternativas posibles y lo que puede pasar si no se realiza.

3. Entiendo que toda cirugía y la anestesia que requiere tienen riesgos, aun cuando se hagan con la técnica adecuada y el animal esté sano. Entre ellos: reacciones a los fármacos, hemorragias, infecciones, problemas en la cicatrización, paro cardiorrespiratorio y, excepcionalmente, la muerte.

4. Autorizo al equipo a realizar los estudios previos y a tomar durante la cirugía las decisiones que considere necesarias ante situaciones imprevistas, en beneficio de la salud del animal, avisándome en cuanto sea posible.

5. Informé todos los antecedentes que conozco (enfermedades, medicación, alergias, reacciones previas a la anestesia) y respeté el ayuno indicado.

6. Me comprometo a seguir las indicaciones del postoperatorio y a concurrir a los controles.

${COMMON_FOOTER}`,
  },
  {
    kind: 'ANESTHESIA',
    title: 'Consentimiento para anestesia general',
    body: `${COMMON_HEADER}

1. Autorizo a {veterinario} (matrícula {matricula}) y al equipo de {clinica} a administrar anestesia general a {mascota} para: {procedimiento}.

2. Me informaron que la anestesia implica riesgos que dependen de la edad, el estado de salud y la especie, y que no se pueden eliminar por completo: reacciones a los fármacos, alteraciones respiratorias o cardíacas, hipotermia, vómitos y aspiración, demora en la recuperación y, excepcionalmente, la muerte.

3. Me ofrecieron los estudios prequirúrgicos recomendados (análisis de sangre, electrocardiograma u otros) y me explicaron para qué sirven.

4. Informé los antecedentes que conozco y respeté el ayuno indicado.

${COMMON_FOOTER}`,
  },
  {
    kind: 'SEDATION',
    title: 'Consentimiento para sedación',
    body: `${COMMON_HEADER}

1. Autorizo a {veterinario} (matrícula {matricula}) y al equipo de {clinica} a sedar a {mascota} para: {procedimiento}.

2. Me explicaron que la sedación tiene riesgos menores que la anestesia general pero no está libre de ellos: reacciones a los fármacos, vómitos, alteraciones respiratorias o cardíacas y, excepcionalmente, complicaciones graves.

3. Entiendo que, si durante el procedimiento hace falta profundizar la anestesia por seguridad del animal o del equipo, se me va a consultar salvo urgencia.

${COMMON_FOOTER}`,
  },
  {
    kind: 'EUTHANASIA',
    title: 'Consentimiento para eutanasia',
    body: `${COMMON_HEADER}

1. Que soy el responsable de {mascota} y tengo la facultad de decidir sobre su destino, y que el animal no mordió a ninguna persona ni a otro animal en los últimos diez (10) días.

2. Que {veterinario} (matrícula {matricula}) me explicó el estado de salud del animal, su pronóstico y las alternativas disponibles, y que tomo esta decisión de manera libre y voluntaria para evitarle sufrimiento.

3. Autorizo a {veterinario} y al equipo de {clinica} a practicar la eutanasia de {mascota} con un procedimiento indoloro, previa sedación, de acuerdo con las buenas prácticas profesionales.

4. Sobre el destino del cuerpo, elijo: (  ) retirarlo  (  ) cremación individual  (  ) cremación colectiva  (  ) otro: __________.

5. Deseo estar presente durante el procedimiento: (  ) sí  (  ) no.

En {clinica}, el {fecha}.`,
  },
  {
    kind: 'HOSPITALIZATION',
    title: 'Consentimiento para internación',
    body: `${COMMON_HEADER}

1. Autorizo la internación de {mascota} en {clinica} a cargo de {veterinario} (matrícula {matricula}) por: {procedimiento}.

2. Autorizo los tratamientos, controles y estudios que el equipo considere necesarios durante la internación. Ante procedimientos invasivos, anestesia o cambios importantes en el tratamiento se me va a consultar, salvo urgencia.

3. Me informaron que el animal puede empeorar o tener complicaciones aun con el tratamiento indicado, y que no se puede garantizar un resultado.

4. Me informaron los horarios de visita, cómo voy a recibir novedades y que debo mantener un teléfono de contacto disponible. Si no pueden comunicarse conmigo ante una urgencia, autorizo al equipo a actuar según su criterio profesional.

5. Me comprometo a retirar al animal cuando reciba el alta.

${COMMON_FOOTER}`,
  },
]

export type ConsentTemplate = { id?: string; kind: ConsentKind; title: string; body: string }
