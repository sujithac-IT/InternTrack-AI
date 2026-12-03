# Backend setup

1. Python 3.10+ recommended.
2. `python -m venv .venv`
3. Activate the environment.
4. `pip install -r requirements.txt`
5. Copy `.env.example` to `.env`. Set a strong `SECRET_KEY`.
6. Optional: add `ANTHROPIC_API_KEY` to enable genuine Claude rubric evaluation.
7. `uvicorn app:app --reload --port 8000`

API docs: http://localhost:8000/docs

Demo accounts (change passwords before any real use):
- Team Lead: lead@company.com / Demo@123
- Intern: intern@company.com / Demo@123

Only Intern and Team Lead accounts can sign in. Admin login is disabled; existing Admin records in an initialized database are preserved.

Claude evaluation validates structured JSON against the task criteria. Without a working Anthropic key, submissions are saved without an AI score. Source code is not executed; automated execution results are therefore reported as not run. Do not treat AI feedback as a substitute for a Team Lead review.
