# WoodStock Inventory

Fast, lightweight, mobile-first PWA inventory tracker built with **FastAPI**, **PostgreSQL**, and **Web Push** notifications for a wood & hardware merchant.

## Features
- **Pre-seeded wood catalog:** MDF (`14mm`, `8mm`, `2mm`), Blockboard (`14mm`), HDF (`14mm`, `7mm`, `2mm`), UV (`14mm`), Marine (`14mm`), Bintangore (`13mm`, `7mm`, `3mm`, `1.8mm`).
- **Extensible:** Add new categories anytime (e.g., Nails, Wood Paint, Gum) with custom units (`sheets`, `kg`, `litres`, `tins`, `pcs`).
- **Stock updates:** Adjust by `+/-` amount, with optional notes and full movement history.
- **Super Admin security:** No public signup; stateless JWT stored in an `HttpOnly` cookie with login rate-limiting.
- **Web Push notifications:** Individual toggles for **Low Stock**, **Stock Updates**, and **Daily Summary** (`Africa/Lagos`).
- **Interactive guided tour:** A first-login spotlight walkthrough that opens real inventory, history, and settings screens, with safe previews and replay from Settings.

## Deploy to Railway
1. Create a new Railway project and add two **PostgreSQL** services, one for each office.
2. Deploy this repository as a Python web service.
3. Link the existing inventory database as `DATABASE_URL` (Awka) and add a reference to the second database as `ONITSHA_DATABASE_URL` (Onitsha). The URLs must point to separate databases.
4. *(Recommended)* Set environment variables:
   - `JWT_SECRET` (any long random string)
   - `ADMIN_USERNAME` (default: `admin`)
   - `ADMIN_PASSWORD` (optional—if omitted, complete the one-time Setup screen on first visit)
   - `CORS_ALLOWED_ORIGINS` (optional comma-separated exact origins for a separate trusted frontend, e.g. `https://inventory.example.com`)
5. Open your Railway HTTPS URL on your phone, sign in, and tap **Settings → Enable on This Device** for Web Push alerts.
6. For automatic updates, connect the Railway service to this repository's `main` branch and enable automatic deployments. If a pushed commit does not appear in Railway's deployment list, deploy the latest commit from the Railway service.

After signing in, select Awka or Onitsha. The current `DATABASE_URL` and its inventory remain assigned to Awka; Onitsha is initialized with the same catalog structure but independent stock, movement history, subscriptions, and notification settings. Switching offices does not copy or merge inventory.

## Stock Confirmation and Audit History
- A stock reduction of **40% or more** of the item's current quantity requires the login password again.
- The fourth distinct item reduced in one login session also requires password confirmation. A successful confirmation resets the distinct-item count; logging out and back in starts a new count.
- Each office has a separate stock audit history. Open **Settings → View Stock Audit** on a desktop and re-enter the login password. The table includes recorded stock snapshots, notes, timestamps, and the admin username. Existing movement records are backfilled at startup where still present; older movements already erased by item deletion cannot be recovered.

## Protecting Railway Database Data
Configure each database separately: Awka's `DATABASE_URL` and Onitsha's `ONITSHA_DATABASE_URL` are different PostgreSQL services, and enabling backups on one does not protect the other.

### Scheduled volume backups
For **each** Railway PostgreSQL service:
1. Open the service in your Railway project and select **Backups**.
2. Enable the schedules you want. Railway currently retains **daily** backups for 6 days, **weekly** backups for 1 month, and **monthly** backups for 3 months. You can also create a manual backup from this tab.
3. Check that backups appear in the list after the schedule runs.

To restore one, choose its date in **Backups** and select **Restore**. Railway stages a new volume; review the staged change and deploy it to apply. Restoring is limited to the same project and environment, and removes newer backups. A volume backup does not protect against deleting the volume or project.

### Point-in-Time Recovery (PITR)
For **each** production database, open **Backups → Enable PITR** and confirm. Railway configures WAL archiving and redeploys the database service. Wait until archiving is healthy and the first base backup completes before relying on the restore window; it starts only after PITR is enabled and initialized.

To recover to a particular moment, select the timestamp in **Backups** and choose **Restore to this moment**. Railway creates a new, neighboring PostgreSQL service and leaves the original running. Verify the restored data first; only then update the app's corresponding database reference if you intend to cut over. PITR's restore window is roughly four weeks according to Railway's current guide.

### Offsite logical dumps
Keep a separate `pg_dump` copy outside the Railway project/account. This is the backup layer intended to survive losing a Railway project or volume. For a manual dump, connect to **each** PostgreSQL service separately with the Railway CLI tunnel and use `pg_dump --format=custom --no-owner`; securely store the output and protect database credentials. For scheduled copies, Railway documents running a cron service that dumps each database and uploads the files to independent object storage. Do not rely on a bucket that would be deleted together with the production project.

At least periodically restore a dump or Railway backup into a separate test database, then verify inventory, movements, and audit history. A backup that has not been restored is unverified.

See Railway's current [Postgres backup and restore guide](https://railway.com/guides/postgres-backups-restores) for the exact UI, CLI, PITR, `pg_dump`, and scheduled offsite setup steps and limitations.

Browser API requests with an `Origin` header are accepted only from the app's own origin or an origin listed in `CORS_ALLOWED_ORIGINS`. The inventory and push APIs still require an authenticated admin session; CORS and origin checks are browser protections, not a substitute for authentication, since non-browser clients can forge request headers. Unknown pages display a branded recovery page and return the user to the home page after a short delay; API errors remain JSON.

## Local Development
```bash
python -m venv .venv
.venv/Scripts/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

## Run Tests
```bash
pytest
```
