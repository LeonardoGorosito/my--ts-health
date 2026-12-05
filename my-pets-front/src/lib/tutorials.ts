// ==========================================================
// TUTORIALES (/tutoriales): un video completo por público y reels cortos por función.
// Los videos se suben a YouTube como "no listados": cargá el id (lo que va después de
// "v=" o de "shorts/") en youtubeId. Mientras sea null, la página muestra solo los pasos.
// Los videos se arman en my-pets-video (Remotion).
// ==========================================================

export type Audience = 'owner' | 'vet' | 'shelter'

export type Tutorial = {
  id: string
  audience: Audience
  full?: boolean // tutorial completo (video largo)
  title: string
  summary: string
  youtubeId: string | null
  steps: string[]
  link?: { to: string; label: string }
}

export const AUDIENCE_LABEL: Record<Audience, string> = { owner: 'Dueños', vet: 'Veterinarias', shelter: 'Refugios' }

export const TUTORIALS: Tutorial[] = [
  // ---------- Dueños ----------
  {
    id: 'owner-full', audience: 'owner', full: true, youtubeId: 'SyDXk08Qbxk',
    title: 'PetHealth de punta a punta',
    summary: 'Todo lo que podés hacer con la ficha de tu mascota, la placa QR y los avisos.',
    steps: ['Mirá los videos de abajo, uno por cada cosa que podés hacer.'],
  },
  {
    id: 'owner-ficha', audience: 'owner', youtubeId: 'B7Ueif4mgrI',
    title: 'Su salud, en un solo lugar',
    summary: 'Cargá a tu mascota, sus vacunas y desparasitaciones, y te avisamos cuando vencen.',
    steps: [
      'En “Mis mascotas”, tocá “Agregar mascota” y completá sus datos y su foto.',
      'Entrá a su perfil y cargá las vacunas con la fecha de la próxima dosis.',
      'Sumá desparasitaciones, peso, historial y archivos (estudios, recetas).',
      'Cuando algo esté por vencer, te avisamos en la campanita, por mail y al celular.',
    ],
    link: { to: '/app', label: 'Ir a Mis mascotas' },
  },
  {
    id: 'owner-placa', audience: 'owner', youtubeId: 'pBM4bHBdNVQ',
    title: 'La placa QR que te avisa',
    summary: 'Diseñala, imprimila o mandala a grabar, y enterate cada vez que alguien la escanea.',
    steps: [
      'Entrá a “Placa QR” y elegí forma, tamaño y colores.',
      'Imprimila o descargala en SVG para grabarla en metal.',
      'En “Qué ve quien la escanea” elegí qué datos mostrar.',
      'Si alguien la escanea, te llega un aviso con su ubicación o su mensaje.',
    ],
    link: { to: '/app/qr', label: 'Ir a Placa QR' },
  },
  {
    id: 'owner-perdida', audience: 'owner', youtubeId: 'vmHpL60UZ5o',
    title: 'Si se pierde',
    summary: 'Activá el modo perdida y armá el cartel “Se busca” en un minuto.',
    steps: [
      'En el perfil de tu mascota, tocá “Se perdió” y escribí un mensaje.',
      'Su placa muestra un aviso rojo, tu teléfono y la recompensa si cargaste una.',
      'Descargá el cartel “Se busca” para imprimir y compartir.',
      'Cuando aparezca, desactivá el modo perdida.',
    ],
  },
  {
    id: 'owner-tratamientos', audience: 'owner', youtubeId: 'uCtNVQOtsQ4',
    title: 'Que no se te pase ninguna toma',
    summary: 'Cargá un tratamiento con la hora de la primera toma y te avisamos en cada dosis.',
    steps: [
      'En el perfil, en “Medicación y tratamientos”, tocá “Agregar tratamiento”.',
      'Elegí cada cuántas horas, desde cuándo y hasta cuándo.',
      'Cargá la hora de la primera toma y activá los avisos.',
      'Te llega una notificación a la hora de cada dosis.',
    ],
  },
  {
    id: 'owner-compartir', audience: 'owner', youtubeId: '3yv2aLndxWo',
    title: 'Compartila con tu familia y tu veterinario',
    summary: 'Invitá a tu familia a cuidarla y mandale la ficha a tu veterinario o en PDF.',
    steps: [
      'En el perfil, tocá “Compartir”.',
      'Creá un link para tu familia: pueden ver y cargar datos.',
      'Creá un link para tu veterinario: ve la ficha sin crear cuenta.',
      'O descargá la ficha completa en PDF.',
    ],
  },
  {
    id: 'owner-app', audience: 'owner', youtubeId: 'BRZjxI3XUz8',
    title: 'Llevala en el celular',
    summary: 'Instalala como una app y recibí los avisos en el celular.',
    steps: [
      'En Configuración, tocá “Instalar PetHealth” (en iPhone: Compartir → Agregar a inicio).',
      'Activá las notificaciones en ese celular.',
      'Elegí qué avisos querés recibir.',
    ],
    link: { to: '/configuracion', label: 'Ir a Configuración' },
  },

  // ---------- Veterinarias ----------
  {
    id: 'vet-full', audience: 'vet', full: true, youtubeId: null,
    title: 'Tu veterinaria en PetHealth',
    summary: 'Historia clínica, agenda, recetas, internación, stock y caja, en un solo lugar.',
    steps: [
      'Registrá la veterinaria con tu matrícula (la verificamos a mano).',
      'Importá tus clientes desde Excel o cargalos a mano.',
      'Usá la agenda por veterinario y el panel del día.',
      'Cargá consultas, vacunas, recetas y certificados con tu firma.',
      'Internaciones con planilla horaria, stock por lotes y caja con arqueo.',
    ],
    link: { to: '/veterinarias/registro', label: 'Registrar mi veterinaria' },
  },
  {
    id: 'vet-agenda', audience: 'vet', youtubeId: null,
    title: 'Agenda y panel del día',
    summary: 'Turnos por veterinario, recordatorios por WhatsApp y todo lo de hoy en una pantalla.',
    steps: ['Agendá turnos (también para clientes nuevos).', 'Mandá el recordatorio por WhatsApp con un toque.', 'Marcá llegó, atendido o no vino.'],
  },
  {
    id: 'vet-historia', audience: 'vet', youtubeId: null,
    title: 'Historia clínica y recetas con QR',
    summary: 'Consultas, vacunas y recetas firmadas que se verifican con un QR.',
    steps: ['Cargá la consulta desde el turno.', 'Aplicá vacunas desde el stock.', 'Emití recetas y certificados con tu firma y QR de verificación.'],
  },
  {
    id: 'vet-caja', audience: 'vet', youtubeId: null,
    title: 'Cobros y caja',
    summary: 'El cobro sale armado desde la consulta y la caja cierra con arqueo.',
    steps: ['Tocá “Cobrar” en un turno atendido.', 'Cobrá con uno o varios medios; lo pendiente va a la cuenta corriente.', 'Cerrá la caja contando el efectivo.'],
  },
  {
    id: 'vet-vinculo', audience: 'vet', youtubeId: null,
    title: 'Conectada con la app de tus clientes',
    summary: 'Con el código del dueño, ves su ficha y lo que aplicás le llega a su app.',
    steps: ['Pedile al dueño su código (Mi perfil → Código para mi veterinaria).', 'Importalo como cliente o vinculá un paciente existente.', 'Las vacunas y recetas que cargás le llegan con recordatorios.'],
  },

  // ---------- Refugios ----------
  {
    id: 'shelter-full', audience: 'shelter', full: true, youtubeId: 'J4Ti2F4Li6g',
    title: 'Tu refugio en PetHealth (gratis)',
    summary: 'La ficha de cada animal, una página de adopciones y la adopción con un link.',
    steps: [
      'Registrá el refugio con una foto de respaldo: lo verificamos y es gratis.',
      'Cargá a cada animal con su ficha de salud y su placa QR.',
      'Marcalos “En adopción” y compartí su página de adopciones.',
      'Cuando una familia adopta, le mandás un link y recibe la ficha completa.',
    ],
    link: { to: '/refugios/registro', label: 'Registrar mi refugio' },
  },
  {
    id: 'shelter-adopcion', audience: 'shelter', youtubeId: 'DOo2pYmjsYE',
    title: 'La ficha viaja con el animal',
    summary: 'De “En adopción” a la app de la nueva familia, con todas sus vacunas.',
    steps: ['Marcá al animal “En adopción” y escribí cómo es.', 'La familia te escribe por WhatsApp desde su página.', 'Tocá “Adopción”, mandá el link y la familia lo acepta con su cuenta.'],
  },
  {
    id: 'shelter-equipo', audience: 'shelter', youtubeId: 'jNaPdtcoyrA',
    title: 'Sumá a tus voluntarios',
    summary: 'Invitalos con un link para que carguen la ficha de los animales.',
    steps: ['En Equipo, tocá “Crear invitación”.', 'Mandale el link al voluntario.', 'Ve y carga fichas; dar en adopción queda para quien administra.'],
  },
]
