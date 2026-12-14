#!/usr/bin/env node
/**
 * NGG_PRO_AGGREGATE_V1 — 프로 경기 통계를 미리 계산해 "NgProStat" 표에 저장한다.
 * 페이지는 이 결과만 읽으므로 열 때마다 수만 줄을 계산하지 않는다.
 * 매일 수집(daily)이 끝난 뒤 실행한다. 새 표 하나만 만들고 기존 데이터는 건드리지 않는다.
 */
const fs = require('node:fs');
const path = require('node:path');
const { loadEnvConfig } = require('@next/env');
const { Client } = require('pg');
loadEnvConfig(process.cwd());

// 판정 로직은 사이트와 같은 파일을 그대로 쓴다.
const core = require(path.join(process.cwd(), 'app/lib/comp/core-logic.js'));

const PAIR_MIN = 40;
const LANE_MIN = 30;
const RECENT_DAYS = 200;
const LINEUP_GAMES = 800; // 프로 조합 목록에 담을 최근 경기 수
const BUILD_MIN = 15; // 최근 표본이 이보다 적으면 전체 기간으로 빌드를 낸다

(async () => {
  const TAGS = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'app/data/champion-tags.json'), 'utf8')).champions;
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS "NgProStat" ("key" TEXT PRIMARY KEY, "data" JSONB NOT NULL, "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    const games = (await db.query(`SELECT g."gameId",g."playedAt",g."leagueKey",g."winner",g."lengthMinutes",g."blueBans",g."redBans",g."bluePicks",g."redPicks",g."blueTeam",g."redTeam",g."patch",g."vod",t."name" AS "tournament" FROM "NgProGame" g LEFT JOIN "NgProTournament" t ON t."overviewPage"=g."overviewPage" WHERE g."winner" IN (1,2) ORDER BY g."playedAt"`)).rows;
    if (!games.length) throw new Error('프로 경기 데이터가 없습니다. 먼저 수집(backfill)을 실행하세요.');
    const players = (await db.query(`SELECT "gameId","side","role","champion","player","win","kills","deaths","assists","items","keystone","primaryTree","secondaryTree","spells" FROM "NgProPlayerGame"`)).rows;
    const lineup = new Map(); // gameId -> [null, {Top:..}, {Top:..}]
    for (const p of players) {
      if (!core.ROLES.includes(p.role) || (p.side !== 1 && p.side !== 2)) continue;
      const entry = lineup.get(p.gameId) ?? [null, {}, {}];
      entry[p.side][p.role] = p.champion;
      lineup.set(p.gameId, entry);
    }
    const latest = Date.parse(games[games.length - 1].playedAt);
    const recentFrom = latest - RECENT_DAYS * 86400000;

    const teams = [];
    let skipped = 0;
    for (const g of games) {
      const entry = lineup.get(g.gameId);
      const sides = [1, 2].map((side) => {
        const byRole = entry?.[side] ?? {};
        const picks = core.ROLES.map((role) => byRole[role] ?? null);
        // 포지션 기록이 불완전하면 경기표의 픽 순서(탑·정글·미드·원딜·서폿)를 쓴다.
        return picks.every(Boolean) ? picks : (side === 1 ? g.bluePicks : g.redPicks).slice(0, 5);
      });
      const profiles = sides.map((picks) => core.teamProfile(TAGS, picks));
      if (profiles.some((p) => p.count !== 5)) { skipped++; continue; }
      const recent = Date.parse(g.playedAt) >= recentFrom;
      teams.push({ g, side: 1, picks: sides[0], profile: profiles[0], win: g.winner === 1, recent },
        { g, side: 2, picks: sides[1], profile: profiles[1], win: g.winner === 2, recent });
    }

    const n = teams.length;
    const mean = core.COMP_TYPES.map((_, i) => teams.reduce((a, t) => a + t.profile.scores[i], 0) / n);
    const sd = core.COMP_TYPES.map((_, i) => Math.sqrt(teams.reduce((a, t) => a + (t.profile.scores[i] - mean[i]) ** 2, 0) / n) || 1);
    const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
    const norm = { mean: mean.map((x) => round(x)), sd: sd.map((x) => round(x)), mixGap: core.DEFAULT_NORM.mixGap };
    for (const t of teams) t.type = core.classify(t.profile, norm).type;

    const ALL = [...core.COMP_TYPES, '혼합'];
    const bucketOf = (minutes) => (minutes < 28 ? 0 : minutes < 35 ? 1 : 2);
    const types = {};
    for (const type of ALL) types[type] = { teams: 0, wins: 0, byLength: [[0, 0], [0, 0], [0, 0]], lengthSum: 0 };
    const matchups = {};
    for (const a of ALL) { matchups[a] = {}; for (const b of ALL) if (a !== b) matchups[a][b] = [0, 0]; }
    const engage = [0, 1, 2, 3, 4].map(() => [0, 0]);
    const side = { blue: [0, 0], red: [0, 0] };
    const scale = [0, 1, 2, 3].map(() => [0, 0]); // 후반 점수 0~2, 3~5, 6~8, 9+
    const scaleBucket = (value) => (value >= 9 ? 3 : value >= 6 ? 2 : value >= 3 ? 1 : 0);
    const champs = { all: {}, recent: {} };
    const pairs = new Map();
    const lanes = new Map();
    const champ = (scope, name) => (champs[scope][name] ??= { p: 0, w: 0, b: 0, r: {} });

    for (let i = 0; i < teams.length; i += 2) {
      const [x, y] = [teams[i], teams[i + 1]];
      for (const t of [x, y]) {
        const s = types[t.type];
        s.teams++; s.lengthSum += t.g.lengthMinutes || 0;
        const bucket = s.byLength[bucketOf(t.g.lengthMinutes || 0)];
        bucket[0]++;
        const e = engage[Math.min(t.profile.engagers, 4)]; e[0]++;
        const sd2 = side[t.side === 1 ? 'blue' : 'red']; sd2[0]++;
        const sc = scale[scaleBucket(t.profile.sums.scale)]; sc[0]++;
        if (t.win) { s.wins++; bucket[1]++; e[1]++; sd2[1]++; sc[1]++; }
        t.picks.forEach((name, index) => {
          for (const scope of t.recent ? ['all', 'recent'] : ['all']) {
            const c = champ(scope, name); c.p++; if (t.win) c.w++;
            const r = (c.r[core.ROLES[index]] ??= [0, 0]); r[0]++; if (t.win) r[1]++;
          }
        });
        for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) {
          const key = [t.picks[a], t.picks[b]].sort().join('|');
          const v = pairs.get(key) ?? [0, 0]; v[0]++; if (t.win) v[1]++; pairs.set(key, v);
        }
      }
      if (x.type !== y.type) {
        const a = matchups[x.type][y.type]; a[0]++; if (x.win) a[1]++;
        const b = matchups[y.type][x.type]; b[0]++; if (y.win) b[1]++;
      }
      core.ROLES.forEach((role, index) => {
        const [a, b] = [x.picks[index], y.picks[index]];
        if (a === b) return;
        const first = a < b ? a : b;
        const key = `${role}|${first}|${a < b ? b : a}`;
        const v = lanes.get(key) ?? [0, 0]; v[0]++;
        if ((first === a && x.win) || (first === b && y.win)) v[1]++;
        lanes.set(key, v);
      });
      for (const scope of x.recent ? ['all', 'recent'] : ['all']) {
        for (const name of [...(x.g.blueBans ?? []), ...(x.g.redBans ?? [])]) if (name && name !== 'None') champ(scope, name).b++;
      }
    }

    const gameCount = teams.length / 2;
    const data = {
      version: 1,
      generatedAt: new Date().toISOString(),
      source: 'Leaguepedia (lol.fandom.com), CC BY-SA 3.0',
      games: gameCount,
      recentGames: teams.filter((t) => t.recent).length / 2,
      from: new Date(games[0].playedAt).toISOString().slice(0, 10),
      to: new Date(latest).toISOString().slice(0, 10),
      recentFrom: new Date(recentFrom).toISOString().slice(0, 10),
      norm,
      types: Object.fromEntries(ALL.map((type) => [type, { teams: types[type].teams, wins: types[type].wins, byLength: types[type].byLength, avgLength: round(types[type].lengthSum / (types[type].teams || 1), 1) }])),
      matchups,
      engage,
      side,
      scale,
      champions: champs,
      pairs: [...pairs.entries()].filter(([, v]) => v[0] >= PAIR_MIN).map(([key, v]) => [...key.split('|'), v[0], v[1]]),
      lanes: [...lanes.entries()].filter(([, v]) => v[0] >= LANE_MIN).map(([key, v]) => [...key.split('|'), v[0], v[1]]),
    };
    const json = JSON.stringify(data);

    // ---------- 프로 조합 목록 (최근 경기) ----------
    const lineupRows = [];
    for (let i = teams.length - 2; i >= 0 && lineupRows.length < LINEUP_GAMES; i -= 2) {
      const [x, y] = [teams[i], teams[i + 1]];
      lineupRows.push({
        id: x.g.gameId, d: new Date(x.g.playedAt).toISOString().slice(0, 10), lg: x.g.leagueKey, t: x.g.tournament || x.g.leagueKey,
        pt: x.g.patch || null, b: x.g.blueTeam, r: x.g.redTeam, bp: x.picks, rp: y.picks, bt: x.type, rt: y.type,
        w: x.g.winner, len: x.g.lengthMinutes ? Math.round(x.g.lengthMinutes) : null,
        vod: x.g.vod && /^https?:\/\//i.test(x.g.vod) ? x.g.vod : null,
      });
    }
    const lineupJson = JSON.stringify({ version: 1, generatedAt: data.generatedAt, games: lineupRows });

    // ---------- 챔피언별 빌드·상성·최근 경기 ----------
    const gameById = new Map();
    for (let i = 0; i < teams.length; i += 2) gameById.set(teams[i].g.gameId, [teams[i], teams[i + 1]]);
    const detail = {}; // 챔피언 이름 -> { roles: {역할: {...}}, games: [] }
    const bump = (map, key, win) => { const v = map.get(key) ?? [0, 0]; v[0]++; if (win) v[1]++; map.set(key, v); };
    const newBuild = () => ({ n: 0, w: 0, k: 0, d: 0, a: 0, items: new Map(), runes: new Map(), spells: new Map() });
    for (const p of players) {
      const pair = gameById.get(p.gameId);
      if (!pair || !core.ROLES.includes(p.role) || (p.side !== 1 && p.side !== 2) || !TAGS[p.champion]) continue;
      const team = pair[p.side - 1];
      const roleIndex = core.ROLES.indexOf(p.role);
      if (team.picks[roleIndex] !== p.champion) continue;
      const win = team.win;
      const entry = (detail[p.champion] ??= { roles: {}, games: [] });
      const role = (entry.roles[p.role] ??= { all: newBuild(), recent: newBuild() });
      const items = [...new Set((p.items ?? []).filter(Boolean))];
      const spells = (p.spells ?? []).filter(Boolean).slice(0, 2).sort();
      for (const scope of team.recent ? ['all', 'recent'] : ['all']) {
        const b = role[scope];
        b.n++; if (win) b.w++;
        b.k += p.kills || 0; b.d += p.deaths || 0; b.a += p.assists || 0;
        for (const item of items) bump(b.items, item, win);
        if (p.keystone) bump(b.runes, [p.keystone, p.primaryTree || '', p.secondaryTree || ''].join('|'), win);
        if (spells.length === 2) bump(b.spells, spells.join('|'), win);
      }
      entry.games.push({
        at: Date.parse(team.g.playedAt), d: new Date(team.g.playedAt).toISOString().slice(0, 10), t: team.g.tournament || team.g.leagueKey,
        role: p.role, player: p.player, team: p.side === 1 ? team.g.blueTeam : team.g.redTeam, opp: p.side === 1 ? team.g.redTeam : team.g.blueTeam,
        vs: pair[2 - p.side].picks[roleIndex], win, k: p.kills, de: p.deaths, a: p.assists,
        items, rune: p.keystone || null, spells, len: team.g.lengthMinutes ? Math.round(team.g.lengthMinutes) : null,
      });
    }
    const top = (map, count, min = 1) => [...map.entries()].filter(([, v]) => v[0] >= min).sort((x, y) => y[1][0] - x[1][0]).slice(0, count).map(([key, v]) => [...key.split('|'), v[0], v[1]]);
    const partners = {}; // 같은 팀 (포지션 구분 없음)
    for (const [key, v] of pairs) { const [a, b] = key.split('|'); ((partners[a] ??= new Map())).set(b, v); ((partners[b] ??= new Map())).set(a, v); }
    const versus = {}; // 이름 -> 역할 -> Map(상대 -> [판수, 내 승수])
    for (const [key, v] of lanes) {
      const [role, a, b] = key.split('|');
      (((versus[a] ??= {})[role] ??= new Map())).set(b, v);
      (((versus[b] ??= {})[role] ??= new Map())).set(a, [v[0], v[0] - v[1]]);
    }
    const detailRows = [];
    for (const [name, entry] of Object.entries(detail)) {
      const roles = {};
      for (const [role, r] of Object.entries(entry.roles)) {
        const scope = r.recent.n >= BUILD_MIN ? 'recent' : 'all';
        const b = r[scope];
        roles[role] = {
          all: [r.all.n, r.all.w], recent: [r.recent.n, r.recent.w],
          build: { scope, n: b.n, w: b.w, kda: [round(b.k / b.n, 1), round(b.d / b.n, 1), round(b.a / b.n, 1)], items: top(b.items, 18, 2), runes: top(b.runes, 4), spells: top(b.spells, 3) },
          vs: top(versus[name]?.[role] ?? new Map(), 12, 8),
        };
      }
      detailRows.push([`champ:${TAGS[name].id}`, JSON.stringify({
        version: 1, name, id: TAGS[name].id, roles,
        with: top(partners[name] ?? new Map(), 10, 20),
        games: entry.games.sort((x, y) => y.at - x.at).slice(0, 15).map(({ at, ...rest }) => rest),
      })]);
    }
    const save = (key, text) => db.query(`INSERT INTO "NgProStat" ("key","data") VALUES ($1,$2::jsonb) ON CONFLICT ("key") DO UPDATE SET "data"=EXCLUDED."data","updatedAt"=NOW()`, [key, text]);
    await db.query('BEGIN');
    await save('comp-v1', json);
    await save('lineups-v1', lineupJson);
    await db.query(`DELETE FROM "NgProStat" WHERE "key" LIKE 'champ:%'`);
    for (const [key, text] of detailRows) await save(key, text);
    await db.query('COMMIT');
    console.log(`✅ 프로 통계 집계 완료: 경기 ${gameCount}판 (제외 ${skipped}판), 최근 ${data.recentGames}판, 챔피언 ${Object.keys(champs.all).length}개, 페어 ${data.pairs.length}개, 맞상대 ${data.lanes.length}개, 크기 ${(json.length / 1024).toFixed(0)}KB`);
    console.log(`   프로 조합 목록 ${lineupRows.length}판 (${(lineupJson.length / 1024).toFixed(0)}KB), 챔피언 상세 ${detailRows.length}개 (${(detailRows.reduce((a, r) => a + r[1].length, 0) / 1024).toFixed(0)}KB)`);
    console.log('   유형 비중: ' + ALL.map((type) => `${type} ${((100 * types[type].teams) / n).toFixed(1)}%`).join('  '));
  } finally {
    await db.end();
  }
})().catch((e) => { console.error('❌', e.message); process.exitCode = 1; });
