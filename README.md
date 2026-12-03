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

## Prototype login accounts
All passwords: `Demo@123`
- Intern: `intern@company.com`
- Team Lead: `lead@company.com`
- Admin: `admin@company.com`

The app seeds sample users and tasks on first backend start. SQLite data is persisted in `backend/interntrack.db`.

## Enable actual AI evaluation
Copy `backend/.env.example` to `backend/.env`, set `ANTHROPIC_API_KEY` and optionally `AI_MODEL`, then restart backend. Without the key, a clearly labelled local keyword-evidence evaluator is used for UI/workflow testing. It is not a real AI model and does not execute code.

## Important prototype limitations
- The app demonstrates company-email/password login with seeded test accounts. To use your real company email, an Admin must create your account with that email and set your password. This prototype does not independently verify company-domain ownership or provide corporate SSO.
- Automated sandbox code execution, production-grade file storage, Google Skills API sync, streak/badge automation, full HR case-sheet PDF generation and production hardening are not implemented in this first working slice.
- Do not use prototype/demo scores for employment decisions. Add secure company SSO, invitation/reset flows, HTTPS, secret management, isolated code execution and a production database before company deployment.
