// Reels de refugios para scripts/record-owner.mjs (cuenta demo del refugio: shelter.json + shelter-token.txt).
// Al final deja todo como estaba: Pocho "En cuidado" sin texto, sin links de adopción ni invitaciones.
export const shelterReels = ({ pause, go, tap, scrollTo, closeModalIfOpen, api, ids }) => {
  const card = (p, name) => p.locator('li').filter({ hasText: name }).filter({ has: p.getByRole('link', { name: 'Ficha' }) })
  const toShelter = async (p) => { await go(p, '/refugio'); await card(p, 'Pocho').waitFor(); await pause(p, 400) }
  return {
    'shelter-adopcion': async (p, mark, done) => {
      try {
        await toShelter(p)
        mark(2)
        await tap(p, card(p, 'Pocho').getByRole('link', { name: 'Ficha' }))
        await p.getByRole('heading', { name: 'Vacunas' }).waitFor()
        await pause(p, 900)
        await scrollTo(p, p.getByRole('heading', { name: 'Vacunas' }))
        await pause(p, 2000)
        done(2)
        await toShelter(p)
        await scrollTo(p, card(p, 'Pocho'))
        mark(3)
        await card(p, 'Pocho').getByLabel('Estado de Pocho').selectOption('AVAILABLE'); await pause(p, 900)
        await tap(p, card(p, 'Pocho').getByRole('button', { name: 'Texto de adopción' }))
        await p.getByLabel('Cómo es').pressSequentially('Cachorro juguetón y muy sociable. Ideal para una familia activa.', { delay: 45 })
        await pause(p, 500)
        await tap(p, p.getByRole('button', { name: 'Guardar' }))
        await pause(p, 900)
        done(3)
        await go(p, `/adopta/${ids.slug}`); await p.getByText('Pocho').first().waitFor(); await pause(p, 300)
        mark(4)
        await pause(p, 1500)
        await scrollTo(p, p.getByText('Pocho').first())
        await pause(p, 2000)
        done(4)
        await toShelter(p)
        await scrollTo(p, card(p, 'Pocho'))
        mark(5)
        await tap(p, card(p, 'Pocho').getByRole('button', { name: 'Adopción', exact: true }))
        await tap(p, p.getByRole('button', { name: 'Crear link' }))
        await p.getByRole('link', { name: 'Mandar por WhatsApp' }).waitFor()
        await pause(p, 2800)
        done(5)
      } finally {
        await api('DELETE', `/transfers/pets/${ids.pocho}`).catch(() => {})
        await api('PATCH', `/shelters/${ids.shelterId}/animals/${ids.pocho}`, { adoptionStatus: 'IN_CARE', adoptionNotes: '' })
      }
    },

    'shelter-equipo': async (p, mark, done) => {
      try {
        await go(p, '/refugio?tab=equipo'); await p.getByRole('heading', { name: 'Sumar voluntarios' }).waitFor(); await pause(p, 400)
        mark(2)
        await scrollTo(p, p.getByRole('heading', { name: 'Sumar voluntarios' }))
        await tap(p, p.getByRole('button', { name: 'Crear invitación' }))
        await p.getByRole('button', { name: 'Anular' }).first().waitFor()
        await pause(p, 2400)
        done(2)
        await go(p, `/app/pets/${ids.caramelo}`); await p.getByRole('heading', { name: 'Vacunas' }).waitFor()
        await scrollTo(p, p.getByRole('heading', { name: 'Vacunas' }))
        mark(3)
        await tap(p, p.getByRole('button', { name: 'Agregar vacuna' }))
        await p.locator('#vaccine-name').pressSequentially('Antirrábica', { delay: 120 })
        await pause(p, 1200)
        done(3)
        await p.keyboard.press('Escape'); await closeModalIfOpen(p, 'Vacuna')
        await toShelter(p)
        mark(4)
        await pause(p, 900)
        await scrollTo(p, card(p, 'Caramelo').getByRole('button', { name: 'Adopción', exact: true }))
        await pause(p, 2200)
      } finally {
        const team = await api('GET', `/shelters/${ids.shelterId}/team`)
        for (const i of team?.invites ?? []) await api('DELETE', `/shelters/${ids.shelterId}/invites/${i.id}`)
      }
    },
  }
}
