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
- Admin: admin@company.com / Demo@123
- Team Lead: lead@company.com / Demo@123
- Intern: intern@company.com / Demo@123

Without an Anthropic key, the app uses a clearly labelled keyword-based local demo evaluator. It is not an AI model and does not execute code. Do not use demo scores for employment decisions.
