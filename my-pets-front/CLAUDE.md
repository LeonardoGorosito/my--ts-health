# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Frontend for **My Pets Health**: a React SPA where users register, log in, and manage their pets (profile, medical records, vaccines, dewormings, file attachments, and a public QR "digital tag" page). The backend lives in the sibling directory `../my-pet-api` (uses Prisma); check it when you need the exact shape of an endpoint. UI text and code comments are in Spanish.

## Commands

```bash
npm install
npm run dev       # Vite dev server
npm run build     # tsc -b (type-check) + vite build -> dist/
npm run lint      # eslint .
npm run preview   # serve the production build
```

There is no test suite. `npm run build` is the type-check gate. `tsconfig.app.json` is strict and sets `noUnusedLocals`/`noUnusedParameters`, `verbatimModuleSyntax` (use `import type` for type-only imports), and `erasableSyntaxOnly` (no `enum`s or parameter properties).

## Environment

- `VITE_API_URL`: backend base URL, read in `src/lib/axios.ts`. Defaults to `http://localhost:3000`.
- Deployed on Vercel. `vercel.json` rewrites every path to `index.html` so client-side routing works, sends `X-Robots-Tag: noindex` for `/public/*` (pet pages that show owner contact data), and caches `/img` and `/video`.
- Animation utilities (`animate-in`, `fade-in`, `slide-in-from-*`) come from `tw-animate-css`, imported in `src/index.css`.

## Architecture

**Bootstrapping**: `main.tsx` wraps the app in `QueryClientProvider` and `BrowserRouter`. `App.tsx` adds `AuthProvider`, `AppRouter`, and the `sonner` `<Toaster>` (use `toast` from `sonner` for user feedback).

**HTTP / auth**:
- Every call goes through the shared `api` axios instance in `src/lib/axios.ts`. A request interceptor attaches `Authorization: Bearer <token>` from `localStorage.token`, and `withCredentials: true` is set. The same file holds upload helpers such as `uploadPetAttachment` (`POST /upload?petId=`).
- `context/AuthContext.tsx` owns the session. On mount it calls `/auth/me` if a token exists. `login` and `verifyEmail` store the returned token and then fetch `/auth/me`. `logout` only clears the token locally. The global `loading` flag covers the initial session check only; don't toggle it from other actions, because that unmounts routes behind `ProtectedRoute`.

**Routing** (`routes/Router.tsx`):
- `/`: landing page. `/public/pet/:id`: unauthenticated pet profile reached from the QR code (`GET /pets/public/:id`).
- `/login`, `/register`, `/forgot-password`, `/reset-password` are wrapped in `AuthGate`, which redirects users who are already logged in to `/app`. Login and register share `AuthPage` through the `initialRegister` prop.
- `/app` (pet list), `/app/qr`, and `/app/pets/:id` are nested under `MainLayout` (navbar plus `<Outlet>`). `/perfil`, `/configuracion`, and `/dispositivos` sit under a second, pathless `MainLayout` route. Every private page is wrapped individually in `ProtectedRoute`, which also accepts an optional `roles` array (`'USER' | 'ADMIN'`). It sends signed-out users to `/login` and users with the wrong role to `/`.
- The catch-all `*` route redirects to `/app` when logged in and to `/` otherwise.

**Data fetching is mixed**: `PetList` and `Navbar` use React Query with the `['pets']` key; invalidate it after any change that affects the pet list. `PetProfile` (the largest page, with info, history, and files tabs) fetches with plain `useEffect` + `useState` and passes its `fetchPet` function to the modals so it can refresh: as `onSuccess` to the Add* modals, `onPetUpdated` to `EditPetModal`, and `onUploadSuccess` to `UploadButton`.

**Forms**: modals and auth pages use `react-hook-form` with `zodResolver` and a zod schema defined in the same file. Pet create and edit send `FormData` because they include a photo upload.

**Styling**: Tailwind CSS v4 through `@tailwindcss/vite`. There is no tailwind config file; theme tokens (`bg-matte`, `bg-card`, `text-main`) are declared in `@theme` in `src/index.css` and overridden under `.dark`. Dark mode is class-based (`@variant dark` on `.dark`). `hooks/useTheme.ts` is one shared store with three options: `system` (the default; follows the device live), `light`, or `dark`. Only an explicit choice is saved in `localStorage.theme`. The inline script in `index.html` applies the theme before React loads. `components/ThemeToggle.tsx` is the selector and appears on the landing, the auth pages (through `AuthTopBar`), and the profile menu. Every new screen needs `dark:` variants. Icons come from `lucide-react`.

