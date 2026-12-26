# HIPAA and security review checklist

Status on December 26, 2026. **No real member data may go into this app until every line under "Before the first real member" is done.** This list was written by the developer. It does not replace a lawyer or an outside security review.

## What the app holds

Name, phone number (encrypted), date-based work and school records, income amounts, exemption categories, photos of payslips and letters (encrypted), staff notes (encrypted), and a record of who opened what. Knowing that someone is on Medicaid is itself sensitive.

It never asks for a Social Security number, a Medicaid ID, a diagnosis or immigration status. The PDF packet has a blank line for the case number, which the member writes by hand. A photo can still show any of these, so every file is treated as sensitive.

## Built and tested

| Area | What is in place |
|---|---|
| Access | Members see only their own records. Staff see only their organization. Platform admins cannot open member records. Tests cover each rule |
| Sign-in for staff | Hashed passwords, lock after 8 wrong tries, 15-minute access tokens, rotating refresh tokens that end the session if one is reused |
| Shared computers | The staff website signs out after 20 quiet minutes. The server ends an unused staff session after 12 hours |
| Sign-in for members | Six-digit codes that expire in 10 minutes, with limits on tries and requests. The answer is the same whether or not a number is enrolled |
| Encryption at rest | Phone numbers, notes, message texts, text read from documents, and files, with AES-256-GCM |
| File links | Signed, valid for 5 minutes, given only after an access check |
| Uploads | 10 MB limit; the file's bytes decide its type; only PDF, PNG and JPEG |
| Access log | Opening, listing, exporting and changing member records is logged, with no personal details in the log |
| Text messages | Never mention Medicaid, health or an exemption. STOP, START and HELP work |
| Logs | Request logs hold the route pattern, status and user id, and no names, numbers or bodies |
| Phone app | Sign-in tokens are kept in the phone's secure storage. Android backup of app data is off. Reminders on the lock screen use neutral words |

## Before the first real member

- [ ] A lawyer decides whether the company is a business associate of the clinics, or covered by other privacy laws. NGOs may fall under different rules than clinics.
- [ ] Business associate agreements with the hosting company, the text message company, the email company, file storage and error tracking. Do not send real data to any of them before that.
- [ ] A written risk assessment, a named security officer, staff training and an incident plan with notification deadlines.
- [ ] Privacy notice and terms, in English and Spanish. The SMS consent wording reviewed, and US carrier registration (A2P 10DLC) finished.
- [ ] Hosting with HTTPS, an encrypted database disk, a private network for the database, and production secrets kept in a secret manager.
- [ ] A plan for changing `DATA_KEY`. The app has one key and no rotation yet. If the key is lost, the encrypted data cannot be read.
- [ ] Automatic encrypted backups. The scripts for a backup by hand exist and a restore was tried with demo data, but nothing runs them on a schedule or encrypts the result.
- [ ] An outside penetration test and dependency scan, with findings fixed.
- [ ] Nebraska's rules confirmed with DHHS (see [rules-nebraska.md](rules-nebraska.md)).
- [ ] Spanish texts reviewed by a native speaker who knows Medicaid wording.

## Known gaps in the code

- No two-step sign-in for staff.
- No virus scan of uploads.
- Names, hours, income and exemption categories are in plain columns. They rely on disk encryption.
- Members cannot yet download or delete all their data by themselves.
- `DEMO=true` lets anyone in. It must stay off wherever real people are.
- The phone app keeps a copy for offline use. On a phone without a screen lock, someone holding the phone can read it.
- The access log can be changed by anyone with direct database access. Send a copy somewhere that cannot be edited.
