# Lakehouse explorer

A read-only SvelteKit web app for browsing the lakehouse: Polaris catalogs and namespaces, and the
contents of Icechunk repositories (branches, tags, snapshot history, groups, arrays, attributes and
sample values). It started as a copy of the Huron web (`~/repo/huron/web`) and keeps its design
system, session handling and security headers; the Huron API client and company sign-in were
replaced by a Polaris client.

## How it works

- **Sign-in:** a Polaris principal's client ID and client secret. The server trades them for an
  access token and keeps the token in an in-memory session behind the `lakehouse_session` cookie.
  The secret is not stored, and the browser never sees the token. Polaris decides what each
  principal can see.
- **Catalogs:** listing catalogs needs a service-level privilege. Other principals are offered the
  catalogs named in `LAKEHOUSE_CATALOGS` that they are allowed to read.
- **Repository contents:** the server asks Polaris for read-only storage credentials for the
  repository and passes them to the inspector service (`../inspector`), which opens the repository
  with Icechunk. A principal without `TABLE_READ_DATA` sees the registration but not the contents.

## Settings

Environment variables; `.env` holds the values for running on the host. None is a secret.

| Variable                   | Meaning                                                                     |
| -------------------------- | --------------------------------------------------------------------------- |
| `ORIGIN`                   | The address browsers use, such as `http://localhost:3000`.                  |
| `POLARIS_URL`              | The Polaris origin.                                                         |
| `POLARIS_REALM`            | The Polaris realm (default `POLARIS`).                                      |
| `INSPECTOR_URL`            | The inspector origin.                                                       |
| `LAKEHOUSE_CATALOGS`       | Comma-separated catalogs to offer when the principal may not list catalogs. |
| `LAKEHOUSE_WEB_TIMEOUT_MS` | Timeout of a Polaris or inspector call (default 20000).                     |

## Commands

Run from `web/`, with Node 26:

```bash
npm ci
npm run dev      # development server on http://localhost:5173
npm run check    # svelte-check
npm test         # unit tests (Vitest)
npm run lint     # Prettier check
npm run build && npm run start   # production build on http://localhost:3000
```

On the host, start the inspector first: `cd ../inspector && uv run uvicorn app:app --port 8090`.
In the kind deployment, `k8s/up.sh` builds and deploys both.
