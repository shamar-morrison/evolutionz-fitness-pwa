# evolutionz-fitness-pwa

[![Supabase backup](https://github.com/shamar-morrison/evolutionz-backups/actions/workflows/backup.yml/badge.svg)](https://github.com/shamar-morrison/evolutionz-backups/actions/workflows/backup.yml)

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Environment Variables

Supabase auth and the App Router proxy require the following environment variables:

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
```

Apply the SQL migration in [`supabase/migrations/add_auth_and_profiles.sql`](./supabase/migrations/add_auth_and_profiles.sql) before signing in. Staff accounts are created manually in the Supabase dashboard and must have a matching `profiles` row.

## Learn More

To learn more, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.
- [v0 Documentation](https://v0.app/docs) - learn about v0 and how to use it.

<a href="https://v0.app/chat/api/kiro/clone/shamar-morrison/evolutionz-fitness-pwa" alt="Open in Kiro"><img src="https://pdgvvgmkdvyeydso.public.blob.vercel-storage.com/open%20in%20kiro.svg?sanitize=true" /></a>
