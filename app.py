"""
Utility to parse the operations table from the Kaspi Gold statement PDF and load it
into a pandas DataFrame.

Example:
    python app.py --pdf statements/gold_statement_example.pdf --output statements/gold_statement.csv

Dependencies:
    - pandas
    - pdfplumber
"""

from __future__ import annotations

import argparse
import re
from pathlib import Path
from typing import List, Sequence

import pandas as pd

try:
    import pdfplumber
except ImportError as exc:  # pragma: no cover - clearly actionable failure for the user
    raise SystemExit(
        "pdfplumber is required for this script. Install with `pip install pdfplumber`."
    ) from exc


# Tweaked parameters that work well with banking statements generated as PDFs.
TABLE_SETTINGS = {
    "vertical_strategy": "lines",
    "horizontal_strategy": "lines",
    "intersection_y_tolerance": 5,
    "snap_tolerance": 6,
}

DEFAULT_REQUIRED_HEADER = ("Дата", "Сумма", "Операция", "Детали")


def clean_cell(value: str | None) -> str:
    """Collapse whitespace in a PDF cell and replace None with an empty string."""
    if value is None:
        return ""
    collapsed = re.sub(r"\s+", " ", value.replace("\n", " ").strip())
    return collapsed


def normalize_header(headers: Sequence[str]) -> List[str]:
    """Make sure header labels are unique and non-empty."""
    normalized: List[str] = []
    seen: dict[str, int] = {}

    for idx, header in enumerate(headers, start=1):
        name = header or f"column_{idx}"
        if name in seen:
            seen[name] += 1
            name = f"{name}_{seen[name]}"
        else:
            seen[name] = 1
        normalized.append(name)
    return normalized


def _normalize_label(label: str) -> str:
    """Utility: lowercase and strip whitespace for header comparisons."""
    return re.sub(r"\s+", "", (label or "").strip().lower())


def header_matches_required(
    header: Sequence[str], required: Sequence[str] | None
) -> bool:
    """Return True if the detected header satisfies the required header constraint."""
    if not required:
        return True

    normalized_header = [_normalize_label(col) for col in header]
    normalized_required = [_normalize_label(col) for col in required if col]

    if not normalized_required:
        return True
    if len(normalized_header) < len(normalized_required):
        return False
    return normalized_header[: len(normalized_required)] == normalized_required


def rows_to_dataframe(
    rows: Sequence[Sequence[str]], expected_header: Sequence[str] | None = None
) -> tuple[pd.DataFrame, List[str]]:
    """Convert a raw pdfplumber table (list of lists) to a DataFrame."""
    normalized_rows = [
        [clean_cell(cell) for cell in row]
        for row in rows
        if row and any(clean_cell(cell) for cell in row)
    ]

    if not normalized_rows:
        fallback_header = list(expected_header) if expected_header else []
        return pd.DataFrame(columns=fallback_header), fallback_header

    header = normalize_header(normalized_rows[0])
    data_rows = normalized_rows[1:]

    header_to_use = header
    if expected_header:
        expected_header_list = list(expected_header)
        if header != expected_header_list:
            header_to_use = expected_header_list
            data_rows = normalized_rows  # treat entire table as data (header missing)
        else:
            header_to_use = header

    if not data_rows:
        return pd.DataFrame(columns=header_to_use), header_to_use

    trimmed_rows = []
    for row in data_rows:
        if len(row) < len(header_to_use):
            padded = row + [""] * (len(header_to_use) - len(row))
            trimmed_rows.append(padded)
        elif len(row) > len(header_to_use):
            trimmed_rows.append(row[: len(header_to_use)])
        else:
            trimmed_rows.append(row)
    return pd.DataFrame(trimmed_rows, columns=header_to_use), header_to_use


def parse_statement(
    pdf_path: Path,
    min_cols: int = 4,
    min_rows: int = 3,
    required_first_header: Sequence[str] | None = DEFAULT_REQUIRED_HEADER,
) -> pd.DataFrame:
    """Parse the first qualifying table from the supplied statement into a DataFrame."""
    if not pdf_path.exists():
        raise FileNotFoundError(f"Statement not found: {pdf_path}")

    tables: List[pd.DataFrame] = []
    canonical_header: List[str] | None = None
    with pdfplumber.open(pdf_path) as pdf:
        for page_number, page in enumerate(pdf.pages, start=1):
            extracted = page.extract_tables(table_settings=TABLE_SETTINGS)
            for table_index, raw_table in enumerate(extracted):
                df, header_used = rows_to_dataframe(raw_table, expected_header=canonical_header)
                is_first_table = canonical_header is None

                if is_first_table and not header_matches_required(
                    header_used, required_first_header
                ):
                    continue

                if df.empty or df.shape[0] < min_rows or df.shape[1] < min_cols:
                    continue
                if is_first_table and header_used:
                    canonical_header = header_used
                df.insert(0, "page", page_number)
                tables.append(df)

    if not tables:
        raise ValueError(
            "No table was detected. Try tweaking TABLE_SETTINGS or lower the min_cols/min_rows thresholds."
        )

    combined = pd.concat(tables, ignore_index=True)
    return combined


def save_dataframe(df: pd.DataFrame, output_path: Path) -> None:
    """Persist the DataFrame using the format implied by the output file suffix."""
    output_path.parent.mkdir(parents=True, exist_ok=True)

    suffix = output_path.suffix.lower()
    if suffix == ".csv":
        df.to_csv(output_path, index=False)
    elif suffix in {".pkl", ".pickle"}:
        df.to_pickle(output_path)
    elif suffix in {".parquet"}:
        df.to_parquet(output_path, index=False)
    else:
        raise ValueError(
            f"Unsupported output format '{suffix}'. Use .csv, .pkl/.pickle, or .parquet."
        )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Parse the operations table from a Kaspi Gold statement PDF."
    )
    parser.add_argument(
        "--pdf",
        type=Path,
        default=Path("statements/gold_statement_example.pdf"),
        help="Path to the PDF statement to parse.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("statements/gold_statement.csv"),
        help="Where to store the resulting DataFrame. The extension determines the format.",
    )
    parser.add_argument(
        "--min-cols",
        type=int,
        default=4,
        help="Minimum number of columns required for a detected table to be considered valid.",
    )
    parser.add_argument(
        "--min-rows",
        type=int,
        default=1,
        help="Minimum number of rows required for a detected table to be considered valid.",
    )
    parser.add_argument(
        "--require-header",
        nargs="+",
        default=list(DEFAULT_REQUIRED_HEADER),
        help=(
            "Header labels that must be present (in order) on the first detected table. "
            "Use 'NONE' to disable the check."
        ),
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    required_header = args.require_header
    if required_header and len(required_header) == 1 and required_header[0].upper() == "NONE":
        required_header = None
    df = parse_statement(
        args.pdf,
        min_cols=args.min_cols,
        min_rows=args.min_rows,
        required_first_header=list(required_header) if required_header else None,
    )
    save_dataframe(df, args.output)
    print(f"Parsed {len(df)} rows from {args.pdf} -> {args.output}")


if __name__ == "__main__":
    main()
