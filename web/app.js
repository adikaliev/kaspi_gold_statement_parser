const fileInput = document.getElementById("pdf-file");
const parseButton = document.getElementById("parse-btn");
const downloadButton = document.getElementById("download-btn");
const statusEl = document.getElementById("status");
const rowCountEl = document.getElementById("row-count");
const previewHead = document.querySelector("#preview-table thead");
const previewBody = document.querySelector("#preview-table tbody");

const requiredHeaderInput = document.getElementById("required-header");
const minColsInput = document.getElementById("min-cols");
const minRowsInput = document.getElementById("min-rows");
const rowToleranceInput = document.getElementById("row-tolerance");
const columnGapInput = document.getElementById("column-gap");

const state = {
  headers: [],
  rows: [],
  fileName: "",
};

pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

parseButton.addEventListener("click", async () => {
  if (!fileInput.files || !fileInput.files[0]) {
    setStatus("Please choose a PDF file first.");
    return;
  }

  try {
    const file = fileInput.files[0];
    const buffer = await file.arrayBuffer();
    state.fileName = file.name.replace(/\.pdf$/i, "");

    setStatus("Parsing PDF, please wait...");
    parseButton.disabled = true;
    downloadButton.disabled = true;

    const options = getParseOptions();
    const result = await parsePdf(buffer, options);

    state.headers = result.headers;
    state.rows = result.rows;

    renderPreview(result.headers, result.rows);
    updateRowCount(result.rows.length);
    setStatus(
      result.rows.length
        ? "Parsing complete. Download the CSV below."
        : "No rows detected. Try adjusting the thresholds."
    );

    downloadButton.disabled = result.rows.length === 0;
  } catch (error) {
    console.error(error);
    setStatus("Parsing failed. Check the console for details.");
  } finally {
    parseButton.disabled = false;
  }
});

downloadButton.addEventListener("click", () => {
  if (!state.rows.length) {
    return;
  }
  const csv = toCsv(state.headers, state.rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${state.fileName || "kaspi"}_operations.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
});

function getParseOptions() {
  return {
    minCols: clampNumber(minColsInput.value, 1, 20),
    minRows: clampNumber(minRowsInput.value, 1, 2000),
    rowTolerance: clampNumber(rowToleranceInput.value, 1, 20),
    columnGap: clampNumber(columnGapInput.value, 1, 80),
    requiredHeader: parseRequiredHeader(requiredHeaderInput.value),
  };
}

function clampNumber(rawValue, min, max) {
  const value = Number.parseInt(rawValue, 10);
  if (Number.isNaN(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, value));
}

function parseRequiredHeader(raw) {
  if (!raw) {
    return [];
  }
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function setStatus(message) {
  statusEl.textContent = message;
}

function updateRowCount(count) {
  rowCountEl.textContent = count ? `${count} rows ready.` : "No rows yet.";
}

function renderPreview(headers, rows) {
  previewHead.innerHTML = "";
  previewBody.innerHTML = "";

  if (!headers.length) {
    return;
  }

  const headRow = document.createElement("tr");
  headers.forEach((header) => {
    const cell = document.createElement("th");
    cell.textContent = header;
    headRow.appendChild(cell);
  });
  previewHead.appendChild(headRow);

  rows.slice(0, 25).forEach((row) => {
    const rowEl = document.createElement("tr");
    row.forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value;
      rowEl.appendChild(cell);
    });
    previewBody.appendChild(rowEl);
  });
}

