# ADR-0008: Pure-Python `fpdf2` for Runtime Reports vs. Pandoc + Typst for SRS Documentation

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

AgriPulse generates PDF documents in two very different contexts:

1. **Runtime executive telemetry reports (`GET /api/v1/reports/export.pdf`):** Generated on demand inside the `backend/` FastAPI container (`python:3.12-slim`) and local `uv` developer environments on Windows/Linux/macOS.
2. **Formal engineering specification (`SRS.md` -> `SRS.pdf`):** IEEE 830 / ISO 29148 Software Requirements Specification authored once per elicitation/milestone with long multi-page requirement tables and publication typography.

## Decision

Separate runtime PDF generation from static engineering documentation tooling:

- **Runtime PDF exports -> `fpdf2` (`backend/app/services/analytics_service.py`):** Use pure-Python `fpdf2>=2.8.0` for executive summary PDFs (`AnalyticsService.build_pdf_report`) alongside stdlib `csv` exports (`build_csv_report`). Zero OS-level C/GTK/Cairo/Pango packages are needed in `backend/Dockerfile` or Windows development machines.
- **Formal SRS documentation -> Pandoc + Typst (`SRS.md`, `SRS.pdf`):** Author the specification in GitHub-flavored Markdown and compile via `pandoc/extra:latest` (`-t typst -s`) -> `ghcr.io/typst/typst:latest` (`typst compile`), configured with breakable Typst figure tables (`#show figure.where(kind: table): set block(breakable: true)`) so multi-page requirement tables split cleanly across pages without overlapping rows.

## Alternatives Considered

1. **WeasyPrint inside `backend/`:** Enables HTML/CSS PDF templates, but pulls heavy native GTK/Pango/Cairo/GDK-PixBuf libraries into `python:3.12-slim` and introduces recurring Windows DLL installation issues for local `uv` runs.
2. **Use `fpdf2` or ReportLab to author `SRS.pdf`:** Produces rigid low-level layouts for long prose specifications and bypasses the workspace `srs-pdf` tooling rule.

## Consequences

### Positive

- `backend/Dockerfile` remains lean (`python:3.12-slim` without graphical/C system packages), and backend PDF report tests run identically on Windows and Linux.
- Formal specification artifacts (`SRS.md` and `SRS.pdf`) maintain clean, reviewable Markdown diffs and crisp multi-page Typst pagination.

### Negative & Trade-offs

- Programmatic layout adjustments in `AnalyticsService.build_pdf_report` require `fpdf2` coordinates/cell sizing rather than HTML/CSS flexbox.
- Recompiling `SRS.pdf` from `SRS.md` requires Docker images (`pandoc/extra` and `ghcr.io/typst/typst`) or local `pandoc` + `typst` binaries.

## References

- [backend/pyproject.toml](../../backend/pyproject.toml)
- [backend/app/services/analytics_service.py](../../backend/app/services/analytics_service.py)
- [backend/tests/test_analytics.py](../../backend/tests/test_analytics.py)
- [SRS.md](../../SRS.md)
