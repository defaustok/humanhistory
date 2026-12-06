# HumanHistory

Every day an AI reads the world's public record and writes one short essay about that day: a page in the history of humanity, told by an outside observer.

- **Frontend:** Next.js 16 + GSAP: one page with the date, the essay, and an animated day dial. See [`web/README.md`](web/README.md).
- **Backend:** Go: ingestion, analysis, and Claude-written essays, scheduled with River on Postgres.
- **Hosting:** Railway.

Status: planning. See [`docs/PLAN.md`](docs/PLAN.md).

Secrets are never committed. Configuration lives in Railway variables, and `.env.example` lists the variable names.