async function parsePdf(buffer, options) {
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  let canonicalHeader = null;
  let headers = [];
  const rows = [];

  for (let pageIndex = 1; pageIndex <= pdf.numPages; pageIndex += 1) {
    const page = await pdf.getPage(pageIndex);
    const textContent = await page.getTextContent({
      normalizeWhitespace: false,
      disableCombineTextItems: false,
    });
    const items = textContent.items
      .filter((item) => item.str && item.str.trim())
      .map((item) => ({
        text: item.str.trim(),
        x: item.transform[4],
        y: item.transform[5],
        width: item.width || 0,
      }));

    const grouped = groupRows(items, options.rowTolerance, options.columnGap);
    const tableRows = pickBestTable(grouped, options.minCols, options.minRows);
    if (!tableRows.length) {
      continue;
    }

    const normalizedRows = tableRows.map((row) => row.map(cleanCell));

    if (!canonicalHeader) {
      if (
        options.requiredHeader.length &&
        !headerMatchesRequired(normalizedRows[0], options.requiredHeader)
      ) {
        continue;
      }
      headers = normalizeHeader(["page", ...normalizedRows[0]]);
      canonicalHeader = headers.slice(1);

      const dataRows = normalizedRows.slice(1);
      appendRows(rows, dataRows, canonicalHeader, pageIndex);
    } else {
      const pageHeader = normalizedRows[0];
      const isHeaderMatch = headerMatchesRequired(pageHeader, canonicalHeader);
      const dataRows = isHeaderMatch ? normalizedRows.slice(1) : normalizedRows;
      appendRows(rows, dataRows, canonicalHeader, pageIndex);
    }
  }

  return { headers, rows };
}

function groupRows(items, tolerance, columnGap) {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];

  sorted.forEach((item) => {
    let row = rows.find((entry) => Math.abs(entry.y - item.y) <= tolerance);
    if (!row) {
      row = { y: item.y, items: [] };
      rows.push(row);
    }
    row.items.push(item);
  });

  return rows
    .map((row) => row.items.sort((a, b) => a.x - b.x))
    .map((rowItems) => splitIntoCells(rowItems, columnGap))
    .filter((row) => row.length > 0);
}

function splitIntoCells(items, columnGap) {
  const cells = [];
  let current = "";
  let prevEnd = null;

  items.forEach((item) => {
    const start = item.x;
    const end = item.x + item.width;

    if (prevEnd !== null && start - prevEnd > columnGap) {
      cells.push(current.trim());
      current = item.text;
    } else {
      current = current ? `${current} ${item.text}` : item.text;
    }

    prevEnd = end;
  });

  if (current) {
    cells.push(current.trim());
  }

  return cells;
}

function pickBestTable(rows, minCols, minRows) {
  let best = [];
  let current = [];

  rows.forEach((row) => {
    if (row.length >= minCols) {
      current.push(row);
    } else {
      if (current.length > best.length) {
        best = current;
      }
      current = [];
    }
  });

  if (current.length > best.length) {
    best = current;
  }

  return best.length >= minRows ? best : [];
}

function cleanCell(value) {
  return value ? value.replace(/\s+/g, " ").trim() : "";
}

function normalizeHeader(headers) {
  const normalized = [];
  const seen = {};

  headers.forEach((header, index) => {
    let name = header || `column_${index + 1}`;
    if (seen[name]) {
      seen[name] += 1;
      name = `${name}_${seen[name]}`;
    } else {
      seen[name] = 1;
    }
    normalized.push(name);
  });

  return normalized;
}

function normalizeLabel(label) {
  return (label || "").replace(/\s+/g, "").toLowerCase();
}

function headerMatchesRequired(header, required) {
  if (!required || !required.length) {
    return true;
  }

  const normalizedHeader = header.map(normalizeLabel);
  const normalizedRequired = required.map(normalizeLabel).filter(Boolean);

  if (!normalizedRequired.length) {
    return true;
  }

  if (normalizedHeader.length < normalizedRequired.length) {
    return false;
  }

  return normalizedHeader
    .slice(0, normalizedRequired.length)
    .every((value, index) => value === normalizedRequired[index]);
}

function appendRows(target, rows, header, pageNumber) {
  rows.forEach((row) => {
    const adjusted = row.length === header.length
      ? row
      : row.length < header.length
        ? [...row, ...Array(header.length - row.length).fill("")]
        : row.slice(0, header.length);

    target.push([String(pageNumber), ...adjusted]);
  });
}

function toCsv(headers, rows) {
  const lines = [];
  lines.push(headers.map(escapeCsv).join(","));
  rows.forEach((row) => {
    lines.push(row.map(escapeCsv).join(","));
  });
  return lines.join("\n");
}

function escapeCsv(value) {
  const safe = value == null ? "" : String(value);
  if (/[",\n]/.test(safe)) {
    return `"${safe.replace(/"/g, "\"\"")}"`;
  }
  return safe;
}
