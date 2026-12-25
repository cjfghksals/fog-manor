// 규칙. 화면·통신과 무관 (test/rules.mjs 가 이 파일만 읽어 시험)
// 자리는 항상 4개. 사람이 모자라면 컴퓨터가 앉는다.
const SEATS = 4, START = 5, TOP = 10, CHAPTERS = 6, GOAL_PT = 4, POOL = 8;
const GOALS = ['culprit', 'seeker', 'agitator', 'guardian', 'thief', 'avenger', 'martyr', 'novelist', 'shadow', 'swindler', 'penitent', 'informant', 'lover', 'accomplice', 'undercover', 'gambler', 'echo', 'loner'];
const AIMED = ['avenger', 'lover', 'accomplice'];                     // 대상이 있는 목표
// 장소마다 선택지 4개. e 증거, f 공포, loot 훔치기, spy 한 사람의 진짜 행동, pry 한 사람의 목표가 아닌 것 하나, frame 한 사람 의심 +2, clear 내 의심 -2
const PLACES = ['study', 'dining', 'greenhouse', 'cellar', 'hall', 'parlor', 'bedroom', 'music', 'chapel', 'attic', 'kitchen', 'yard'];
const FX = {
  study: [{ e: 1 }, { e: -1, f: 1 }, { loot: 1 }, { spy: 1 }],
  dining: [{ e: 1 }, { e: -1, f: -1 }, { loot: 1 }, { f: 1 }],
  greenhouse: [{ e: 2 }, { e: -1 }, { frame: 1, f: 1 }, { f: -1 }],
  cellar: [{ e: 2, f: 1 }, { e: -1 }, { loot: 1 }, { spy: 1 }],
  hall: [{ f: -2 }, { e: 1 }, { e: -1, f: 1 }, { frame: 1 }],
  parlor: [{ e: 1, f: -1 }, { e: -1, f: 1 }, { loot: 1 }, { frame: 1 }],
  bedroom: [{ pry: 1 }, { e: -1 }, { loot: 1 }, { clear: 1 }],
  music: [{ f: -1 }, { f: 1 }, { e: 1 }, { spy: 1 }],
  chapel: [{ pry: 1 }, { f: -2 }, { e: -1 }, { frame: 1, f: 1 }],
  attic: [{ e: 1 }, { loot: 1 }, { spy: 1 }, { f: 1 }],
  kitchen: [{ e: 1 }, { e: -1 }, { f: -1 }, { clear: 1 }],
  yard: [{ e: 2, f: 1 }, { e: -1, f: -1 }, { spy: 1 }, { frame: 1 }]
};
// 도구: 시작할 때 OFFER 개 중 TAKE 개를 몰래 고르고, 차례마다 하나까지 쓴다. 쓰인 도구는 공개되지만 누가 썼는지는 숨긴다.
const OFFER = 5, TAKE = 3;
const TOOLS = {
  dagger: { f: 2 }, acid: { e: -2 }, poison: { e: -1, f: 1 }, gloves: { hide: 1 }, forgery: { frame: 1 }, lockpick: { loot: 1 },
  lens: { e: 2 }, camera: { spy: 1 }, scope: { pry: 1 }, cross: { f: -2 }, papers: { clear: 1 }, whistle: { e: 1, f: -1 }
};
const LIMIT = { intro: 90000, turn: 75000, reveal: 75000, final: 180000 };      // 단계별 제한 시간
const rnd = n => { const r = new Uint32Array(1); crypto.getRandomValues(r); return r[0] % n };
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1);[a[i], a[j]] = [a[j], a[i]] } return a };
const others = i => [0, 1, 2, 3].filter(x => x !== i);
const needsTarget = x => !!(x.spy || x.frame || x.pry);
const tally = list => [0, 1, 2, 3].map(k => list.filter(x => x === k).length);
const isSeat = x => Number.isInteger(x) && x >= 0 && x < SEATS;
const uses = (route, k) => route.filter(p => FX[p].some(x => x[k])).length;

