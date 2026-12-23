# Security and privacy

CreditTwin is a demonstration. It does not connect to banks or credit bureaus, execute financial transactions, or guarantee any change in a credit score. **Use made-up figures only.**

## Implemented

| Control | Detail |
|---|---|
| Session cookie | 32 random bytes; `HttpOnly`, `SameSite=Strict`, `Path=/`, 7-day `Max-Age`; `Secure` when the request is HTTPS or `x-forwarded-proto: https` |
| Token storage | Only the SHA-256 digest is stored |
| Session isolation | Every query is scoped by session ID. Another session's plan or score returns the same 404 as a missing one |
| Cross-site requests | State-changing requests are refused when `Sec-Fetch-Site` is `cross-site` or `Origin` does not match the host |
| Input validation | Zod schemas on every body; JSON content type required; bodies over 64 KB refused while reading; dates bounded |
| Server authority | Saved plans are recalculated on the server; client-computed results are ignored |
| Integrity | Triggers block updates to plans, actions and evidence; idempotency keys stop duplicate writes |
| Rate limits | 600 requests a minute per session; 120 new sessions a minute per server process |
| Quotas | 50 plans and 120 score entries per session; 200 records per plan |
| Errors and logs | Generic 500 with a reference; logs contain only that reference and the error class |
| Response headers | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, restrictive `Permissions-Policy`, `Strict-Transport-Security`, and a `Content-Security-Policy` in production builds; API responses are `private, no-store` |
| Database access | Prisma parameterised queries; the one raw query uses a tagged template. The setup script binds the private cluster to `127.0.0.1` |
| Secrets | `.env` is ignored by Git; `.env.example` holds placeholders |

## Data retention

- A session lasts 7 days. Expired sessions and their data are deleted when the next new session is created, not on a timer.
- The header menu offers **Reset sample data**, **Delete my entries** and **Delete everything**.
- Unsaved edits stay in the browser tab's `sessionStorage`.
- To erase a local install: `npm run db:stop`, then delete `.data` and `.env`.

## Limitations

- No user accounts or authentication. Anyone with a session cookie has that session.
- The Content-Security-Policy allows inline scripts and styles, which Next.js static pages need. It blocks outside origins and framing, but not injected inline script.
- Data is not encrypted at rest by the application.
- Rate limits are in memory, per process; the new-session limit is global, so one client can use it up.
- Requests with neither `Origin` nor `Sec-Fetch-Site` (non-browser clients) pass the origin check; they still need a session cookie.
- `npm run start` listens on all interfaces. On a shared network use `npx next start -H 127.0.0.1 -p 3100`.
- No penetration or load testing.

## Recommended before real use (not implemented)

Real authentication, a nonce-based Content-Security-Policy, rate limiting at a proxy or shared store, scheduled deletion of expired data, encryption and a retention policy, audit logging, and a review against the applicable data protection law.
