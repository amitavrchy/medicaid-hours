# 80 Hours (Medicaid work hours)

Helps people on Nebraska Medicaid keep proof of the 80 monthly hours the new work rules ask for, and helps clinics and nonprofits see who may lose coverage. Free for members.

_A portfolio project. It is complete enough to run and test, but it is not a live service, and the people in it are made up._

![The month of a member, one box per hour](docs/images/member.png)

![The phone app](docs/images/phone.png)

<details><summary>More screens</summary>

![What clinic staff see first: who is running out of time](docs/images/members.png)

![Start page](docs/images/landing.png)

</details>

**Do not enter real member data yet.** The open points are in [docs/security-checklist.md](docs/security-checklist.md). The rules, and what is not confirmed with the state, are in [docs/rules-nebraska.md](docs/rules-nebraska.md).

## What it does

- Members sign in with a phone number and a code. Everything they see is in English and Spanish
- Hours, income, school and volunteering, with every route to a qualifying month worked out per state
- Exemptions, asked by category only and never by diagnosis
- Reads payslip photos for the member to confirm; staff accept or return documents
- Explains a photographed state letter in plain words and starts the 30-day clock
- A PDF packet with summary and documents, and a record of what was sent and when
- Reminders by text, with STOP and START, and on the phone. The wording never mentions Medicaid
- The phone app logs hours without signal and sends them later, without doubles
- Staff: risk list, review queue, group reminders, notes, CSV, results report, access log
- Monthly plan for organizations through Stripe or a test mode. Members are never cut off

## What was hard

- **Rules as data.** A month can count through hours, pay, school or a mix, and some people are exempt. One rules file per state decides, and the screen names what is missing.
- **Hours without signal.** The phone app saves entries and sends them later. Each entry carries its own ID, so sending twice does not count twice.
- **Privacy in the wording.** Texts never mention Medicaid, exemptions are asked by category and not by diagnosis, and every staff look at a member record is logged.
- **Two languages.** English and Spanish sit side by side in the code, so neither falls behind.

## Try it

You need Docker. Copy `.env.example` to `.env`, fill in the first three values, then

```bash
docker compose up --build            # http://localhost:8082
docker compose run --rm seed         # demo accounts, for the one-click buttons
```

Open http://localhost:8082 and pick a demo account on the start page. Texts, emails and payments are simulated.

Or everything in one container, with data that starts fresh each time:

```bash
docker build -f demo/Dockerfile -t demo . && docker run --rm -p 8080:8080 demo
```

The same container can run as a public demo:

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/amitavrchy/medicaid-hours)

## How it fits together

```mermaid
flowchart LR
  P[Phone app<br>works without signal] --> A
  W[Website<br>members and staff] --> A[API<br>NestJS]
  A --> R[Rules per state<br>no database code]
  A --> O[Payslip and letter reading]
  A --> D[(PostgreSQL)]
  A --> S[(Encrypted files<br>disk or S3)]
```

| Folder | What | Built with |
|---|---|---|
| [backend](backend) | API on port 3002 | NestJS, Prisma, PostgreSQL |
| [frontend](frontend) | Website | React, Vite |
| [mobile](mobile) | Android and iPhone app | Flutter, Riverpod |
| [docs](docs) | Rules, with sources | |
| [demo](demo) | Everything in one container | nginx, PostgreSQL |

In the backend, `src/rules` holds the law and has no database code. `src/modules` holds this product's features. `src/platform` holds sign-in, encryption, files, messages, audit log and errors, and is shared with two sister projects, [Nebraska Property Tax Credit](https://github.com/amitavrchy/nebraska-property-tax-credit) and [Cattle Tag Records](https://github.com/amitavrchy/cattle-tag), so a fix there belongs in all three. In the website and phone app the shared part is the `kit` folder.

## Work on it

```bash
cd backend && npm ci && cp .env.example .env    # then fill in JWT_SECRET and DATA_KEY
npm run db:migrate && npm run db:seed && npm run start:dev
cd frontend && npm ci && npm run dev
cd mobile && flutter pub get && flutter run --dart-define=API_URL=http://10.0.2.2:3002
```

The backend needs PostgreSQL 16 or newer. `10.0.2.2` is this computer as seen from the Android emulator. A release build of the phone app needs an `https` address in `API_URL`.

