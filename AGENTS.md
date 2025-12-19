# Agents Guide

This project is usually manipulated by automation agents inside the Codex CLI. Follow these guidelines when extending or running the parser:

1. **Environment**
   - Keep the repo root as the working directory; statements live under `statements/`.
   - Respect `.venv` for local Python work. Do not reinstall Python globally.

2. **Dependencies**
   - Python packages are pinned via `requirements.txt`. When adding libraries, update the file and mention them in the README.
   - `pdfplumber` depends on system libraries inside Docker; keep the `Dockerfile` in sync with any new requirements.

3. **Scripts**
   - `app.py` is the single entry point. Expose new functionality via CLI flags instead of separate scripts unless unavoidable.
   - Add descriptive comments only for non-obvious logic (e.g., table extraction heuristics).

4. **Testing / Verification**
   - Prefer lightweight checks (e.g., running `python app.py --pdf statements/gold_statement_example.pdf --output /tmp/out.csv`).
   - When Docker is required, reuse the existing image name `kaspi-parser`.

5. **Documentation**
   - Update `README.md` whenever you change inputs, outputs, or runtime instructions.
   - Document new automation procedures here so future agents keep context.