function begin(S, now) {
  while (S.seats.length < SEATS) S.seats.push({ id: null, bot: true, name: '', score: 0 });
  const pool = ['culprit', ...shuffle(GOALS.slice(1)).slice(0, POOL - 1)], goals = shuffle(pool.slice(0, SEATS)), bad = goals.indexOf('culprit');
  let route; do route = shuffle(PLACES).slice(0, CHAPTERS); while (uses(route, 'loot') < 3 || uses(route, 'frame') < 2 || uses(route, 'spy') + uses(route, 'pry') < 2);
  Object.assign(S, {
    phase: 'intro', ch: 0, route, E: START, F: START, goals, pool: shuffle(pool), look: shuffle([0, 1, 2, 3]), first: rnd(4),
    target: goals.map((g, i) => g === 'accomplice' ? bad : AIMED.includes(g) ? others(i)[rnd(3)] : null), offer: goals.map(() => shuffle(Object.keys(TOOLS)).slice(0, OFFER)), tools: [[], [], [], []], loot: [0, 0, 0, 0], sus: [0, 0, 0, 0],
    acts: [], hist: [], done: [null, null, null, null], result: null
  });
  step(S, now);
}
function step(S, now) { S.step = (S.step || 0) + 1; S.began = now }
const turnSeat = S => (S.first + S.ch + S.acts.length) % SEATS;
const timed = S => !!LIMIT[S.phase] && S.seats.filter(p => !p.bot).length > 1;   // 사람이 혼자면 시간을 재지 않는다
// 지금 답을 기다리는 자리
function waiting(S) {
  if (S.phase === 'turn') return [turnSeat(S)];
  return LIMIT[S.phase] ? [0, 1, 2, 3].filter(i => S.done[i] === null) : [];
}

