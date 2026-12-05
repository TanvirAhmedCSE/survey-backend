# Survey Builder: Backend (NestJS + Prisma + Neon)

REST API for the Survey Builder. Full project overview, architecture, screenshots and live demo: **[survey-frontend](https://github.com/TanvirAhmedCSE/survey-frontend)**.

- **Live API health:** https://survey-backend-XXXX.onrender.com/api/health
- **Stack:** NestJS 10, Prisma 5, PostgreSQL (Neon), Passport JWT, class-validator, @nestjs/throttler

## Run locally
```bash
cp .env.example .env        # DATABASE_URL (pooled), DIRECT_URL (direct), JWT_SECRET, FRONTEND_URL
npm install
npx prisma migrate dev --name init
npm run start:dev           # http://localhost:4000/api/health
```

## Deploy on Render (Free)
- Build: `npm install && npx prisma generate && npm run build`
- Start: `npm run start:render`  (runs `prisma migrate deploy`, then the server)
- Health check path: `/api/health`
- Env: `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `FRONTEND_URL` (comma separated, no trailing slash)

## Endpoints (prefix `/api`)
```
Auth     POST auth/register | POST auth/login | GET auth/me
Surveys  POST surveys | GET surveys | GET/PATCH/DELETE surveys/:id
         PATCH surveys/:id/publish   body: { "slug"?: "custom-name" }
         PATCH surveys/:id/unpublish | POST surveys/:id/duplicate
         GET surveys/:id/responses | DELETE surveys/:id/responses/:responseId
         GET surveys/:id/responses/export (CSV) | GET surveys/:id/analytics
Public   GET public/surveys/:slug
         POST public/surveys/:slug/submit   body: { "answers": { "q1": "Yes", "q2": 5 } }
```

## Where the interesting logic is
- `src/surveys/questions.util.ts`: validates the form structure (unique ids, conditions only point to earlier questions) and validates submissions (conditional visibility, required, option/rating/text rules, hidden answers dropped).
- `src/public/public.controller.ts`: token-free endpoints with a stricter rate limit.
- `src/surveys/surveys.service.ts`: ownership checks, publish with unique slug, CSV export with injection protection, analytics aggregation.