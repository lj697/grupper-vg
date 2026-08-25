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
          <span>${escapeHtml(s.name)}</span>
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
              Hold dem samlet — så vidt muligt i samme gruppe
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
      const items = group.map((p) => `<li>${escapeHtml(p.name)}</li>`).join("");
      return `<article class="group-card"><h3>Gruppe ${i + 1} · ${group.length}</h3><ol>${items}</ol></article>`;
    })
    .join("");

  const mode = result.mode === "size" ? `ca. ${result.value} pr. gruppe` : `${result.groupCount} grupper`;
  $("form-status").textContent = `${result.presentCount} elever fordelt i ${result.groupCount} grupper (${mode}).`;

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
  try {
    const result = formGroups({
      students: hold.students,
      absentIds: hold.lastAbsent,
      restrictions: hold.restrictions,
      subgroups: hold.subgroups,
      mode,
      value,
    });
    hold.lastResult = { ...result, mode, value };
    persist();
    renderResult(hold, { scroll: true });
    showFlash("Grupperne ligger øverst på siden.", "success");
  } catch (error) {
    showFlash(error.message, "error");
  }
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

$("add-students-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const hold = currentHold();
  if (!hold) return;
  const names = $("new-students")
    .value.split(/\r?\n/)
    .map((n) => n.trim())
    .filter(Boolean);
  if (!names.length) return;
  for (const name of names) {
    hold.students.push({ id: uid(), name });
  }
  $("new-students").value = "";
  persist();
  renderHold();
});

$("toggle-students").addEventListener("click", () => {
  state.studentsListOpen = !state.studentsListOpen;
  const hold = currentHold();
  if (hold) renderStudents(hold);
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
$("reshuffle-btn").addEventListener("click", runGrouping);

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

renderHome();