**Subscriptions**: 30-day trial with everything in Pro (no card), then `STANDARD` (max 2 pets, no reminders or attachments) or `PRO`. If no plan is active, the account is read-only, but the public QR page and lost mode keep working. The backend enforces limits in `../my-pet-api/src/lib/subscription.ts` (`requireActive`, `requireFeature`, `requirePetSlot`) and answers `402` with a `code` (`SUBSCRIPTION_EXPIRED`, `PLAN_REQUIRED`, `PET_LIMIT`). `/auth/me` returns `subscription` (tier and limits). On the front, `hooks/useSubscription.ts` decides which buttons to show, and the axios interceptor turns any 402 into a toast linking to `/app/plan`. Prices and plan copy live only in `src/lib/plans.ts`; if you change what a plan includes, change the backend too. No payment provider is connected yet: admins assign plans by hand at `/admin` (`PUT /admin/plan`).

**Sharing**: owners share a pet with family (single-use invite links, `/invitacion/:token`) or with a vet (read-only 7-day link, `/vet/:token`). Pet access on the API goes through `../my-pet-api/src/lib/access.ts` (owner or caregiver; edits depend on the OWNER's plan).

**Veterinary clinics** (`/clinica/*`, built in stages): a clinic registers at `/veterinarias/registro` with the owner's professional license (photo stored as a private Cloudinary asset; an admin approves it at `/admin`). The clinic has its own clients, patients, clinical records, vaccines/dewormings and attachments, separate from owners' `Pet` data. Roles: OWNER, VET, STAFF (reception, no clinical records). API in `../my-pet-api/src/routes/clinics.ts` with guards in `src/lib/clinic.ts`; front types and hooks in `src/lib/clinic.ts`, pages in `src/pages/clinic/`. Built so far: agenda and daily panel (`routes/clinic-agenda.ts`), prescriptions and certificates with a public verification page `/documento/:code` (`routes/clinic-documents.ts`), hospitalizations with an hourly treatment sheet (`routes/clinic-hospital.ts`, front `lib/hospital.ts`), and stock by lot with FEFO deductions (`routes/clinic-stock.ts`, `lib/stock.ts` on both sides; applying a vaccine from stock deducts one dose). Linked patients (owner's one-time code) share data both ways through `../my-pet-api/src/lib/clinic-sync.ts`. Pricing, sales and cash register live in `routes/clinic-billing.ts` (front `lib/billing.ts`, pages `src/pages/clinic/billing/`, public receipt `/recibo/:code`): internal receipts only (no ARCA invoice), current account per client, cash sessions with open, close and count. Everyone can charge and run the cash; prices, reports, voids and cash history are OWNER only. Product sales deduct stock (`StockMovement.saleId`); voiding reverts it. Clinic plan (`../my-pet-api/src/lib/clinic-plan.ts`, copy in `CLINIC_PLAN` in `plans.ts`): 30-day trial, then one "Clínica" plan priced per vet (OWNER + VET seats, STAFF free); expired = read-only, enforced for every non-GET route under `/clinics/:clinicId` by an `onRoute` hook in `server.ts` (402 `CLINIC_EXPIRED` / `CLINIC_SEATS`, shown by each form, not by the axios toast); admins assign it at `/admin`. Excel/CSV import of clients and patients: parsing in `lib/clientImport.ts` (`read-excel-file`), API `routes/clinic-import.ts` (dedupes by DNI or phone). Informed consents: `routes/clinic-consents.ts`, templates in `lib/consents.ts`, signed on screen (`SignaturePad`) or as a photo of the paper, both private Cloudinary images; signed consents block deleting the patient or client.

**QR tag** (`/app/qr`, `pages/pets/PetQrPage.tsx`; API `../my-pet-api/src/routes/tag.ts`): the tag is drawn as SVG at real millimetres (`components/tag/TagSvg.tsx`, front and back with phones, three shapes) and is printed or downloaded as SVG/PNG (`lib/tag.ts`, which also checks QR contrast). Per pet the owner chooses what the public page shows (email, phone, address, second contact, message, reward, linked clinic). Opening `/public/pet/:id` logs a `TagScan` unless the viewer has access to the pet; the finder can share location (browser permission, button only) or leave a message. The owner gets the bell plus an email, throttled (lost mode 10 min, normal 1 h, opt-out). The tag keeps working without an active plan.

**Installable app and push notifications**: `public/manifest.webmanifest`, `public/sw.js` (the service worker only shows notifications; no offline cache) and `src/lib/pwa.ts` (install prompt, enable/disable push; imported in `main.tsx`). The card lives in Settings (`components/AppNotificationsCard.tsx`). API: `../my-pet-api/src/lib/push.ts` (`sendPush`, VAPID env `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`; without them push is off) and `routes/push.ts`. Four types, each opt-out per user: tag scans (`routes/tag.ts`), vaccine reminders and next-day clinic appointments (daily `/cron/reminders`), and treatment doses (`/cron/doses`, called every 10 minutes by an external cron with `Authorization: Bearer CRON_SECRET`; a dose is notified only if the treatment has `firstDoseTime`, see `lib/doses.ts`). iPhone only gets push when the app was added to the home screen. Logging out unsubscribes the device. Outside Settings, `components/EnablePushPrompt.tsx` invites people to turn on notices only where they make sense: the QR tag page, the treatment form once a dose time is set (plans with reminders), and a shared pet's profile for caregivers. Never on the pet list. It asks its own question before the browser's permission prompt, "Ahora no" hides it for 14 days, and it covers iPhone install steps, in-app browsers, blocked permission, and a device that stopped receiving.

**Shelters and rescuers** (`/refugio`, sign-up at `/refugios/registro`; API `../my-pet-api/src/routes/shelters.ts`): an admin verifies them by hand at `/admin` from a private backing photo. Once verified, the account that runs the shelter gets Pro for free (`computeTier` in `lib/subscription.ts` checks `shelterMembers`), and its public adoption page `/adopta/:slug` goes live (indexable on purpose). Animals are ordinary `Pet` rows with `shelterId`, owned by the shelter's OWNER, created with `POST /pets?shelterId=`. They don't count toward the personal pet limit and are left out of "Mis mascotas". Volunteers join by invite link and act as caregivers (`lib/access.ts`). Adoption uses the generic pet transfer (`routes/transfers.ts`, `/transferir/:token`, also under "Compartir" for any owner): the full record moves to the new account, and family access, vet links, clinic links and the tag's contact settings are cleared. The shelter keeps only the name and date (`adoptedFromShelterId`).

**Species**: `src/lib/species.ts` mirrors the `Species` enum in the API schema (labels by sex, icons, breed hints); add a species in both places.

**Brand**: the logo and the mascot "Placo" (a collar tag with a face) are SVG components in `src/components/brand/` (`Logo`, `PlacoIcon`, `Placo` with `mood`). The favicon is `public/favicon.svg`. The brand font is Space Grotesk (`font-brand`), loaded in `index.html`.

**Legal pages**: `/terminos` (`pages/public/Terms.tsx`) and `/privacidad` (`pages/public/Privacy.tsx`) are written for Argentine law (Ley 25.326 on personal data, Ley 24.240 on consumer protection). They share `components/LegalLayout.tsx`. The owner's name, tax ID (CUIT), and contact email live in `src/lib/legal.ts`; a `null` value shows a highlighted "a completar" (to be completed) mark. These texts describe what the app actually does: what the public tag page shows, which providers are used (Vercel, Neon, Cloudinary, Resend), and the plans and prices from `plans.ts`. If any of that changes, update the texts and `LEGAL.updatedAt`. Registration requires an explicit checkbox accepting both pages.

## Gotchas

- `README.md` is outdated: it still lists `Login.tsx`/`Register.tsx`, which have been merged into `AuthPage`. Trust the code over the README.
- The editor settings folder is named `,vscode` (with a comma), not `.vscode`.
- Landing media in `public/` is pre-optimized (720p `hero.webm`/`hero.mp4`, WebP + JPG images). Keep new media small; the hero video only loads on screens ≥768px without reduced motion.
