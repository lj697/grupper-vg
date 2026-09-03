function splitClipboardRow(line) {
  if (line.includes("\t")) return line.split("\t").map((cell) => cell.trim());
  if (line.includes(";")) return line.split(";").map((cell) => cell.trim());
  return [line.trim()];
}

function isTeacherType(value) {
  return /^(lærer|laerer)$/i.test(String(value).trim());
}

function isStudentType(value) {
  return /^elev$/i.test(String(value).trim());
}

function cleanPersonName(name) {
  return String(name || "")
    .replace(/\s+/g, " ")
    .replace(/\s+Antal elever[\s\S]*$/i, "")
    .trim();
}

function nameParts(full) {
  return cleanPersonName(full).split(/\s+/).filter(Boolean);
}

function labelWithInitials(parts, extraCount) {
  if (!parts.length) return "";
  if (extraCount <= 0) return parts[0];
  const initials = parts.slice(1, 1 + extraCount).map((part) => `${part.charAt(0).toUpperCase()}.`);
  return [parts[0], ...initials].join(" ");
}

function shortDisplayNames(fullNames, existingDisplayNames) {
  const existingFirst = existingDisplayNames.map((name) => nameParts(name)[0]?.toLowerCase() || "");
  const incomingFirst = fullNames.map((name) => nameParts(name)[0]?.toLowerCase() || "");
  const taken = new Set(existingDisplayNames.map((name) => name.toLowerCase()));

  return fullNames.map((full, index) => {
    const parts = nameParts(full);
    if (!parts.length) return "";
    const firstLower = parts[0].toLowerCase();
    const sameIncoming = incomingFirst.filter((name) => name === firstLower).length;
    const sameExisting = existingFirst.filter((name) => name === firstLower).length;
    const maxK = Math.max(0, parts.length - 1);
    let extra = sameIncoming + sameExisting > 1 ? Math.min(1, maxK) : 0;

    while (extra <= maxK) {
      const label = labelWithInitials(parts, extra);
      if (!taken.has(label.toLowerCase())) {
        taken.add(label.toLowerCase());
        return label;
      }
      extra += 1;
    }

    const base = labelWithInitials(parts, maxK);
    let n = 2;
    while (taken.has(`${base} ${n}`.toLowerCase())) n += 1;
    const label = `${base} ${n}`;
    taken.add(label.toLowerCase());
    return label;
  });
}

function namesFromRows(rows) {
  if (!rows.length) return [];

  let typeCol = -1;
  let firstCol = -1;
  let lastCol = -1;
  let nameCol = -1;
  let start = 0;

  for (let i = 0; i < Math.min(rows.length, 20); i += 1) {
    const lower = rows[i].map((cell) => cell.toLowerCase());
    const typeIndex = lower.findIndex((cell) => cell === "type");
    const firstIndex = lower.findIndex((cell) => cell === "fornavn");
    const lastIndex = lower.findIndex((cell) => cell === "efternavn");
    const nameIndex = lower.findIndex((cell) => cell === "navn");
    if (typeIndex !== -1 && (firstIndex !== -1 || nameIndex !== -1)) {
      typeCol = typeIndex;
      firstCol = firstIndex;
      lastCol = lastIndex;
      nameCol = nameIndex;
      start = i + 1;
      break;
    }
  }

  if (typeCol === -1) {
    for (let i = 0; i < rows.length; i += 1) {
      const typeIndex = rows[i].findIndex((cell) => isStudentType(cell) || isTeacherType(cell));
      if (typeIndex === -1) continue;
      typeCol = typeIndex;
      firstCol = typeIndex + 2;
      lastCol = typeIndex + 3;
      start = i;
      break;
    }
  }

  if (typeCol === -1) return [];

  const names = [];
  for (let i = start; i < rows.length; i += 1) {
    const row = rows[i];
    const joined = row.join(" ");
    if (!joined.trim()) continue;
    if (/antal elever/i.test(joined) || /^holdet\b/i.test(joined)) continue;

    const type = row[typeCol] || "";
    if (isTeacherType(type)) continue;
    if (type && !isStudentType(type)) continue;

    let name = "";
    if (nameCol >= 0 && row[nameCol]) {
      name = row[nameCol];
    } else {
      const first = firstCol >= 0 ? row[firstCol] || "" : "";
      const last = lastCol >= 0 ? row[lastCol] || "" : "";
      name = [first, last].filter(Boolean).join(" ");
    }

    name = cleanPersonName(name);
    if (!name) continue;
    if (/^(foto|type|id|fornavn|efternavn|navn|studieretning)$/i.test(name)) continue;
    names.push(name);
  }
  return names;
}

function namesFromHtml(html) {
  if (!html || !/<table/i.test(html)) return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  const rows = [...doc.querySelectorAll("tr")].map((tr) =>
    [...tr.querySelectorAll("th,td")].map((cell) => cell.innerText.trim())
  );
  return namesFromRows(rows);
}

function namesFromDelimited(text) {
  const lines = String(text || "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/);
  const rows = lines.map(splitClipboardRow);
  const hasGrid = rows.some((row) => row.length > 1);
  if (!hasGrid) return [];
  return namesFromRows(rows);
}

function namesFromFlat(text) {
  const source = String(text || "");
  if (!/\bElev\s+\S+\s+\d+\s+/.test(source)) return [];
  return source
    .split(/\bElev\s+\S+\s+\d+\s+/)
    .slice(1)
    .map((chunk) => cleanPersonName(chunk.replace(/\s+Lærer\b[\s\S]*$/i, "")))
    .filter(Boolean);
}

function parseLectioList(text, html) {
  const fromHtml = namesFromHtml(html);
  if (fromHtml.length) return fromHtml;
  const fromGrid = namesFromDelimited(text);
  if (fromGrid.length) return fromGrid;
  return namesFromFlat(text);
}

function looksLikeLectioList(text) {
  const source = String(text || "");
  return (
    /\bElev\b/i.test(source) ||
    /\bFornavn\b/i.test(source) ||
    /\bLærer\b/i.test(source) ||
    /\bHoldet\b/i.test(source)
  );
}

async function readLectioClipboard() {
  if (navigator.clipboard?.read) {
    try {
      const items = await navigator.clipboard.read();
      let text = "";
      let html = "";
      for (const item of items) {
        if (item.types.includes("text/html")) {
          html = await (await item.getType("text/html")).text();
        }
        if (item.types.includes("text/plain")) {
          text = await (await item.getType("text/plain")).text();
        }
      }
      if (text || html) return { text, html };
    } catch {
      // Fall through to readText.
    }
  }

  if (navigator.clipboard?.readText) {
    const text = await navigator.clipboard.readText();
    return { text, html: "" };
  }

  throw new Error("CLIPBOARD_UNAVAILABLE");
}
