# Njire

An AI sales agent for small businesses. Built with Next.js, React, TypeScript and PostgreSQL.

## Run it on your computer

You need [Node.js 22 or newer](https://nodejs.org) and [Docker Desktop](https://www.docker.com/products/docker-desktop/).

1. Install packages: `npm install`
2. Start the database: `docker compose up -d --wait`
   (This also creates the limited `njire_app` role. On a hosted database, create that role yourself with a strong password, using `db/init/01-app-role.sql` as the pattern.)
3. Copy `.env.example` to `.env`, then fill in `ENCRYPTION_KEYS` and `AUTH_SECRET` as the file explains.
4. Create the tables: `npm run db:migrate`
5. Start the app: `npm run dev`, then open http://localhost:3000
6. In a second terminal, start the worker: `npm run worker`. It runs reminders, expiries and other scheduled work, so in production keep one copy always running.

http://localhost:3000/api/health should show `{"status":"ok"}`.

## Create your first account

No email provider is connected yet, so confirmation emails are printed in the terminal running `npm run dev`. Sign up, copy the link from there and open it. In production, sign-up fails until a provider is added in `src/lib/email.ts`.

"Continue with Google" appears once `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set.

## Put it online (test version, on Netlify)

You need a GitHub repository holding these files, a Netlify account and a Postgres database from [Neon](https://neon.tech).

1. In Neon, create a project and copy its connection string. Choose the direct one, with **connection pooling off**.
2. Make two random values by running `openssl rand -hex 32` twice.
3. In Netlify, import the GitHub repository. Before the first deploy, add these environment variables:

| Name | Value |
| --- | --- |
| `MIGRATION_DATABASE_URL` | The Neon connection string |
| `DATABASE_URL` | The same string, with the user name changed to `njire_app` and its password changed to random value 1 |
| `ENCRYPTION_KEYS` | `k1:` followed by the output of `openssl rand -base64 32` |
| `AUTH_SECRET` | Random value 2 |
| `PREVIEW_MODE` | `yes` |

4. Deploy. When it is live, sign up and press **Add sample data** on the home page to fill the screens with made-up orders. The button exists only on test sites.
   The build creates the tables, then publishes the site.

Use a new database, new secrets and `PREVIEW_MODE=no` for the real launch. A test site lets anyone sign up with any email address.
The worker does not run on Netlify. Nothing on the site needs it yet; from stage 4 it needs its own always-on host.

## Check your changes

`npm run check` runs the linter, type check, tests and production build. Tests create and delete their own database.

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/app` | Pages and API routes |
| `src/components/ui` | The component system: panels, tables, status labels, dialogs, menus, messages, charts and icons |
| `src/components` | Parts built from it, such as the app frame and forms |
| `src/db` | Database access and typed tables |
| `src/lib` | Settings, sign-in, encryption and money formatting |
| `src/services` | Business rules: prices, orders, approvals and stock |
| `src/jobs`, `src/worker.ts` | Scheduled work |
| `db/migrations` | Database changes, applied in order |
| `tests` | Automated tests |

## Rules that keep data safe

- Reach the database only through `withMember`, `withWorkspace` or `withUser` in `src/db`. PostgreSQL then hides every other business's rows, even if a query forgets a filter.
- Use `withMember` for anything a signed-in person asks for. `withWorkspace` does not check who is asking.
- Get payment details to a customer only through `releasePayment` in `src/services/approvals.ts`. It checks the owner's approval, the exact price and the stock in one step.
- Never return `floorKobo` (the lowest price) to the AI or a customer.
- Never edit a migration that has been applied. Add a new numbered file.
- Money is stored in kobo, as whole numbers.
- Keep a separate backup of `ENCRYPTION_KEYS`. Without them, saved bank details cannot be read.
