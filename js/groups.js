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

function pairKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function groupPairs(groups) {
  const pairs = new Set();
  for (const group of groups) {
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        pairs.add(pairKey(group[i].id, group[j].id));
      }
    }
  }
  return pairs;
}

function buildAvoidPairs(groups, subgroups) {
  if (!groups?.length) return new Set();
  const pairs = groupPairs(groups);
  for (const sub of subgroups) {
    if (subgroupPolicy(sub) !== "together") continue;
    for (let i = 0; i < sub.studentIds.length; i += 1) {
      for (let j = i + 1; j < sub.studentIds.length; j += 1) {
        pairs.delete(pairKey(sub.studentIds[i], sub.studentIds[j]));
      }
    }
  }
  return pairs;
}

function overlapCount(groups, avoidPairs) {
  if (!avoidPairs?.size) return 0;
  let count = 0;
  for (const group of groups) {
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        if (avoidPairs.has(pairKey(group[i].id, group[j].id))) count += 1;
      }
    }
  }
  return count;
}

function formerCount(group, studentId, avoidPairs) {
  if (!avoidPairs?.size) return 0;
  return group.filter((p) => avoidPairs.has(pairKey(p.id, studentId))).length;
}

function assignOnce(students, groupCount, cannot, subgroups, avoidPairs, cap) {
  const groups = Array.from({ length: groupCount }, () => []);
  const placed = new Set();

  const togetherSubs = subgroups
    .filter((sub) => subgroupPolicy(sub) === "together" && sub.studentIds.length)
    .sort((a, b) => b.studentIds.length - a.studentIds.length);

  for (const sub of togetherSubs) {
    const members = shuffle(students.filter((s) => sub.studentIds.includes(s.id) && !placed.has(s.id)));
    for (const member of members) {
      const idx = pickGroup(groups, member.id, cannot, (group) => {
        const fromSub = group.filter((p) => sub.studentIds.includes(p.id)).length;
        if (group.length >= cap) return 100000;
        if (fromSub > 0) return group.length - fromSub * 10;
        return 500 + group.length;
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
        const overflow = group.length >= cap ? 10000 : 0;
        return overflow + formerCount(group, member.id, avoidPairs) * 80 + fromSub * 100 + group.length * 10 + distance;
      });
      const chosen = idx === -1 ? smallestIndex(groups) : idx;
      groups[chosen].push(member);
      placed.add(member.id);
      cursor = (chosen + 1) % groupCount;
    }
  }

  const rest = shuffle(students.filter((s) => !placed.has(s.id)));
  for (const member of rest) {
    const idx = pickGroup(groups, member.id, cannot, (group) => {
      const overflow = group.length >= cap ? 10000 : 0;
      return overflow + formerCount(group, member.id, avoidPairs) * 80 + group.length;
    });
    groups[idx === -1 ? smallestIndex(groups) : idx].push(member);
  }

  balanceGroups(groups, cannot, subgroups, cap);
  return groups;
}

function togetherSubgroupsFor(studentId, subgroups) {
  return subgroups.filter(
    (sub) => subgroupPolicy(sub) === "together" && sub.studentIds.includes(studentId)
  );
}

function mayMoveForBalance(student, fromGroup, toGroup, subgroups, cap) {
  if (fromGroup.length > cap) return true;
  const together = togetherSubgroupsFor(student.id, subgroups);
  if (!together.length) return true;
  return together.every((sub) => {
    const fromCount = fromGroup.filter((p) => sub.studentIds.includes(p.id)).length;
    const toCount = toGroup.filter((p) => sub.studentIds.includes(p.id)).length;
    if (toCount > 0) return true;
    return fromCount <= 1;
  });
}

function balanceGroups(groups, cannot, subgroups, cap) {
  let moved = true;
  let guard = 0;
  while (moved && guard < 80) {
    moved = false;
    guard += 1;
    const lengths = groups.map((g) => g.length);
    const max = Math.max(...lengths);
    const min = Math.min(...lengths);
    if (max <= cap && max - min <= 1) break;

    const from = lengths.findIndex((len) => len === max);
    const to = lengths.findIndex((len) => len === min);
    if (to === from) break;
    const candidate = groups[from].find(
      (student) =>
        canJoin(groups[to], student.id, cannot) &&
        groups[to].length < cap &&
        mayMoveForBalance(student, groups[from], groups[to], subgroups, cap)
    );
    if (!candidate) continue;
    groups[from].splice(groups[from].indexOf(candidate), 1);
    groups[to].push(candidate);
    moved = true;
  }
}

function scoreGroups(groups, cannot, subgroups, avoidPairs, cap) {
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
  score += (Math.max(...lengths) - Math.min(...lengths)) * 25;
  if (cap) {
    for (const group of groups) {
      if (group.length > cap) score += (group.length - cap) * 800;
    }
  }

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

      const subMax = Math.max(...counts);
      const subMin = Math.min(...counts.filter((n) => n > 0).concat([subMax]));
      score += (subMax - subMin) * 15;
    }

    if (policy === "together") {
      const packCap = cap || Math.max(...lengths, 1);
      const occupied = counts.filter((n) => n > 0).length;
      const minNeeded = Math.max(1, Math.ceil(presentCount / packCap));
      const extraSplits = Math.max(0, occupied - minNeeded);
      score += extraSplits * 200;
      if (presentCount > 1) {
        score += counts.filter((n) => n === 1).length * 20;
      }
    }
  }

  if (avoidPairs?.size) {
    score += overlapCount(groups, avoidPairs) * 90;
  }

  return { score, warnings: unique(warnings) };
}

function unique(items) {
  return [...new Set(items)];
}

function formGroups({ students, absentIds, restrictions, subgroups, mode, value, avoidPairs }) {
  const present = students.filter((s) => !absentIds.includes(s.id));
  if (!present.length) {
    throw new Error("Der er ingen elever at danne grupper af. Fjern fravær, eller tilføj navne.");
  }

  const requested = Math.max(1, Math.floor(Number(value) || 1));
  let groupCount;
  let cap;
  if (mode === "size") {
    cap = requested;
    groupCount = Math.max(1, Math.min(present.length, Math.ceil(present.length / requested)));
  } else {
    groupCount = Math.max(1, Math.min(present.length, requested));
    cap = Math.ceil(present.length / groupCount);
  }

  const cannot = buildCannotMap(restrictions);
  const activeSubs = subgroups.map((sub) => ({
    ...sub,
    studentIds: sub.studentIds.filter((id) => present.some((s) => s.id === id)),
  }));

  let best = null;
  const attempts = avoidPairs?.size ? 700 : 350;
  for (let i = 0; i < attempts; i += 1) {
    const groups = assignOnce(present, groupCount, cannot, activeSubs, avoidPairs, cap);
    const ranked = scoreGroups(groups, cannot, activeSubs, avoidPairs, cap);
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