// 모든 입력은 여기로. 거절하면 이유를 돌려주고 상태는 그대로.
function apply(S, seat, m, now) {
  if (!m || m.step !== S.step || !waiting(S).includes(seat)) return 'late';
  if (S.phase === 'turn') {
    const { c, t = null, claim, use = null, ut = null } = m, aimed = (x, to) => needsTarget(x) ? isSeat(to) && to !== seat : to === null;
    if (!isSeat(c) || !isSeat(claim)) return 'bad';
    if (!aimed(FX[S.route[S.ch]][c], t) || (use === null ? ut !== null : !S.tools[seat].includes(use) || !aimed(TOOLS[use], ut))) return 'bad';
    if (use) S.tools[seat] = S.tools[seat].filter(k => k !== use);
    S.acts.push({ seat, c, t, claim, use, ut });
    if (S.acts.length === SEATS) resolve(S);
    step(S, now); return null;
  }
  if (S.phase === 'intro') {
    if (!Array.isArray(m.tools) || m.tools.length !== TAKE || new Set(m.tools).size !== TAKE || !m.tools.every(k => S.offer[seat].includes(k))) return 'bad';
    S.tools[seat] = [...m.tools]; S.done[seat] = true;
  }
  else if (S.phase === 'reveal') { if (!isSeat(m.t) || m.t === seat) return 'bad'; S.done[seat] = m.t }
  else {
    const g = m.guess, o = others(seat);
    if (!Array.isArray(g) || g.length !== SEATS || g[seat] !== null || !o.every(i => S.pool.includes(g[i])) || new Set(o.map(i => g[i])).size !== 3) return 'bad';
    S.done[seat] = [...g];
  }
  if (S.done.includes(null)) return null;
  if (S.phase === 'final') finish(S);
  else {
    if (S.phase === 'reveal') {
      const v = tally(S.done); v.forEach((n, i) => S.sus[i] += n);
      Object.assign(S.hist[S.ch], { votes: v, voted: S.done }); S.ch++;
    }
    S.phase = S.ch < CHAPTERS ? 'turn' : 'final'; S.acts = [];
  }
  if (S.phase !== 'end') S.done = [null, null, null, null];
  step(S, now); return null;
}
function resolve(S) {
  const fx = FX[S.route[S.ch]], e0 = S.E, f0 = S.F, framed = [], cleared = [], thieves = S.acts.filter(a => fx[a.c].loot);
  // 한 사람이 이번 장에 일으킨 일들: 행동 하나와 도구 하나
  const parts = S.acts.flatMap(a => [{ a, x: fx[a.c], to: a.t }, ...(a.use ? [{ a, x: TOOLS[a.use], to: a.ut, tool: true }] : [])]);
  let e = 0, f = 0;
  for (const { a, x, to, tool } of parts) {
    e += x.e || 0; f += x.f || 0;
    if (x.clear) { S.sus[a.seat] = Math.max(0, S.sus[a.seat] - 2); cleared.push(a.seat) }
    if (x.pry) { const no = S.pool.filter(g => g !== S.goals[to] && g !== S.goals[a.seat]); (a.clues ||= []).push({ seat: to, not: no[rnd(no.length)] }) }
    if (tool && x.loot) S.loot[a.seat]++;                              // 만능열쇠는 남과 부딪히지 않는다
  }
  for (const { x, to } of parts) if (x.frame) { S.sus[to] += 2; framed.push(to) }
  if (thieves.length === 1) S.loot[thieves[0].seat]++;                 // 둘 이상이 같은 물건을 노리면 아무도 못 가진다
  const lim = v => Math.max(0, Math.min(TOP, v)); S.E = lim(S.E + e); S.F = lim(S.F + f);
  S.hist.push({ acts: S.acts, e: S.E - e0, f: S.F - f0, framed: framed.sort(), cleared: cleared.sort(), used: S.acts.map(a => a.use).filter(Boolean).sort(), votes: null });
  S.phase = 'reveal'; S.done = [null, null, null, null];
}
function goalMet(S, i, arrested) {
  const top = Math.max(...S.sus), low = Math.min(...S.sus), hot = j => top > 0 && S.sus[j] === top, mid = v => v >= 3 && v <= 7, T = S.target[i];
  const mine = S.hist.map(h => [h.acts.find(a => a.seat === i), h.acts]), lied = mine.filter(([a]) => a.claim !== a.c).length;
  const same = mine.filter(([a, all]) => all.some(b => b !== a && b.c === a.c)).length, bad = S.goals.indexOf('culprit');
  switch (S.goals[i]) {
    case 'culprit': return S.E <= 5 && arrested !== i;
    case 'seeker': return S.E >= 7;
    case 'agitator': return S.F >= 10;
    case 'guardian': return S.F <= 2;
    case 'thief': return S.loot[i] >= 3;
    case 'avenger': return S.sus.every((x, j) => j === T || S.sus[T] - x >= 3);
    case 'martyr': return arrested === i;
    case 'novelist': return mid(S.E) && mid(S.F);
    case 'shadow': return S.sus[i] === low;
    case 'swindler': return lied >= 4 && !hot(i);
    case 'penitent': return lied === 0 && S.E >= 7;
    case 'informant': return others(i).filter(j => S.done[i][j] === S.goals[j]).length >= 2;
    case 'lover': return S.sus[T] < S.sus[i] && arrested !== T;
    case 'accomplice': return arrested !== bad && S.E <= 3;
    case 'undercover': return arrested === bad;
    case 'gambler': return Math.abs(S.E - S.F) >= 7;
    case 'echo': return same >= 5;
    case 'loner': return CHAPTERS - same >= 4;
  }
}
// 마지막 추리: 진범이라고 적힌 표가 2표 이상이고 가장 많은 한 사람이 체포된다
function finish(S) {
  const v = tally(S.done.map(g => g.indexOf('culprit'))), top = Math.max(...v);
  const arrested = top >= 2 && v.filter(n => n === top).length === 1 ? v.indexOf(top) : null;
  const met = S.goals.map((_, i) => goalMet(S, i, arrested));
  const hits = S.done.map((g, i) => others(i).filter(j => g[j] === S.goals[j]).length);
  const pts = met.map((m, i) => (m ? GOAL_PT : 0) + hits[i]), best = Math.max(...pts);
  S.seats.forEach((p, i) => p.score += pts[i]);
  S.result = { arrested, met, hits, pts, winners: pts.map((p, i) => p === best ? i : -1).filter(i => i >= 0) };
  S.phase = 'end';
}
// 장 기록에서 확실한 거짓말 수: 주장한 사람이 실제보다 많은 만큼
const liesIn = h => h.counts.reduce((s, n, c) => s + Math.max(0, h.claims.filter(x => x.claim === c).length - n), 0);