### Tests

```bash
cd backend && npm test       # rules and API; needs an empty database, see test/env.js
cd frontend && npm test
cd mobile && flutter analyze && flutter test
cd mobile && flutter test integration_test    # on an emulator, with the API and demo data running
```

GitHub runs the first three, builds the Docker images and the Android app, and checks the demo container on every push ([ci.yml](.github/workflows/ci.yml)).

## Settings

The API checks its settings when it starts and stops with a clear message if one is wrong. [backend/.env.example](backend/.env.example) lists them all.

| Name | Meaning |
|---|---|
| `DATABASE_URL` | PostgreSQL address |
| `JWT_SECRET` | Signs sign-in tokens |
| `DATA_KEY` | Encrypts personal data and files. **If it is lost, they cannot be read again** |
| `CORS_ORIGINS` | Website addresses that may call the API. Not needed when both share one address |
| `PUBLIC_API_URL`, `PUBLIC_WEB_URL` | Used in links and emails |
| `FILE_DIR` | Where encrypted files are kept |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Optional. Keeps files in S3-compatible storage instead |
| `DEMO` | `true` opens the made-up accounts to every visitor. It refuses to start beside Stripe, Twilio or Resend keys |
| `JOBS_ENABLED` | Reminders and daily jobs |
| `TRUST_PROXY` | `true` only behind one reverse proxy |
| `TWILIO_*` | Text messages. Without them, texts are only recorded |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email. Without them, emails are only recorded |
| `PLAN_CENTS` | Monthly price for an organization. The default is a placeholder |
| `PAYMENTS` | `off`, `simulated` or `stripe`. Production refuses `simulated`, except with `DEMO=true` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Needed when `PAYMENTS=stripe` |

## API

All paths start with `/v1`. In development the full description is at http://localhost:3002/docs. There is also `/auth/*` and `/team`, plus `/health` and `/ready` without `/v1`.

| Area | Paths |
|---|---|
| Demo | `GET /demo`, `POST /demo` |
| Member sign-in | `/otp/request`, `/otp/verify` |
| Members | `/members`, `/members/:id`, `/members/me`, `/members.csv`, `/members/remind` |
| A member's record | `/members/:id/activities`, `/exemptions`, `/documents`, `/submissions`, `/messages`, `/notes` |
| Letters and rules | `/letters/explain`, `/rules` |
| Staff | `/review-queue`, `/reports/outcomes`, `/audit` |
| Billing | `/billing`, `/billing/checkout`, `/billing/portal`, `/billing/webhook` |
| Incoming texts | `/sms/inbound` (Twilio, signature checked) |

Roles: `MEMBER`, `STAFF`, `ORG_ADMIN`, `SYSTEM_ADMIN` (cannot open member records). Errors look like `{ "error": { "code", "message", "details", "requestId" } }`.

## Putting it online

1. Run the Docker images behind something that handles HTTPS, with `NODE_ENV=production`. The API then sends sign-in cookies over HTTPS only.
2. Behind a second proxy (a load balancer, for example), rate limits see the proxy's address. Set nginx's `real_ip` options for it in [frontend/nginx.conf](frontend/nginx.conf).
3. In Stripe, point a webhook at `/v1/billing/webhook` with `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated` and `customer.subscription.deleted`.
4. `scripts/backup.sh` saves the database and files, and `scripts/restore.sh` puts them back. Keep `DATA_KEY` somewhere else: without it a backup cannot be read.
5. For a public demo, use the container in [demo](demo). It takes no keys, holds only made-up people, and starts with fresh data each time.
6. To go back to an older version, start the older image. Migrations so far only add columns and tables, so older code keeps working.

## Known limits

- Nebraska DHHS details are not confirmed. The app cannot send anything to the state by itself.
- No HIPAA or outside security review yet.
- Only Nebraska is set up. The rules engine takes other states from one file.
- Spanish texts need a review by a native speaker.
- Reminders on the phone are scheduled by the phone itself. There is no push server.
- Stripe, Twilio and Resend were tested against stand-ins, not real accounts.
- Uploaded files are not scanned for viruses.
- No error tracking service. The About page explains what happens to data, but there is no legal privacy policy or terms.
- The phone app is signed with a test key and is not in any app store.
