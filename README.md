# Kaspi Gold Statement Parser

Small utility that extracts the operations table from Kaspi Gold PDF statements into a pandas DataFrame. The resulting data can be saved as CSV, pickle, or Parquet so it can be processed further.

## Project Structure

- `app.py` - CLI script that parses a PDF with `pdfplumber` and saves the operations table via pandas.
- `requirements.txt` - Python dependencies.
- `statements/` - Sample statements such as `gold_statement_example.pdf` and generated CSV outputs.
- `Dockerfile` - Container definition for isolated execution.

## Prerequisites

- Python 3.11+ (for local runs) with an activated virtual environment, e.g. `.venv`.
- Docker (optional) if you prefer running in a container.

Install Python dependencies:

```bash
pip install -r requirements.txt
```

## Local Usage

```bash
python app.py --pdf statements/gold_statement_example.pdf --output statements/gold_statement_example.csv
```

Arguments:

- `--pdf` - Path to the PDF statement to parse.
- `--output` - Output file path (extension decides format: `.csv`, `.pkl`, `.pickle`, `.parquet`).
- `--min-cols` - Minimum number of columns required for a detected table to be considered valid.
- `--min-rows` - Minimum number of rows required for a detected table to be considered valid (default: 1).
- `--require-header` - Values that must appear (in order) on the first table's header (default: `Дата Сумма Операция Детали`). Pass `NONE` to disable this guard.

## Browser Usage (HTML/JS)

A lightweight browser parser lives in `web/` and produces a CSV without Python. It uses `pdf.js` from a CDN.

Steps:

1. Open `web/index.html` in a browser.
2. Select a PDF statement.
3. Adjust parsing settings if needed and click **Parse PDF**.
4. Download the CSV.

If the table is not detected, try tweaking **Row tolerance** and **Column gap** to better match the statement layout.

## GitHub Pages

The browser app is also available from the repo root (`index.html` plus `static/app.js` and `static/styles.css`) so GitHub Pages can serve it directly.

## Docker Usage

Build the image (from repo root):

```bash
docker build -t kaspi-parser .
```

Run on Windows CMD from the project directory:

```cmd
docker run --rm -v %cd%:/app kaspi-parser python app.py --pdf statements/gold_statement_example.pdf --output statements/gold_statement_example.pdf.csv
```

PowerShell/Linux/macOS:

```bash
docker run --rm -v "$PWD:/app" kaspi-parser python app.py --pdf statements/gold_statement_example.pdf --output statements/gold_statement_example.pdf.csv
```

Mounting the project folder (`-v`) lets the container read PDFs and write CSVs back to your host.

## Parsing New Files

Place the new PDF anywhere under the project (or adjust the mounted path) and point `--pdf` to it. Example:

```bash
python app.py --pdf statements/new_statement.pdf --output statements/new_statement.csv
```

Verify the file exists at the given path (relative to the container when using Docker) to avoid `FileNotFoundError`.

## Troubleshooting

- **Missing pdfplumber/pandas**: install via `pip install -r requirements.txt`.
- **Docker cannot reach apt repositories**: ensure the build environment has internet access; retry later or pre-build elsewhere.
- **No tables detected**: tweak `TABLE_SETTINGS` in `app.py` or lower `--min-cols` / `--min-rows`.
