# Survey Builder - Backend (NestJS + Prisma + Neon)

## Local run
```bash
cp .env.example .env        # fill DATABASE_URL, DIRECT_URL, JWT_SECRET
npm install
npx prisma migrate dev --name init
npm run start:dev           # http://localhost:4000/api/health
```

## Render (Web Service, Free)
- Root Directory: (backend folder)
- Build Command: `npm install && npx prisma generate && npm run build`
- Start Command: `npm run start:render`
- Env vars: DATABASE_URL, DIRECT_URL, JWT_SECRET, JWT_EXPIRES_IN, FRONTEND_URL (Vercel URL, no trailing slash)
- Health Check Path: `/api/health`

## Endpoints (prefix /api)
Auth:    POST auth/register | POST auth/login | GET auth/me
Surveys: POST surveys | GET surveys | GET surveys/:id | PATCH surveys/:id
         PATCH surveys/:id/publish | PATCH surveys/:id/unpublish | DELETE surveys/:id
         GET surveys/:id/responses | GET surveys/:id/responses/export (CSV) | GET surveys/:id/analytics
Public:  GET public/surveys/:slug | POST public/surveys/:slug/submit  { "answers": { "q1": "..." } }
