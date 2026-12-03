# InternTrack AI — Working Full-stack Prototype

## Requirements
- Python 3.10+
- Node.js 18+

## Start backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env   # Windows CMD; on macOS/Linux use: cp .env.example .env
uvicorn app:app --reload --port 8000
```

## Start frontend (new terminal)
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173

On Windows, you can start the backend and frontend together from the repository root with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\start-interntrack.ps1
```

The launcher creates a local backend environment and development secret if needed, waits for the API health check, then starts the frontend. Keep that terminal open while using the app. The backend API log is written to `backend/logs/` if startup fails. Use `Ctrl+C` in the terminal to stop the frontend; the launcher also stops the backend process it started.

## Prototype login accounts
All passwords: `Demo@123`
- Intern: `intern@company.com`
- Team Lead: `lead@company.com`

Only Intern and Team Lead accounts can sign in. Admin access is disabled. Existing Admin user records are left in place in an already initialized database; a fresh seed creates only the Intern and Team Lead demo accounts.

The app seeds sample users and tasks on first backend start. SQLite data is persisted in `backend/interntrack.db`.

## Enable actual AI evaluation
Copy `backend/.env.example` to `backend/.env`, set `ANTHROPIC_API_KEY` and optionally `AI_MODEL`, then restart backend. Claude responses are validated against a strict schema. Without a working key, submissions are saved without an AI score; there is no keyword-based score fallback. Submitted code is not executed.

## Important prototype limitations
- The app demonstrates company-email/password login with seeded test accounts. It has no self-service account creation or password reset; provision Intern and Team Lead records through a trusted setup process before using company accounts. This prototype does not independently verify company-domain ownership or provide corporate SSO.
- Automated sandbox code execution, production-grade file storage, Google Skills API sync, streak/badge automation, case-sheet PDF generation and production hardening are not implemented in this first working slice.
- The visual refresh uses layered CSS perspective and cursor parallax. A rigged NOVA GLB model, animation state machine and scroll-driven 3D scene are not included yet.
- Do not use prototype/demo scores for employment decisions. Add secure company SSO, invitation/reset flows, HTTPS, secret management, isolated code execution and a production database before company deployment.
