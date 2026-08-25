function shuffle(list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function subgroupPolicy(sub) {
  if (sub.policy === "spread" || sub.policy === "together" || sub.policy === "none") {
    return sub.policy;
  }
  return sub.spread ? "spread" : "none";
}

function buildCannotMap(restrictions) {
  const map = new Map();
  for (const pair of restrictions) {
    if (!map.has(pair.a)) map.set(pair.a, new Set());
    if (!map.has(pair.b)) map.set(pair.b, new Set());
    map.get(pair.a).add(pair.b);
    map.get(pair.b).add(pair.a);
  }
  return map;
}

function canJoin(group, studentId, cannot) {
  const blocked = cannot.get(studentId);
  if (!blocked) return true;
  return group.every((other) => !blocked.has(other.id));
}

function pickGroup(groups, studentId, cannot, preferFn) {
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < groups.length; i += 1) {
    if (!canJoin(groups[i], studentId, cannot)) continue;
    const score = preferFn(groups[i], i);
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

function smallestIndex(groups) {
  let best = 0;
  for (let i = 1; i < groups.length; i += 1) {
    if (groups[i].length < groups[best].length) best = i;
  }
  return best;
}

function assignOnce(students, groupCount, cannot, subgroups) {
  const groups = Array.from({ length: groupCount }, () => []);
  const placed = new Set();
  const cap = Math.ceil(students.length / groupCount);

  const togetherSubs = subgroups
    .filter((sub) => subgroupPolicy(sub) === "together" && sub.studentIds.length)
    .sort((a, b) => b.studentIds.length - a.studentIds.length);

  for (const sub of togetherSubs) {
    const members = shuffle(students.filter((s) => sub.studentIds.includes(s.id) && !placed.has(s.id)));
    for (const member of members) {
      const idx = pickGroup(groups, member.id, cannot, (group) => {
        const fromSub = group.filter((p) => sub.studentIds.includes(p.id)).length;
        const overflow = group.length >= cap ? 80 : 0;
        const unopened = fromSub === 0 ? 400 : 0;
        return overflow + unopened - fromSub * 12 + group.length;
      });
      const chosen = idx === -1 ? smallestIndex(groups) : idx;
      groups[chosen].push(member);
      placed.add(member.id);
    }
  }

  const spreadSubs = subgroups
    .filter((sub) => subgroupPolicy(sub) === "spread" && sub.studentIds.length)
    .sort((a, b) => b.studentIds.length - a.studentIds.length);

  for (const sub of spreadSubs) {
    const members = shuffle(students.filter((s) => sub.studentIds.includes(s.id) && !placed.has(s.id)));
    let cursor = Math.floor(Math.random() * groupCount);
    for (const member of members) {
      const idx = pickGroup(groups, member.id, cannot, (group, gi) => {
        const fromSub = group.filter((p) => sub.studentIds.includes(p.id)).length;
        const distance = (gi - cursor + groupCount) % groupCount;
        return fromSub * 100 + group.length * 10 + distance;
      });
      const chosen = idx === -1 ? smallestIndex(groups) : idx;
      groups[chosen].push(member);
      placed.add(member.id);
      cursor = (chosen + 1) % groupCount;
    }
  }

  const rest = shuffle(students.filter((s) => !placed.has(s.id)));
  for (const member of rest) {
    const idx = pickGroup(groups, member.id, cannot, (group) => group.length);
    groups[idx === -1 ? smallestIndex(groups) : idx].push(member);
  }

  balanceGroups(groups, cannot, subgroups);
  return groups;
}

function togetherSubgroupsFor(studentId, subgroups) {
  return subgroups.filter(
    (sub) => subgroupPolicy(sub) === "together" && sub.studentIds.includes(studentId)
  );
}

function mayMoveForBalance(student, fromGroup, toGroup, subgroups) {
  const together = togetherSubgroupsFor(student.id, subgroups);
  if (!together.length) return true;
  return together.every((sub) => {
    const fromCount = fromGroup.filter((p) => sub.studentIds.includes(p.id)).length;
    const toCount = toGroup.filter((p) => sub.studentIds.includes(p.id)).length;
    if (toCount > 0) return true;
    return fromCount <= 1;
  });
}

function balanceGroups(groups, cannot, subgroups) {
  let moved = true;
  let guard = 0;
  while (moved && guard < 40) {
    moved = false;
    guard += 1;
    const lengths = groups.map((g) => g.length);
    const max = Math.max(...lengths);
    const min = Math.min(...lengths);
    if (max - min <= 1) break;

    const from = lengths.indexOf(max);
    const to = lengths.indexOf(min);
    const candidate = groups[from].find(
      (student) =>
        canJoin(groups[to], student.id, cannot) &&
        mayMoveForBalance(student, groups[from], groups[to], subgroups)
    );
    if (!candidate) continue;
    groups[from].splice(groups[from].indexOf(candidate), 1);
    groups[to].push(candidate);
    moved = true;
  }
}

function scoreGroups(groups, cannot, subgroups) {
  let score = 0;
  const warnings = [];

  for (const group of groups) {
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        if (!canJoin([group[i]], group[j].id, cannot)) {
          score += 1000;
          warnings.push(`${group[i].name} og ${group[j].name} er sat sammen trods restriktion.`);
        }
      }
    }
  }

  const lengths = groups.map((g) => g.length);
  score += (Math.max(...lengths) - Math.min(...lengths)) * 8;

  for (const sub of subgroups) {
    const policy = subgroupPolicy(sub);
    if (policy === "none") continue;

    const counts = groups.map((g) => g.filter((p) => sub.studentIds.includes(p.id)).length);
    const presentCount = counts.reduce((sum, n) => sum + n, 0);
    if (!presentCount) continue;

    if (policy === "spread") {
      const uncovered = counts.filter((n) => n === 0).length;
      const unavoidable = Math.max(0, groups.length - presentCount);
      const extraUncovered = Math.max(0, uncovered - unavoidable);
      score += extraUncovered * 220;
      if (extraUncovered > 0) {
        warnings.push(`Ikke alle grupper fik nogen fra «${sub.name}».`);
      } else if (presentCount < groups.length) {
        warnings.push(
          `«${sub.name}» har ${presentCount} til stede, så ${groups.length - presentCount} grupper må stå uden.`
        );
      }

      const subMax = Math.max(...counts);
      const subMin = Math.min(...counts.filter((n) => n > 0).concat([subMax]));
      score += (subMax - subMin) * 15;
    }

    if (policy === "together") {
      const occupied = counts.filter((n) => n > 0).length;
      const cap = Math.max(...groups.map((g) => g.length), 1);
      const minNeeded = Math.max(1, Math.ceil(presentCount / cap));
      const extraSplits = Math.max(0, occupied - minNeeded);
      score += extraSplits * 200;
      if (extraSplits > 0) {
        warnings.push(
          `Eleverne i «${sub.name}» sidder i ${occupied} grupper. Helst ${minNeeded}, så de er mere samlet.`
        );
      }
      if (presentCount > 1) {
        score += counts.filter((n) => n === 1).length * 20;
      }
    }
  }

  return { score, warnings: unique(warnings) };
}

