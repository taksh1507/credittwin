# Deployment

There is **no hosted deployment**. These steps run a production build on a server you control. Local development is covered in the [README](../README.md#run-it-locally).

## Requirements

- Node.js 22 or 24
- PostgreSQL 14 or newer
- A TLS-terminating proxy for anything beyond your own machine

## Configure

Set one environment variable:

```
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/credittwin"
```

Use a database dedicated to the app. The user needs rights to create tables, functions and triggers for migrations.

## Build and start

```bash
npm ci
npx prisma migrate deploy
npm run build
npm run start
```

`npm run build` generates the Prisma client first. `npm run start` serves port 3100; for another port or address use `npx next start -H 127.0.0.1 -p 8080`.

`npm ci` must include development dependencies, because the build needs TypeScript and the Prisma CLI.

## Behind a proxy

- Keep the original `Host` header, or same-origin checks will refuse every write with 403.
- Send `X-Forwarded-Proto: https` so the session cookie is marked `Secure`.
- Run one instance. Rate limits are held in process memory.

## Verify

| Check | Expected |
|---|---|
| `GET /` | 200 |
| `GET /api/plans` without a cookie | 401: the API is up |
| `POST /api/demo` with `{"action":"resume"}` | 200: the database is reachable (this creates a session) |

There is no dedicated health endpoint.

## Database with Docker

`docker-compose.yml` starts PostgreSQL 17 on `127.0.0.1:54329`. Set `POSTGRES_PASSWORD`, then use it in `DATABASE_URL`. This file has not been run by the author.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `PostgreSQL did not start` | See `.data/postgres/server.log`; the port may be busy. Set `CREDITTWIN_PG_PORT` before the first setup |
| `Could not create a PostgreSQL cluster` | Set `PG_BIN` to the PostgreSQL `bin` folder |
| `DATABASE_URL is not set` | Run `npm run setup`, or set the variable |
| Every write returns 403 `forbidden_origin` | The proxy changes `Host` |
| 500 with a reference number | Search the server log for the reference; usually the database is unreachable |
| Missing table errors after an update | `npm run db:migrate` |

## Serverless hosts

Not tried. A serverless deployment would need a managed PostgreSQL with connection pooling and a shared rate limit store.