// 한 사람에게 보여 줄 상태. 남의 목표·진짜 행동·투표는 끝날 때까지 넣지 않는다.
function viewFor(S, me, online, now) {
  const end = S.phase === 'end', play = S.phase !== 'lobby';
  const v = {
    v: S.v, phase: S.phase, me, step: S.step || 0, left: timed(S) ? S.began + LIMIT[S.phase] - now : null,
    seats: S.seats.map((p, i) => ({ name: p.name, bot: !!p.bot, score: p.score, online: online[i], look: play ? S.look[i] : null, sus: play ? S.sus[i] : 0 }))
  };
  if (!play) return v;
  Object.assign(v, {
    ch: S.ch, route: S.route.slice(0, S.ch + 1), E: S.E, F: S.F, wait: waiting(S), goal: S.goals[me], target: S.target[me], loot: S.loot[me], pool: S.pool, tools: S.phase === 'intro' && !S.done[me] ? S.offer[me] : S.tools[me], real: S.goals[me] === 'informant' ? S.pool.filter(g => S.goals.includes(g)) : null,
    did: S.acts.filter(a => a.seat === me).map(a => a.c)[0] ?? null, said: S.acts.map(a => ({ seat: a.seat, claim: a.claim })),
    hist: S.hist.map((h, k) => {
      const mine = h.acts.find(a => a.seat === me), watched = [FX[S.route[k]][mine.c].spy && mine.t, mine.use && TOOLS[mine.use].spy && mine.ut].filter(isSeat).map(i => h.acts.find(a => a.seat === i));
      return {
        counts: tally(h.acts.map(a => a.c)), claims: h.acts.map(a => ({ seat: a.seat, claim: a.claim })), e: h.e, f: h.f, framed: h.framed, cleared: h.cleared, used: h.used, votes: h.votes,
        mine: { c: mine.c, t: mine.t, use: mine.use, ut: mine.ut }, spy: watched.map(a => ({ seat: a.seat, c: a.use === 'gloves' ? a.claim : a.c })), pry: mine.clues || [], acts: end ? h.acts : undefined      // 장갑을 낀 사람은 말한 대로 보인다
      };
    })
  });
  if (end) Object.assign(v, { goals: S.goals, targets: S.target, loots: S.loot, guesses: S.done, result: S.result });
  return v;
}