function unique(items) {
  return [...new Set(items)];
}

function formGroups({ students, absentIds, restrictions, subgroups, mode, value }) {
  const present = students.filter((s) => !absentIds.includes(s.id));
  if (!present.length) {
    throw new Error("Der er ingen elever at danne grupper af. Fjern fravær, eller tilføj navne.");
  }

  const requested = Math.max(1, Math.floor(Number(value) || 1));
  let groupCount;
  if (mode === "size") {
    groupCount = Math.max(1, Math.min(present.length, Math.ceil(present.length / requested)));
  } else {
    groupCount = Math.max(1, Math.min(present.length, requested));
  }

  const cannot = buildCannotMap(restrictions);
  const activeSubs = subgroups.map((sub) => ({
    ...sub,
    studentIds: sub.studentIds.filter((id) => present.some((s) => s.id === id)),
  }));

  let best = null;
  const attempts = 350;
  for (let i = 0; i < attempts; i += 1) {
    const groups = assignOnce(present, groupCount, cannot, activeSubs);
    const ranked = scoreGroups(groups, cannot, activeSubs);
    if (!best || ranked.score < best.score) {
      best = { groups, ...ranked };
    }
    if (best.score === 0) break;
  }

  return {
    groups: best.groups,
    warnings: best.warnings,
    presentCount: present.length,
    groupCount,
    sizes: best.groups.map((g) => g.length),
  };
}

function groupsToText(groups) {
  return groups
    .map((group, i) => {
      const names = group.map((p) => `- ${p.name}`).join("\n");
      return `Gruppe ${i + 1}\n${names}`;
    })
    .join("\n\n");
}
