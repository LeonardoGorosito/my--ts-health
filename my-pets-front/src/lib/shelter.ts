import { useQuery } from '@tanstack/react-query'
import { api } from './axios'
import { useAuth } from '../context/AuthContext'

// ==========================================================
// REFUGIOS Y RESCATISTAS (backend: my-pet-api/src/routes/shelters.ts y transfers.ts)
// ==========================================================

export type ShelterKind = 'SHELTER' | 'RESCUER' | 'ORG'
export type ShelterStatus = 'PENDING' | 'APPROVED' | 'REJECTED'
export type AdoptionStatus = 'IN_CARE' | 'AVAILABLE' | 'RESERVED'

export type Shelter = {
  id: string
  slug: string
  name: string
  kind: ShelterKind
  city: string
  province: string
  phone: string
  email: string | null
  instagram: string | null
  description: string | null
  logoUrl: string | null
  taxId: string | null
  status: ShelterStatus
  reviewNote: string | null
  hasDocument?: boolean
  _count?: { animals: number }
}

export type ShelterMembership = { memberId: string; role: 'OWNER' | 'VOLUNTEER'; shelter: Shelter }

export type ShelterAnimal = {
  id: string
  name: string
  species: string
  breed: string | null
  gender: string | null
  birthDate: string | null
  isCastrated: boolean
  weight: string | null
  profileImageUrl: string | null
  adoptionStatus: AdoptionStatus | null
  adoptionNotes: string | null
  isLost?: boolean
}

export const KIND_LABEL: Record<ShelterKind, string> = { SHELTER: 'Refugio', RESCUER: 'Rescatista independiente', ORG: 'Organización protectora' }
export const SHELTER_STATUS_LABEL: Record<ShelterStatus, string> = { PENDING: 'Verificación pendiente', APPROVED: 'Verificado', REJECTED: 'No pudimos verificarlo' }
export const ADOPTION_LABEL: Record<AdoptionStatus, string> = { IN_CARE: 'En cuidado', AVAILABLE: 'En adopción', RESERVED: 'Reservado' }
export const ADOPTION_CLASS: Record<AdoptionStatus, string> = {
  IN_CARE: 'bg-gray-100 text-gray-700 dark:bg-zinc-800 dark:text-gray-300',
  AVAILABLE: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  RESERVED: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200',
}

export function useMyShelters() {
  const { user } = useAuth()
  return useQuery<ShelterMembership[]>({
    queryKey: ['shelters', 'mine'],
    queryFn: async () => (await api.get('/shelters/mine')).data,
    enabled: !!user,
    staleTime: 60_000,
  })
}

export const adoptUrl = (slug: string) => `${window.location.origin}/adopta/${slug}`
export const transferUrl = (token: string) => `${window.location.origin}/transferir/${token}`
