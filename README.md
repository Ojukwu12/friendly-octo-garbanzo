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
1. Create a new Railway project and add a **PostgreSQL** service.
2. Deploy this repository as a Python web service.
3. Link the PostgreSQL service so `DATABASE_URL` is injected automatically.
4. *(Recommended)* Set environment variables:
   - `JWT_SECRET` (any long random string)
   - `ADMIN_USERNAME` (default: `admin`)
   - `ADMIN_PASSWORD` (optional—if omitted, complete the one-time Setup screen on first visit)
   - `CORS_ALLOWED_ORIGINS` (optional comma-separated exact origins for a separate trusted frontend, e.g. `https://inventory.example.com`)
5. Open your Railway HTTPS URL on your phone, sign in, and tap **Settings → Enable on This Device** for Web Push alerts.
6. For automatic updates, connect the Railway service to this repository's `main` branch and enable automatic deployments. If a pushed commit does not appear in Railway's deployment list, deploy the latest commit from the Railway service.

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