// 컴퓨터와 시간 초과한 사람의 선택. viewFor 로 보이는 것만 쓴다(남의 비밀을 훔쳐보지 않음).
function autoMove(S, me) {
  const V = viewFor(S, me, [], 0), G = V.goal, T = V.target, noise = k => rnd(1000) / 1000 * k, pick = a => a[rnd(a.length)];
  const best = (list, f) => list.map(x => [f(x), x]).sort((a, b) => b[0] - a[0])[0][1];
  const shady = [0, 0, 0, 0];                                         // 진범 같은 정도
  V.hist.forEach((h, k) => {
    const fx = FX[V.route[k]];
    h.counts.forEach((n, c) => { const who = h.claims.filter(x => x.claim === c); if (who.length > n) who.forEach(x => shady[x.seat] += (who.length - n) / who.length * .6) });
    h.claims.forEach(x => { if (fx[x.claim].e < 0 || fx[x.claim].frame) shady[x.seat] += .4 });      // 수상한 일을 했다고 스스로 말한 사람
    h.spy.forEach(x => shady[x.seat] += (fx[x.c].e < 0 ? 2.5 : fx[x.c].e > 0 ? -1.5 : 0) * (h.used.includes('gloves') ? .4 : 1));
    h.pry.forEach(x => { if (x.not === 'culprit') shady[x.seat] -= 9 });
  });
  const safe = i => (G === 'lover' || G === 'accomplice') && i === T;   // 감싸는 사람
  const suspect = () => best(others(me), i => shady[i] + V.seats[i].sus * .05 + noise(.7) - (safe(i) ? 50 : 0));
  if (V.phase === 'reveal') return { step: S.step, t: G === 'avenger' && rnd(10) < 8 ? T : suspect() };
  if (V.phase === 'final') {
    const g = [null, null, null, null], bad = suspect(), rest = shuffle((V.real || V.pool).filter(x => x !== 'culprit' && x !== G));
    others(me).forEach(i => { if (i === bad) return g[i] = 'culprit'; const k = rest.findIndex(x => !V.hist.some(h => h.pry.some(y => y.seat === i && y.not === x))); g[i] = rest.splice(Math.max(0, k), 1)[0] });
    return { step: S.step, guess: g };
  }
  const fx = FX[V.route[V.ch]] || [], all = [0, 1, 2, 3], said = c => V.said.filter(x => x.claim === c).length;
  const dirty = x => !!(x.e < 0 || x.f > 0 || x.loot || x.frame), clean = x => dirty(x) ? 0 : .5, num = (x, k) => x[k] || 0;
  const want = {
    culprit: x => (V.E > 3 ? -num(x, 'e') : 0) + num(x, 'clear') * .5 + num(x, 'frame') * .4, seeker: x => V.E < 9 ? num(x, 'e') : 0, agitator: x => V.F < 10 ? num(x, 'f') : 0, guardian: x => V.F > 0 ? -num(x, 'f') : 0,
    thief: x => V.loot < 3 ? num(x, 'loot') * 1.5 : num(x, 'clear'), avenger: x => num(x, 'frame') * 1.5, martyr: x => dirty(x) ? .5 : 0,
    novelist: x => Math.abs(V.E - 5) - Math.abs(V.E + num(x, 'e') - 5) + Math.abs(V.F - 5) - Math.abs(V.F + num(x, 'f') - 5),
    shadow: x => clean(x) + num(x, 'clear') + num(x, 'frame') * .5, swindler: clean, penitent: x => num(x, 'e') * .8, informant: x => (num(x, 'spy') + num(x, 'pry')) * 1.2,
    lover: x => num(x, 'frame') * .8, accomplice: x => (V.E > 4 ? -num(x, 'e') * .8 : 0) + num(x, 'frame') * .6, undercover: x => num(x, 'spy') + num(x, 'pry') * .8 + num(x, 'e') * .3,
    gambler: x => Math.abs(V.E + num(x, 'e') - V.F - num(x, 'f')) - Math.abs(V.E - V.F), echo: () => 0, loner: () => 0
  }[G];
  if (V.phase === 'intro') { const v = x => want(x) + num(x, 'hide') * .5 + noise(.4), a = V.tools.map(k => [v(TOOLS[k]), k]).sort((p, q) => q[0] - p[0]); return { step: S.step, tools: a.slice(0, TAKE).map(x => x[1]) } }
  const c = best(all, k => want(fx[k]) + (G === 'echo' ? said(k) * .5 : G === 'loner' ? -said(k) * .5 : 0) + noise(.6));
  const t = !needsTarget(fx[c]) ? null : fx[c].frame && G === 'avenger' ? T : suspect();
  const tidy = all.filter(k => !dirty(fx[k])), lie = tidy.some(k => k !== c) ? tidy.filter(k => k !== c) : all.filter(k => k !== c);
  const claim = G === 'martyr' ? best(all, k => (fx[k].e < 0 || fx[k].frame ? 2 : dirty(fx[k]) ? 1 : 0) + noise(.5)) : G === 'penitent' ? c : G === 'swindler' ? best(lie, k => said(k) + noise(.5)) : dirty(fx[c]) && rnd(100) < 65 ? pick(tidy) : c;
  // 도구: 목표에 도움이 되는 것만, 너무 일찍 몰아 쓰지 않는다
  const worth = k => want(TOOLS[k]) + (TOOLS[k].hide && c !== claim ? .7 : 0), tool = V.tools.length && V.ch + rnd(4) >= 3 ? best(V.tools, worth) : null, use = tool && worth(tool) > .35 ? tool : null;
  return { step: S.step, c, t, claim, use, ut: use && needsTarget(TOOLS[use]) ? (TOOLS[use].frame && G === 'avenger' ? T : suspect()) : null };
}

