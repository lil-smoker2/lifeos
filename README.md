<div align="center">

# LifeOS

### One calm, capable dashboard for the life you’re building.

Bring your tasks, schedule, money, learning, health, and goals together in one personal workspace—with an AI assistant to help you make sense of it all.

[![CI](https://github.com/lil-smoker2/lifeos/actions/workflows/ci.yml/badge.svg)](https://github.com/lil-smoker2/lifeos/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](apps/web)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688?logo=fastapi&logoColor=white)](apps/api)
[![Stars](https://img.shields.io/github/stars/lil-smoker2/lifeos?style=social)](https://github.com/lil-smoker2/lifeos/stargazers)

[**Explore LifeOS**](#what-you-can-do) · [**Get started**](#get-started) · [**Report a bug**](https://github.com/lil-smoker2/lifeos/issues)

<br />

![LifeOS personal dashboard](LifeOS%20Modern%20Personal%20Dashboard.png)

*Less app-hopping. More room to focus on what matters.*

</div>

---

## Why LifeOS?

Life gets easier to manage when the moving pieces live in one place. LifeOS is an open-source personal dashboard for keeping everyday plans visible—from the next task on your list to the bigger goals you’re working toward.

Use it as a web app or installable PWA, run it locally, and make it your own. The interface includes light and dark themes; the API is built with FastAPI, SQLite, and JWT-based authentication.

## What you can do

- **Plan your days** — organize tasks and events, and keep a study timetable in view.
- **Understand your money** — record income, expenses, and savings; organize spending with budget envelopes.
- **Build momentum** — track learning, health logs, and personal goals in one dashboard.
- **Get a helping hand** — ask the AI assistant questions about your LifeOS context. The app includes a rules-based default and supports configurable AI providers.
- **Automate small actions** — create rules for supported events such as completing a task or adding an expense.
- **Make it yours** — use the responsive web interface, switch themes, and install it as a PWA.

## A look inside

| Modern Personal Dashboard | Student Productivity Dashboard |
| --- | --- |
| ![LifeOS dashboard preview](LifeOS%20Modern%20Personal%20Dashboard.png) | ![LifeOS student dashboard preview](LifeOS%20Student%20Productivity%20Dashboard.png) |

## Get started

### Requirements

- Python 3.12+
- Node.js 20+ and npm

### Run locally

```bash
# Clone the project
git clone https://github.com/lil-smoker2/lifeos.git
cd lifeos

# Set up the API
python3 -m venv apps/api/.venv
source apps/api/.venv/bin/activate
pip install -r apps/api/requirements.txt

# Install frontend dependencies
cd apps/web
npm ci
cd ../..

# Start the API and web app
bash scripts/dev.sh
```

Open **http://localhost:5173**. The API docs are available at **http://localhost:8000/docs**.

> On Windows, activate the virtual environment with `apps\api\.venv\Scripts\activate` and run the API and frontend in separate terminals if needed.

## Configuration

The API reads settings from environment variables prefixed with `LIFEOS_` and from an optional `.env` file in `apps/api`. For production, configure a strong, private `LIFEOS_SECRET_KEY` and set `LIFEOS_ENVIRONMENT=production`. Never commit credentials or real user data.

The API uses SQLite by default. AI features use the rules-based provider unless configured otherwise; provider settings include `LIFEOS_AI_PROVIDER`, `LIFEOS_AI_API_KEY`, and `LIFEOS_AI_MODEL`.

## Run the checks

```bash
cd apps/api
python -m pytest

cd ../web
npm run lint
npm run build
```

## Built with

- **Web:** React 19, TypeScript, Vite, React Router, TanStack Query
- **API:** FastAPI, SQLAlchemy, Alembic, SQLite, JWT authentication
- **Installable app:** PWA support via `vite-plugin-pwa`

## Contributing

Ideas, bug reports, and pull requests are welcome. If LifeOS is useful to you, **a star helps other people discover the project**—thank you for checking it out! ⭐

1. Open an [issue](https://github.com/lil-smoker2/lifeos/issues) to report a bug or suggest an improvement.
2. For code changes, fork the repository and open a pull request with a clear description and tests where appropriate.

## License

LifeOS is released under the [MIT License](LICENSE).
