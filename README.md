# InternTrack AI — Pixel Web Solutions Internship Workspace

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

Only Intern and Team Lead accounts can sign in. Admin access is disabled. Existing Admin user records are left in place in an already initialized database; a fresh seed creates only the Intern and Team Lead demo accounts. Team Leads can create interns directly from **My interns**; each new account is automatically assigned to the signed-in lead. They can then assign tasks from **Tasks & reviews**.

The app seeds sample users and tasks on first backend start. SQLite data is persisted in `backend/interntrack.db`.

## Enable actual AI evaluation
Set `GEMINI_API_KEY=your_key` in `backend/.env` (never in React, a `VITE_` variable, or a committed file), then restart the backend from `backend/` or use `start-interntrack.ps1`. The key is used only by the backend AI submission evaluator. The default model is `gemini-3.8-flash`; set `GEMINI_MODEL` only if you need to choose another supported model. Gemini responses are validated against a strict schema. Task briefs and submitted evidence are sent to Google only for this evaluation; weekly reports and Team Lead reviews remain in InternTrack. Google states that free-tier prompts and responses may be used to improve its products; use the free tier only if that handling is acceptable for this internship data. Submissions made before a key is configured remain saved without an AI score; after configuration, the intern can resubmit to request evaluation. The evaluation panel explains the server-side setup needed when the key is absent or rejected. Submitted code is not executed.

## Progress tracking and case sheets
- Interns submit weekly progress reports with accomplishments, learning, blockers and next goals. Those reports appear in the existing **Learning activities** section and in their Team Lead’s intern view.
- Task completion, weekly reporting streaks and milestone badges update from saved database activity. Team Leads can review the 90-day case sheet, including task history, submission completion percentages, AI and official scores, remarks, weekly reports and badges. Use **Print case sheet** to save or print a PDF through the browser.
- Case sheets support a Team Lead’s assessment; the app does not make an automatic hiring decision.

## Important prototype limitations
- The app demonstrates company-email/password login with seeded test accounts. Team Leads can provision Intern accounts, but there is no self-service password reset, invitation flow, domain verification or corporate SSO.
- Automated sandbox code execution, production-grade file storage and production hardening are not implemented. Submitted code is not executed.
- The visual refresh uses layered CSS perspective and cursor parallax. A rigged NOVA GLB model, animation state machine and scroll-driven 3D scene are not included yet.
- Do not use prototype/demo scores for employment decisions. Add secure company SSO, invitation/reset flows, HTTPS, secret management, isolated code execution and a production database before company deployment.

## Public demo deployment
The root `render.yaml` defines the React/Vite static site and FastAPI API as one Render Blueprint. To deploy it, open Render's Blueprint creation flow, connect this repository, and apply the Blueprint. Keep `GEMINI_API_KEY` blank if you only want to try login, task assignment, submissions and Team Lead reviews; AI evaluation will report that it is unavailable until you add your own key to the backend service's environment. Never put the key in a `VITE_` variable or commit it.

The demo uses the existing SQLite backend and the seeded accounts above. On Render's free web tier the API sleeps after 15 minutes idle and wakes on the next request; its local filesystem, including SQLite changes, is lost on restarts, redeploys and sleep. That makes it suitable for a short demo, not durable internship records. Keep the local `interntrack.db` private and do not upload it to the public repository.

