# Deployment

The application is deployed at <https://credittwin.vercel.app/> (Vercel, region `iad1`, with Neon PostgreSQL 18 in AWS US East 1). The firewall rule in step 6 is **not** configured on that deployment. This page records how to set up Vercel with Neon, then a server you control. Local development is covered in the [README](../README.md#run-it-locally).

## Vercel and Neon

### Fit and limits

The application suits Vercel: route handlers run on the Node.js runtime, pages are static, and no state is kept on disk. Two things behave differently from a single server:

- **Rate limits are per function instance.** The limits in `src/server/rate-limit.ts` are held in memory, so they are weaker when several instances run and reset when one stops. Add the firewall rule in step 6.
- **The free database sleeps when idle.** The first request after a pause is slower.

Both services have free plans with usage limits. Vercel's Hobby plan is for personal, non-commercial use; check its current terms before you deploy. A production deployment is reachable by anyone with the link, even while the GitHub repository stays private.

### 1. Create the database

1. Sign in at [neon.com](https://neon.com) and create a project on the Free plan. Note the region; the live deployment uses AWS US East 1.
2. Open **Connect** and copy two connection strings for the same database and role:
   - **Pooled** (host contains `-pooler`): used by the running application.
   - **Direct** (no `-pooler`): used for migrations.

Never commit either string or paste it into an issue or chat.

### 2. Apply the migrations

From the project folder, in PowerShell, with the **direct** string:

```powershell
$env:DATABASE_URL = "<direct connection string>"
```

```powershell
npx prisma migrate deploy
```

```powershell
Remove-Item Env:DATABASE_URL
```

Expect `All migrations have been successfully applied.` Do not run `npm run setup` or `npm run test:integration` while that variable points at production.

For the live database, the manual GitHub Actions workflow `neon-migrate.yml` does the same using the `NEON_DATABASE_URL` repository secret.

Run migrations again, before deploying, whenever a new folder appears in `prisma/migrations`. Migrations are not run by the build. Keep each migration compatible with the version already deployed.

### 3. Connect GitHub to Vercel

1. Sign in at [vercel.com](https://vercel.com) with GitHub.
2. **Add New, Project**, then grant the Vercel GitHub app access to the `credittwin` repository only.
3. Import it. Keep the detected **Next.js** preset and the default install, build (`npm run build`) and output settings. Set the environment variable below before pressing **Deploy**.

The Node.js version comes from `engines.node` in `package.json` (24.x).

### 4. Set the environment variable

| Name | Value | Environment |
|---|---|---|
| `DATABASE_URL` | The **pooled** string, with `&connect_timeout=15` added | Production only |

The string already ends with `?sslmode=require` (keep it). Mark the variable as sensitive. No other variable is needed.

Leave Preview without a database, or give it a separate Neon branch, so that preview builds never write to production.

### 5. Deploy

Press **Deploy**. Then set **Settings, Functions, Function Region** to the region nearest the database (`iad1` for Neon in US East) and redeploy. Later pushes to `main` deploy automatically and do not wait for GitHub Actions, so check that CI passed.

### 6. Add the firewall rule

**Firewall, Configure, New Rule**: if the request path starts with `/api/`, rate limit by IP to 300 requests per 60 seconds, then deny. Publish the change. The Hobby plan allows one rate limit rule per project.

This reduces abuse; it does not prevent it. Watch database storage in the Neon console.

### 7. Verify the deployed site

Replace the address with yours.

```powershell
$site = "https://your-project.vercel.app"
```

```powershell
(Invoke-WebRequest $site -UseBasicParsing).Headers
```

Expect `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options` and `X-Content-Type-Options`.

```powershell
(Invoke-WebRequest "$site/api/demo" -Method Post -ContentType "application/json" -Body '{"action":"resume"}' -UseBasicParsing).Headers["Set-Cookie"]
```

Expect `HttpOnly; SameSite=Strict` and `Secure`.

```powershell
try { Invoke-WebRequest "$site/api/demo" -Method Post -ContentType "application/json" -Headers @{Origin="https://example.com"} -Body '{"action":"resume"}' -UseBasicParsing } catch { $_.Exception.Response.StatusCode.value__ }
```

Expect `403`.

Then, in a browser with the developer console open (no errors expected):

| Journey | Steps | Expected |
|---|---|---|
| Demo | **Try demo** | Credit health, 70% utilisation |
| Plan | **See my plan** | Dated payment calendar |
| Split | **Simulator**, **Split**, Card A `13501`, **Use this split** | Card B shows ₹1 short, then ₹13,500 + ₹1,500 |
| Late salary | **Stress tests**, **Late salary**, **Use this fix**, **Reset to original** | Reserve gap, then a fix |
| Expense | **Stress tests**, **Extra expense**, ₹5,000, **Adjust budget** | Budget becomes ₹10,000; then **Reset to original** |
| Goal | **Simulator**, **Goal**, `20` | Within budget |
| Timing | **Simulator**, **Timing** | Paying early could show 55% instead of 70% |
| Save and verify | **Save plan**, **Mark paid**, **Confirm posted**, **Check statements**, `27500` as of 23 December 2026 | Matches forecast; still there after a reload |
| Score | **Progress**, **Add score**, add then delete an entry | History updates |
| Own figures | **Check my credit health**, four steps, made-up values | Results; labelled "Your entries" |
| Isolation | Open a saved plan's address in a private window | Not shown |
| Delete | Header menu, **Delete everything** | Back to the start |
| Mobile | Repeat Demo and Split on a phone | No sideways scrolling |

### Rollback

In Vercel, open **Deployments** and promote the previous one. This does not undo database migrations.

## A server you control

Requirements: Node.js 24, PostgreSQL 14 or newer, and a TLS-terminating proxy for anything beyond your own machine. Set `DATABASE_URL` to a database dedicated to the app; the user needs rights to create tables, functions and triggers.

```bash
npm ci
npx prisma migrate deploy
npm run build
npm run start
```

`npm run build` generates the Prisma client first. `npm run start` serves port 3100; for another port or address use `npx next start -H 127.0.0.1 -p 8080`. `npm ci` must include development dependencies, because the build needs TypeScript and the Prisma CLI.

Behind a proxy:

- Keep the original `Host` header, or same-origin checks will refuse every write with 403.
- Send `X-Forwarded-Proto: https` so the session cookie is marked `Secure`.
- Run one instance, so that the in-memory rate limits hold.

## Health check

There is no dedicated health endpoint. `GET /` returns 200, `GET /api/plans` without a cookie returns 401, and `POST /api/demo` with `{"action":"resume"}` returns 200 when the database is reachable (it creates a session).

## Database with Docker

`docker-compose.yml` starts PostgreSQL 17 on `127.0.0.1:54329`. Set `POSTGRES_PASSWORD`, then use it in `DATABASE_URL`. This file has not been run by the author.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `PostgreSQL did not start` | See `.data/postgres/server.log`; the port may be busy. Set `CREDITTWIN_PG_PORT` before the first setup |
| `Could not create a PostgreSQL cluster` | Set `PG_BIN` to the PostgreSQL `bin` folder |
| `DATABASE_URL is not set` | Run `npm run setup`, or set the variable |
| Every write returns 403 `forbidden_origin` | The proxy changes `Host` |
| 500 with a reference number | Search the server or function log for the reference; usually the database is unreachable |
| Missing table errors | Apply migrations (step 2 on Neon, `npm run db:migrate` elsewhere) |