// 해설자가 짚을 일. 모두에게 공개된 정보(말, 실제 횟수, 의심, 증거, 공포)만 쓴다.
function narrate(V) {
  const out = [], say = (k, o = {}) => out.push({ k, ...o });
  if (V.phase === 'intro') say('intro');
  if (V.phase === 'reveal') {
    const h = V.hist[V.ch], fx = FX[V.route[V.ch]], n = liesIn(h), crossed = (v, d, at) => v >= at && v - d < at, sank = (v, d, at) => v <= at && v - d > at;
    const ghost = h.claims.find(x => h.counts[x.claim] === 0), secret = [0, 1, 2, 3].filter(c => h.counts[c] && !h.claims.some(x => x.claim === c));
    if (n) say('lies', { n }); else say('honest');                     // 중요한 순서대로 네 마디까지만
    if (crossed(V.E, h.e, 7)) say('eHigh'); if (sank(V.E, h.e, 3)) say('eLow'); if (crossed(V.F, h.f, 7)) say('fHigh'); if (sank(V.F, h.f, 3)) say('fLow');
    if (ghost) say('exposed', { seat: ghost.seat, c: ghost.claim });
    if (fx.some((x, c) => x.loot && h.counts[c] > 1)) say('clash');
    h.used.slice(0, 1).forEach(tool => say('tool', { tool }));
    if (secret.length) say('denied', { c: secret.sort((a, b) => (fx[a].e || 0) - (fx[b].e || 0))[0] });
    h.framed.slice(0, 1).forEach(seat => say('framed', { seat })); h.cleared.slice(0, 1).forEach(seat => say('cleared', { seat }));
    out.splice(4);
  }
  if ((V.phase === 'turn' && V.ch) || V.phase === 'final') {
    const votes = V.hist.at(-1).votes, sus = V.seats.map(p => p.sus), top = a => a.map((x, i) => x === Math.max(...a) ? i : -1).filter(i => i >= 0);
    const now = top(sus), was = top(sus.map((x, i) => x - votes[i])), all = votes.indexOf(3);
    if (all >= 0) say('mob', { seat: all }); else if (now.length === 1 && was.join() !== now.join()) say('lead', { seat: now[0] }); else if (now.length > 1) say('split');
    if (V.phase === 'final') say('final'); else if (V.ch === CHAPTERS / 2) say('half'); else if (V.ch === CHAPTERS - 1) say('last');
  }
  if (V.phase === 'end') { const a = V.result.arrested, real = V.goals.indexOf('culprit'); a === null ? say('none', { seat: real }) : a === real ? say('caught', { seat: a }) : say('wrong', { seat: a, real }) }
  return out;
}
