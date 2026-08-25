const STORAGE_KEY = "grupper-vg-data";

function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function emptyData() {
  return { version: 1, holds: [] };
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyData();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.holds)) return emptyData();
    return parsed;
  } catch {
    return emptyData();
  }
}

function saveData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function exportData(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "grupper-vg.json";
  a.click();
  URL.revokeObjectURL(url);
}

async function importDataFromFile(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (!parsed || !Array.isArray(parsed.holds)) {
    throw new Error("Filen indeholder ikke et gyldigt hold-arkiv.");
  }
  saveData(parsed);
  return parsed;
}
