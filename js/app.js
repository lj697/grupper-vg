const state = {
  data: loadData(),
  holdId: null,
  studentsListOpen: false,
};

function $(id) {
  return document.getElementById(id);
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function currentHold() {
  return state.data.holds.find((h) => h.id === state.holdId) || null;
}

function persist() {
  saveData(state.data);
}

function showFlash(message, type = "success") {
  const el = $("flash");
  el.textContent = message;
  el.className = `alert ${type}`;
}

function clearFlash() {
  $("flash").className = "alert hidden";
  $("flash").textContent = "";
}

function studentName(hold, id) {
  return hold.students.find((s) => s.id === id)?.name || "Ukendt";
}

function renderHome() {
  $("view-home").classList.remove("hidden");
  $("view-hold").classList.add("hidden");
  const list = $("hold-list");
  if (!state.data.holds.length) {
    list.innerHTML = `<p class="empty-state">Ingen hold endnu. Opret det første ovenfor.</p>`;
    return;
  }
  list.innerHTML = state.data.holds
    .map((hold) => {
      const groupNote = hold.lastResult
        ? ` · ${hold.lastResult.groupCount} grupper klar`
        : "";
      return `
        <button type="button" class="hold-card" data-open-hold="${escapeHtml(hold.id)}">
          <strong>${escapeHtml(hold.name)}</strong>
          <span>${hold.students.length} elever${groupNote}</span>
        </button>`;
    })
    .join("");
}

function fillPersonSelects(hold) {
  const options = hold.students
    .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`)
    .join("");
  $("restriction-a").innerHTML = options;
  $("restriction-b").innerHTML = options;
  if (hold.students.length > 1) $("restriction-b").selectedIndex = 1;
}

function renderStudents(hold) {
  const list = $("student-list");
  const toggle = $("toggle-students");
  if (!hold.students.length) {
    toggle.classList.add("hidden");
    list.classList.add("hidden");
    list.innerHTML = "";
    return;
  }

  toggle.classList.remove("hidden");
  const count = hold.students.length;
  toggle.textContent = state.studentsListOpen
    ? `Skjul liste (${count} elever)`
    : `Vis liste (${count} elever)`;
  list.classList.toggle("hidden", !state.studentsListOpen);
  if (!state.studentsListOpen) return;

  list.innerHTML = hold.students
    .map(
      (s) => `
        <li class="person-row">
          <input type="text" class="student-name-input" data-rename-student="${escapeHtml(s.id)}" value="${escapeHtml(s.name)}" aria-label="Navn" />
          <button type="button" class="button danger tiny" data-remove-student="${escapeHtml(s.id)}">Fjern</button>
        </li>`
    )
    .join("");
}

function renderRestrictions(hold) {
  const list = $("restriction-list");
  if (!hold.restrictions.length) {
    list.innerHTML = `<li class="empty-state">Ingen restriktioner.</li>`;
    return;
  }
  list.innerHTML = hold.restrictions
    .map(
      (pair, index) => `
        <li class="chip">
          <span>${escapeHtml(studentName(hold, pair.a))} må ikke med ${escapeHtml(studentName(hold, pair.b))}</span>
          <button type="button" class="button ghost tiny" data-remove-restriction="${index}">Fjern</button>
        </li>`
    )
    .join("");
}

function renderSubgroups(hold) {
  const root = $("subgroup-list");
  if (!hold.subgroups.length) {
    root.innerHTML = `<p class="empty-state">Ingen undergrupper.</p>`;
    return;
  }
  root.innerHTML = hold.subgroups
    .map((sub) => {
      const policy = subgroupPolicy(sub);
      const chips = hold.students
        .map((s) => {
          const on = sub.studentIds.includes(s.id) ? "on" : "";
          return `<button type="button" class="sub-student ${on}" data-toggle-sub="${escapeHtml(sub.id)}" data-student="${escapeHtml(s.id)}">${escapeHtml(s.name)}</button>`;
        })
        .join("");
      return `
        <div class="sub-block">
          <div class="sub-head">
            <h3>${escapeHtml(sub.name)}</h3>
            <button type="button" class="button danger tiny" data-remove-subgroup="${escapeHtml(sub.id)}">Slet</button>
          </div>
          <fieldset class="policy-list">
            <legend>Når der dannes grupper</legend>
            <label>
              <input type="radio" name="policy-${escapeHtml(sub.id)}" data-policy="${escapeHtml(sub.id)}" value="none" ${policy === "none" ? "checked" : ""} />
              Ingen særlig regel
            </label>
            <label>
              <input type="radio" name="policy-${escapeHtml(sub.id)}" data-policy="${escapeHtml(sub.id)}" value="spread" ${policy === "spread" ? "checked" : ""} />
              Fordel på grupperne — helst mindst én i hver
            </label>
            <label>
              <input type="radio" name="policy-${escapeHtml(sub.id)}" data-policy="${escapeHtml(sub.id)}" value="together" ${policy === "together" ? "checked" : ""} />
              Hold dem samlet — i så få grupper som muligt, uden at overskride størrelsen
            </label>
          </fieldset>
          <div class="sub-students">${chips || "<span class='hint'>Tilføj elever først.</span>"}</div>
        </div>`;
    })
    .join("");
}

function renderAbsentees(hold) {
  const saved = new Set(hold.lastAbsent || []);
  if (!hold.students.length) {
    $("absent-list").innerHTML = `<p class="hint">Tilføj elever, før du kan markere fravær.</p>`;
    return;
  }
  $("absent-list").innerHTML = hold.students
    .map(
      (s) => `
        <label>
          <input type="checkbox" data-absent="${escapeHtml(s.id)}" ${saved.has(s.id) ? "checked" : ""} />
          ${escapeHtml(s.name)}
        </label>`
    )
    .join("");
}

function ensureSavedSets(hold) {
  if (!Array.isArray(hold.savedSets)) hold.savedSets = [];
  return hold.savedSets;
}

function formatSavedAt(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Ukendt dato";
  return date.toLocaleString("da-DK", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function renderSaved(hold) {
  const wrap = $("saved-wrap");
  const list = $("saved-list");
  const saved = ensureSavedSets(hold);
  if (!saved.length) {
    wrap.classList.add("hidden");
    list.innerHTML = "";
    return;
  }

  wrap.classList.remove("hidden");
  list.innerHTML = saved
    .map(
      (item) => `
        <li class="saved-row">
          <button type="button" class="saved-open" data-open-saved="${escapeHtml(item.id)}">
            <strong>${escapeHtml(formatSavedAt(item.savedAt))}</strong>
            <span>${item.groupCount} grupper · ${item.presentCount} elever</span>
          </button>
          <button type="button" class="button danger tiny" data-delete-saved="${escapeHtml(item.id)}">Slet</button>
        </li>`
    )
    .join("");
}

function saveCurrentGroups() {
  const hold = currentHold();
  if (!hold?.lastResult?.groups?.length) {
    showFlash("Der er ingen grupper at gemme. Dan grupper først.", "error");
    return;
  }
  ensureSavedSets(hold).unshift({
    id: uid(),
    savedAt: new Date().toISOString(),
    groups: JSON.parse(JSON.stringify(hold.lastResult.groups)),
    groupCount: hold.lastResult.groupCount,
    presentCount: hold.lastResult.presentCount,
    mode: hold.lastResult.mode,
    value: hold.lastResult.value,
  });
  persist();
  renderSaved(hold);
  showFlash("Grupperne er gemt.", "success");
}

function openSavedSet(id) {
  const hold = currentHold();
  if (!hold) return;
  const item = ensureSavedSets(hold).find((s) => s.id === id);
  if (!item) return;
  hold.lastResult = {
    groups: JSON.parse(JSON.stringify(item.groups)),
    warnings: [],
    presentCount: item.presentCount,
    groupCount: item.groupCount,
    mode: item.mode,
    value: item.value,
  };
  persist();
  renderResult(hold, { scroll: true });
  showFlash(`Viser grupper gemt ${formatSavedAt(item.savedAt)}.`, "success");
}

function deleteSavedSet(id) {
  const hold = currentHold();
  if (!hold) return;
  const item = ensureSavedSets(hold).find((s) => s.id === id);
  if (!item) return;
  if (!confirm(`Slet grupperne fra ${formatSavedAt(item.savedAt)}?`)) return;
  hold.savedSets = hold.savedSets.filter((s) => s.id !== id);
  persist();
  renderSaved(hold);
  showFlash("De gemte grupper er slettet.", "success");
}

function renderResult(hold, { scroll = false } = {}) {
  const wrap = $("result-wrap");
  const result = hold.lastResult;
  if (!result) {
    wrap.classList.add("hidden");
    return;
  }
  wrap.classList.remove("hidden");
  const warn = $("result-warnings");
  if (result.warnings?.length) {
    warn.classList.remove("hidden");
    warn.innerHTML = result.warnings.map((w) => escapeHtml(w)).join("<br>");
  } else {
    warn.classList.add("hidden");
    warn.textContent = "";
  }

  $("result-groups").innerHTML = result.groups
    .map((group, i) => {
      const items = group
        .map(
          (p) =>
            `<li draggable="true" data-student-id="${escapeHtml(p.id)}">${escapeHtml(p.name)}</li>`
        )
        .join("");
      return `<article class="group-card" data-group-index="${i}"><h3>Gruppe ${i + 1} · ${group.length}</h3><ol>${items}</ol></article>`;
    })
    .join("");

  const mode = result.mode === "size" ? `ca. ${result.value} pr. gruppe` : `${result.groupCount} grupper`;
  $("form-status").textContent = `${result.presentCount} elever fordelt i ${result.groupCount} grupper (${mode}).`;
  $("groups-ready-note").textContent = result.reshuffled
    ? "Nye grupper — så vidt muligt uden de samme makkere. Gem dem, hvis du vil bruge fordelingen igen."
    : "Grupperne er klar. Gem dem, hvis du vil bruge fordelingen igen.";

  if (scroll) {
    wrap.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function renderHold() {
  const hold = currentHold();
  if (!hold) {
    renderHome();
    return;
  }
  $("view-home").classList.add("hidden");
  $("view-hold").classList.remove("hidden");
  $("hold-name-input").value = hold.name;
  fillPersonSelects(hold);
  renderStudents(hold);
  renderRestrictions(hold);
  renderSubgroups(hold);
  renderAbsentees(hold);
  renderResult(hold);
  renderSaved(hold);
}

function openHold(id) {
  state.holdId = id;
  state.studentsListOpen = false;
  clearFlash();
  renderHold();
}

function selectedAbsentIds() {
  return [...document.querySelectorAll("[data-absent]:checked")].map((el) => el.dataset.absent);
}

function runGrouping() {
  const hold = currentHold();
  if (!hold) return;
  const mode = document.querySelector('input[name="split-mode"]:checked').value;
  const value = Number($("split-value").value);
  hold.lastAbsent = selectedAbsentIds();
  const sameType =
    hold.lastResult?.groups?.length &&
    hold.lastResult.mode === mode &&
    Number(hold.lastResult.value) === value;
  const avoidPairs = sameType ? buildAvoidPairs(hold.lastResult.groups, hold.subgroups) : null;
  try {
    const result = formGroups({
      students: hold.students,
      absentIds: hold.lastAbsent,
      restrictions: hold.restrictions,
      subgroups: hold.subgroups,
      mode,
      value,
      avoidPairs,
    });
    hold.lastResult = { ...result, mode, value, reshuffled: sameType };
    persist();
    renderResult(hold, { scroll: true });
  } catch (error) {
    showFlash(error.message, "error");
  }
}

function moveStudent(studentId, fromIndex, toIndex) {
  const hold = currentHold();
  if (!hold?.lastResult?.groups || fromIndex === toIndex) return;
  const groups = hold.lastResult.groups;
  const from = groups[fromIndex];
  const to = groups[toIndex];
  if (!from || !to) return;
  const idx = from.findIndex((p) => p.id === studentId);
  if (idx === -1) return;
  const [student] = from.splice(idx, 1);
  to.push(student);
  hold.lastResult.sizes = groups.map((g) => g.length);
  hold.lastResult.warnings = scoreGroups(
    groups,
    buildCannotMap(hold.restrictions),
    hold.subgroups
  ).warnings;
  persist();
  renderResult(hold);
}

$("new-hold-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("new-hold-name").value.trim();
  if (!name) return;
  const hold = {
    id: uid(),
    name,
    students: [],
    restrictions: [],
    subgroups: [],
    lastAbsent: [],
    lastResult: null,
    savedSets: [],
  };
  state.data.holds.push(hold);
  persist();
  $("new-hold-name").value = "";
  openHold(hold.id);
});

$("hold-list").addEventListener("click", (event) => {
  const btn = event.target.closest("[data-open-hold]");
  if (btn) openHold(btn.dataset.openHold);
});

$("back-home-btn").addEventListener("click", () => {
  state.holdId = null;
  clearFlash();
  renderHome();
});

$("hold-name-input").addEventListener("change", () => {
  const hold = currentHold();
  if (!hold) return;
  hold.name = $("hold-name-input").value.trim() || hold.name;
  persist();
});

$("delete-hold-btn").addEventListener("click", () => {
  const hold = currentHold();
  if (!hold) return;
  if (!confirm(`Slet holdet «${hold.name}»?`)) return;
  state.data.holds = state.data.holds.filter((h) => h.id !== hold.id);
  persist();
  state.holdId = null;
  showFlash("Holdet er slettet.", "success");
  renderHome();
});

function addStudentsToHold(hold, names) {
  const incoming = [];
  const seenIncoming = new Set();
  let skipped = 0;
  const existingKeys = new Set(
    hold.students.map((s) => (s.fullName || s.name).toLowerCase())
  );

  for (const raw of names) {
    const fullName = cleanPersonName(raw);
    if (!fullName) continue;
    const key = fullName.toLowerCase();
    if (existingKeys.has(key) || seenIncoming.has(key)) {
      skipped += 1;
      continue;
    }
    seenIncoming.add(key);
    incoming.push(fullName);
  }

  const displays = shortDisplayNames(
    incoming,
    hold.students.map((s) => s.name)
  );
  for (let i = 0; i < incoming.length; i += 1) {
    hold.students.push({
      id: uid(),
      name: displays[i],
      fullName: incoming[i],
    });
  }
  return { added: incoming.length, skipped };
}

function renameStudent(id, nextName) {
  const hold = currentHold();
  if (!hold) return;
  const student = hold.students.find((s) => s.id === id);
  const name = nextName.trim();
  if (!student || !name || student.name === name) return;
  student.name = name;
  if (hold.lastResult?.groups) {
    for (const group of hold.lastResult.groups) {
      for (const person of group) {
        if (person.id === student.id) person.name = name;
      }
    }
  }
  persist();
  fillPersonSelects(hold);
  renderRestrictions(hold);
  renderSubgroups(hold);
  renderAbsentees(hold);
  renderResult(hold);
}

function namesFromTypedInput(raw) {
  if (looksLikeLectioList(raw)) {
    return parseLectioList(raw);
  }
  return raw
    .split(/\r?\n/)
    .map((n) => n.trim())
    .filter(Boolean);
}

function importParsedStudents(names, sourceLabel) {
  const hold = currentHold();
  if (!hold) return;
  if (!names.length) {
    showFlash("Fandt ingen elever i Lectio-listen. Lærere springes over.", "error");
    return;
  }
  const { added, skipped } = addStudentsToHold(hold, names);
  persist();
  $("new-students").value = "";
  renderHold();
  const extra = skipped ? ` ${skipped} fandtes allerede.` : "";
  showFlash(`${sourceLabel}: ${added} elever tilføjet.${extra}`, "success");
}

async function importFromClipboard() {
  try {
    const { text, html } = await readLectioClipboard();
    const names = parseLectioList(text, html);
    importParsedStudents(names, "Import fra udklipsholder");
  } catch {
    $("new-students").focus();
    showFlash(
      "Browseren gav ikke adgang til udklipsholderen. Sæt listen ind i feltet med Ctrl+V og tryk Tilføj.",
      "error"
    );
  }
}

$("add-students-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const hold = currentHold();
  if (!hold) return;
  const raw = $("new-students").value;
  const names = namesFromTypedInput(raw);
  if (!names.length) {
    if (looksLikeLectioList(raw)) {
      showFlash("Fandt ingen elever i Lectio-listen. Lærere springes over.", "error");
    }
    return;
  }
  importParsedStudents(names, looksLikeLectioList(raw) ? "Lectio-import" : "Tilføjet");
});

$("import-clipboard-btn").addEventListener("click", importFromClipboard);

$("new-students").addEventListener("paste", (event) => {
  const html = event.clipboardData?.getData("text/html") || "";
  const text = event.clipboardData?.getData("text/plain") || "";
  if (!looksLikeLectioList(text) && !looksLikeLectioList(html)) return;
  const names = parseLectioList(text, html);
  if (!names.length) return;
  event.preventDefault();
  importParsedStudents(names, "Import fra udklipsholder");
});

$("toggle-students").addEventListener("click", () => {
  state.studentsListOpen = !state.studentsListOpen;
  const hold = currentHold();
  if (hold) renderStudents(hold);
});

$("student-list").addEventListener("change", (event) => {
  const input = event.target.closest("[data-rename-student]");
  if (!input) return;
  renameStudent(input.dataset.renameStudent, input.value);
  if (!input.value.trim()) {
    const hold = currentHold();
    const student = hold?.students.find((s) => s.id === input.dataset.renameStudent);
    if (student) input.value = student.name;
  }
});

$("student-list").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  const input = event.target.closest("[data-rename-student]");
  if (!input) return;
  event.preventDefault();
  input.blur();
});

$("student-list").addEventListener("click", (event) => {
  const btn = event.target.closest("[data-remove-student]");
  if (!btn) return;
  const hold = currentHold();
  const id = btn.dataset.removeStudent;
  hold.students = hold.students.filter((s) => s.id !== id);
  hold.restrictions = hold.restrictions.filter((p) => p.a !== id && p.b !== id);
  for (const sub of hold.subgroups) {
    sub.studentIds = sub.studentIds.filter((sid) => sid !== id);
  }
  hold.lastAbsent = (hold.lastAbsent || []).filter((sid) => sid !== id);
  persist();
  renderHold();
});

$("restriction-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const hold = currentHold();
  if (!hold) return;
  const a = $("restriction-a").value;
  const b = $("restriction-b").value;
  if (!a || !b || a === b) {
    showFlash("Vælg to forskellige personer.", "error");
    return;
  }
  const exists = hold.restrictions.some(
    (p) => (p.a === a && p.b === b) || (p.a === b && p.b === a)
  );
  if (exists) {
    showFlash("Restriktionen findes allerede.", "error");
    return;
  }
  hold.restrictions.push({ a, b });
  persist();
  renderRestrictions(hold);
  showFlash("Restriktion tilføjet.", "success");
});

$("restriction-list").addEventListener("click", (event) => {
  const btn = event.target.closest("[data-remove-restriction]");
  if (!btn) return;
  const hold = currentHold();
  hold.restrictions.splice(Number(btn.dataset.removeRestriction), 1);
  persist();
  renderRestrictions(hold);
});

$("subgroup-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const hold = currentHold();
  if (!hold) return;
  const name = $("new-subgroup-name").value.trim();
  if (!name) return;
  hold.subgroups.push({
    id: uid(),
    name,
    studentIds: [],
    policy: "none",
  });
  $("new-subgroup-name").value = "";
  persist();
  renderSubgroups(hold);
});

$("subgroup-list").addEventListener("click", (event) => {
  const hold = currentHold();
  if (!hold) return;
  const remove = event.target.closest("[data-remove-subgroup]");
  if (remove) {
    hold.subgroups = hold.subgroups.filter((s) => s.id !== remove.dataset.removeSubgroup);
    persist();
    renderHold();
    return;
  }
  const toggle = event.target.closest("[data-toggle-sub]");
  if (!toggle) return;
  const sub = hold.subgroups.find((s) => s.id === toggle.dataset.toggleSub);
  const sid = toggle.dataset.student;
  if (sub.studentIds.includes(sid)) {
    sub.studentIds = sub.studentIds.filter((id) => id !== sid);
  } else {
    sub.studentIds.push(sid);
  }
  persist();
  renderSubgroups(hold);
  renderResult(hold);
});

$("subgroup-list").addEventListener("change", (event) => {
  const box = event.target.closest("[data-policy]");
  if (!box) return;
  const hold = currentHold();
  const sub = hold.subgroups.find((s) => s.id === box.dataset.policy);
  if (!sub) return;
  sub.policy = box.value;
  persist();
});

document.querySelectorAll('input[name="split-mode"]').forEach((radio) => {
  radio.addEventListener("change", () => {
    const mode = document.querySelector('input[name="split-mode"]:checked').value;
    $("split-value-label").textContent = mode === "size" ? "Elever pr. gruppe" : "Antal grupper";
  });
});

$("form-groups-btn").addEventListener("click", runGrouping);

$("save-groups-btn").addEventListener("click", saveCurrentGroups);

$("saved-list").addEventListener("click", (event) => {
  const openBtn = event.target.closest("[data-open-saved]");
  if (openBtn) {
    openSavedSet(openBtn.dataset.openSaved);
    return;
  }
  const deleteBtn = event.target.closest("[data-delete-saved]");
  if (deleteBtn) deleteSavedSet(deleteBtn.dataset.deleteSaved);
});

$("copy-btn").addEventListener("click", async () => {
  const hold = currentHold();
  if (!hold?.lastResult) return;
  const text = `${hold.name}\n\n${groupsToText(hold.lastResult.groups)}`;
  try {
    await navigator.clipboard.writeText(text);
    showFlash("Grupperne er kopieret.", "success");
  } catch {
    showFlash("Kunne ikke kopiere. Markér teksten manuelt efter print.", "error");
  }
});

$("print-btn").addEventListener("click", () => window.print());

$("export-btn").addEventListener("click", () => {
  exportData(state.data);
  showFlash("Arkivet er gemt som JSON-fil.", "success");
});

$("import-input").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  if (state.data.holds.length && !confirm("Import overskriver de hold, der ligger i denne browser. Fortsæt?")) {
    return;
  }
  try {
    state.data = await importDataFromFile(file);
    state.holdId = null;
    showFlash("Hold er importeret.", "success");
    renderHome();
  } catch (error) {
    showFlash(error.message || "Kunne ikke læse filen.", "error");
  }
});

$("absent-list").addEventListener("change", () => {
  const hold = currentHold();
  if (!hold) return;
  hold.lastAbsent = selectedAbsentIds();
  persist();
});

const groupGrid = $("result-groups");
groupGrid.addEventListener("dragstart", (event) => {
  const item = event.target.closest("li[data-student-id]");
  if (!item) return;
  const card = item.closest("[data-group-index]");
  item.classList.add("dragging");
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", item.dataset.studentId);
  event.dataTransfer.setData("text/from-group", card.dataset.groupIndex);
});

groupGrid.addEventListener("dragend", (event) => {
  event.target.closest("li")?.classList.remove("dragging");
  groupGrid.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
});

groupGrid.addEventListener("dragover", (event) => {
  const card = event.target.closest(".group-card");
  if (!card) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  card.classList.add("drag-over");
});

groupGrid.addEventListener("dragleave", (event) => {
  const card = event.target.closest(".group-card");
  if (!card) return;
  if (card.contains(event.relatedTarget)) return;
  card.classList.remove("drag-over");
});

groupGrid.addEventListener("drop", (event) => {
  const card = event.target.closest(".group-card");
  if (!card) return;
  event.preventDefault();
  card.classList.remove("drag-over");
  const studentId = event.dataTransfer.getData("text/plain");
  const fromIndex = Number(event.dataTransfer.getData("text/from-group"));
  const toIndex = Number(card.dataset.groupIndex);
  if (!studentId || Number.isNaN(fromIndex) || Number.isNaN(toIndex)) return;
  moveStudent(studentId, fromIndex, toIndex);
});

renderHome();
