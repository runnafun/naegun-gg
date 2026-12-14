#!/usr/bin/env node
/**
 * NGG_PRO_SYNC_V1 — 프로 경기 수집기 (Leaguepedia → 내전.GG DB)
 *
 *   node scripts/naegun-pro-sync.cjs check      연결 확인 (DB 를 건드리지 않음)
 *   node scripts/naegun-pro-sync.cjs backfill   2024년부터 지금까지 전부 받기 (처음 한 번, 1~2시간)
 *   node scripts/naegun-pro-sync.cjs daily      진행 중이거나 최근 끝난 대회만 다시 받기 (매일)
 *   node scripts/naegun-pro-sync.cjs status     지금까지 쌓인 양 보기
 *
 * - 출처: Leaguepedia (lol.fandom.com), CC BY-SA 3.0. 화면에 쓸 때 출처를 표시해야 한다.
 * - Leaguepedia 는 요청 횟수 제한이 엄격해서 일부러 천천히 받는다 (요청 사이 8초).
 * - 새 테이블만 만든다. 기존 계정·내전 데이터는 건드리지 않는다. 여러 번 실행해도 안전하다.
 * - 중간에 끊겨도 다시 실행하면 끝난 대회는 건너뛰고 이어서 받는다.
 */
const fs = require('node:fs');
const path = require('node:path');

const API = process.env.NGG_LP_API || 'https://lol.fandom.com/api.php';
const DELAY_MS = Number(process.env.NGG_LP_DELAY_MS || 8000);
const FIRST_YEAR = Number(process.env.NGG_PRO_FIRST_YEAR || 2024);
const PAGE = 500;
const USER_AGENT = 'NaegunGG-ProSync/1.0 (community site; contact via https://xn--220b355b.com)';
const LOCK = path.join(process.cwd(), '.naegun-pro-sync.lock');

// 수집 대상 리그. Leaguepedia 의 리그 이름/대회 이름에 이 표현이 들어 있으면 받는다.
const LEAGUES = [
  { key: 'LCK', test: /LoL Champions Korea|^LCK\b/i, skip: /Challengers|\bCL\b|Academy|Regional Finals? Qualifier|Season Opening/i },
  { key: 'LPL', test: /Tencent LoL Pro League|LoL Pro League|^LPL\b/i, skip: /Development|LDL/i },
  { key: 'LEC', test: /LoL EMEA Championship|EMEA Championship|^LEC\b/i, skip: /Masters|Regional/i },
  { key: 'NA', test: /League of Legends Championship Series|^LCS\b|LTA North|Championship of The Americas/i, skip: /Academy|Challengers|Proving Grounds|LTA South|Promotion/i },
  { key: 'MSI', test: /Mid-Season Invitational/i, skip: null },
  { key: 'WORLDS', test: /World Championship|^Worlds\b/i, skip: /Qualif/i },
  { key: 'FIRST_STAND', test: /First Stand/i, skip: null },
];

const WANT = {
  Tournaments: ['Name', 'OverviewPage', 'DateStart', 'Date', 'League', 'Region', 'Split', 'SplitNumber',
    'TournamentLevel', 'IsPlayoffs', 'IsQualifier', 'IsOfficial', 'Year'],
  ScoreboardGames: ['GameId', 'MatchId', 'OverviewPage', 'Tournament', 'Team1', 'Team2', 'Winner', 'DateTime_UTC',
    'Gamelength_Number', 'Patch', 'Team1Bans', 'Team2Bans', 'Team1Picks', 'Team2Picks', 'Team1Players', 'Team2Players',
    'Team1Dragons', 'Team2Dragons', 'Team1Barons', 'Team2Barons', 'Team1Towers', 'Team2Towers', 'Team1Gold', 'Team2Gold',
    'Team1Kills', 'Team2Kills', 'Team1RiftHeralds', 'Team2RiftHeralds', 'Team1VoidGrubs', 'Team2VoidGrubs',
    'Team1Atakhans', 'Team2Atakhans', 'Team1Inhibitors', 'Team2Inhibitors', 'N_GameInMatch', 'RiotPlatformGameId', 'VOD'],
  PicksAndBansS7: ['GameId', 'MatchId', 'OverviewPage', 'Team1', 'Team2', 'Winner', 'Phase',
    'Team1Ban1', 'Team1Ban2', 'Team1Ban3', 'Team1Ban4', 'Team1Ban5', 'Team2Ban1', 'Team2Ban2', 'Team2Ban3', 'Team2Ban4', 'Team2Ban5',
    'Team1Pick1', 'Team1Pick2', 'Team1Pick3', 'Team1Pick4', 'Team1Pick5', 'Team2Pick1', 'Team2Pick2', 'Team2Pick3', 'Team2Pick4', 'Team2Pick5',
    'Team1Role1', 'Team1Role2', 'Team1Role3', 'Team1Role4', 'Team1Role5', 'Team2Role1', 'Team2Role2', 'Team2Role3', 'Team2Role4', 'Team2Role5'],
  ScoreboardPlayers: ['GameId', 'OverviewPage', 'Link', 'Name', 'Team', 'Side', 'Role', 'IngameRole', 'Champion',
    'Kills', 'Deaths', 'Assists', 'Gold', 'CS', 'DamageToChampions', 'VisionScore', 'Items', 'Trinket',
    'KeystoneRune', 'PrimaryTree', 'SecondaryTree', 'SummonerSpells', 'PlayerWin'],
};
const REQUIRED = {
  Tournaments: ['Name', 'OverviewPage'],
  ScoreboardGames: ['GameId', 'OverviewPage', 'Team1', 'Team2', 'Winner'],
  PicksAndBansS7: ['GameId', 'Team1Pick1', 'Team2Pick1'],
  ScoreboardPlayers: ['GameId', 'Champion'],
};

const SCHEMA = String.raw`
CREATE TABLE IF NOT EXISTS "NgProTournament" (
 "overviewPage" TEXT PRIMARY KEY,
 "name" TEXT NOT NULL,
 "leagueKey" TEXT NOT NULL,
 "league" TEXT, "region" TEXT, "split" TEXT,
 "year" INT,
 "dateStart" DATE, "dateEnd" DATE,
 "isPlayoffs" BOOLEAN NOT NULL DEFAULT FALSE,
 "gameCount" INT NOT NULL DEFAULT 0,
 "syncedAt" TIMESTAMPTZ,
 "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS "NgProGame" (
 "gameId" TEXT PRIMARY KEY,
 "matchId" TEXT,
 "overviewPage" TEXT NOT NULL,
 "leagueKey" TEXT NOT NULL,
 "playedAt" TIMESTAMPTZ,
 "patch" TEXT,
 "gameInMatch" INT,
 "blueTeam" TEXT NOT NULL, "redTeam" TEXT NOT NULL,
 "winner" SMALLINT,
 "lengthMinutes" REAL,
 "bluePicks" TEXT[] NOT NULL DEFAULT '{}', "redPicks" TEXT[] NOT NULL DEFAULT '{}',
 "blueBans" TEXT[] NOT NULL DEFAULT '{}', "redBans" TEXT[] NOT NULL DEFAULT '{}',
 "bluePlayers" TEXT[] NOT NULL DEFAULT '{}', "redPlayers" TEXT[] NOT NULL DEFAULT '{}',
 "blueStats" JSONB NOT NULL DEFAULT '{}', "redStats" JSONB NOT NULL DEFAULT '{}',
 "riotGameId" TEXT,
 "vod" TEXT,
 "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "NgProGame_played_idx" ON "NgProGame" ("playedAt" DESC);
CREATE INDEX IF NOT EXISTS "NgProGame_tournament_idx" ON "NgProGame" ("overviewPage");
CREATE INDEX IF NOT EXISTS "NgProGame_league_patch_idx" ON "NgProGame" ("leagueKey","patch");
CREATE TABLE IF NOT EXISTS "NgProDraft" (
 "gameId" TEXT PRIMARY KEY,
 "overviewPage" TEXT NOT NULL,
 "team1" TEXT, "team2" TEXT,
 "phase" TEXT,
 "team1Bans" TEXT[] NOT NULL DEFAULT '{}', "team2Bans" TEXT[] NOT NULL DEFAULT '{}',
 "team1Picks" TEXT[] NOT NULL DEFAULT '{}', "team2Picks" TEXT[] NOT NULL DEFAULT '{}',
 "team1Roles" TEXT[] NOT NULL DEFAULT '{}', "team2Roles" TEXT[] NOT NULL DEFAULT '{}',
 "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "NgProDraft_tournament_idx" ON "NgProDraft" ("overviewPage");
CREATE TABLE IF NOT EXISTS "NgProPlayerGame" (
 "gameId" TEXT NOT NULL,
 "slot" SMALLINT NOT NULL,
 "overviewPage" TEXT NOT NULL,
 "player" TEXT NOT NULL,
 "team" TEXT,
 "side" SMALLINT,
 "role" TEXT,
 "champion" TEXT NOT NULL,
 "championKey" TEXT NOT NULL,
 "win" BOOLEAN,
 "kills" INT, "deaths" INT, "assists" INT,
 "gold" INT, "cs" INT, "damage" INT, "vision" INT,
 "items" TEXT[] NOT NULL DEFAULT '{}',
 "trinket" TEXT,
 "keystone" TEXT, "primaryTree" TEXT, "secondaryTree" TEXT,
 "spells" TEXT[] NOT NULL DEFAULT '{}',
 PRIMARY KEY ("gameId","slot")
);
CREATE INDEX IF NOT EXISTS "NgProPlayerGame_champion_idx" ON "NgProPlayerGame" ("championKey","role");
CREATE INDEX IF NOT EXISTS "NgProPlayerGame_tournament_idx" ON "NgProPlayerGame" ("overviewPage");
`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (...args) => console.log(new Date().toISOString().slice(11, 19), ...args);

/* ------------------------------------------------------------------ */
/* Leaguepedia 요청                                                    */
/* ------------------------------------------------------------------ */

let lastRequestAt = 0;
let requestCount = 0;

async function api(params) {
  const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
  for (let attempt = 1; attempt <= 8; attempt++) {
    const wait = lastRequestAt + DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
    requestCount++;
    let body = null;
    let problem = '';
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(60000),
      });
      const text = await response.text();
      try {
        body = JSON.parse(text);
      } catch {
        problem = `HTTP ${response.status}, JSON 이 아닌 응답: ${text.slice(0, 120).replace(/\s+/g, ' ')}`;
      }
    } catch (error) {
      problem = `네트워크 오류: ${error?.message ?? error}`;
    }
    if (body && !body.error) return body;
    if (body?.error) {
      const code = String(body.error.code ?? '');
      const info = String(body.error.info ?? '');
      // 요청 제한이 아닌 오류(잘못된 조회 등)는 기다려도 소용없으므로 바로 알린다.
      if (!/ratelimit|maxlag|readonly|internal_api_error|timeout/i.test(code + info)) {
        throw new Error(`Leaguepedia 오류 [${code}] ${info.slice(0, 300)}`);
      }
      problem = `요청 제한 [${code}]`;
    }
    const pause = Math.min(15 * 60000, 30000 * 2 ** (attempt - 1));
    log(`  ⏳ ${problem} → ${Math.round(pause / 1000)}초 뒤 다시 시도 (${attempt}/8)`);
    await sleep(process.env.NGG_LP_API ? Math.min(pause, 50) : pause);
  }
  throw new Error('Leaguepedia 에 계속 연결하지 못했습니다. 나중에 다시 실행하면 이어서 받습니다.');
}

const fieldCache = new Map();

/** 표에 실제로 있는 항목만 골라 조회한다 (Leaguepedia 가 항목을 바꿔도 멈추지 않게). */
async function availableFields(table) {
  if (fieldCache.has(table)) return fieldCache.get(table);
  const body = await api({ action: 'cargofields', table });
  const existing = new Set(Object.keys(body.cargofields ?? {}));
  if (!existing.size) throw new Error(`Leaguepedia 표 ${table} 의 항목 목록을 받지 못했습니다.`);
  const missingRequired = REQUIRED[table].filter((name) => !existing.has(name));
  if (missingRequired.length) {
    throw new Error(`Leaguepedia 표 ${table} 에 꼭 필요한 항목이 없습니다: ${missingRequired.join(', ')}`);
  }
  const fields = WANT[table].filter((name) => existing.has(name));
  const dropped = WANT[table].filter((name) => !existing.has(name));
  if (dropped.length) log(`  ℹ️ ${table}: 없는 항목은 건너뜀 → ${dropped.join(', ')}`);
  fieldCache.set(table, fields);
  return fields;
}

const quote = (value) => `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** 응답의 항목 이름은 밑줄이 공백으로 바뀌어 오기도 해서, 별칭(F0, F1…)으로 받아 원래 이름으로 되돌린다. */
async function query(table, where, orderBy) {
  const fields = await availableFields(table);
  const rows = [];
  for (let offset = 0; ; offset += PAGE) {
    const body = await api({
      action: 'cargoquery',
      tables: table,
      fields: fields.map((name, index) => `${table}.${name}=F${index}`).join(','),
      where,
      order_by: orderBy.map((name) => `${table}.${name}`).join(','),
      limit: String(PAGE),
      offset: String(offset),
    });
    const page = Array.isArray(body.cargoquery) ? body.cargoquery : [];
    for (const item of page) {
      const raw = item.title ?? item;
      const row = {};
      fields.forEach((name, index) => {
        row[name] = raw[`F${index}`] ?? null;
      });
      rows.push(row);
    }
    if (page.length < PAGE) return rows;
  }
}

/* ------------------------------------------------------------------ */
/* 값 정리                                                             */
/* ------------------------------------------------------------------ */

const text = (value) => {
  if (value === null || value === undefined) return null;
  const cleaned = String(value).replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').trim();
  return cleaned === '' ? null : cleaned;
};
const int = (value) => {
  const n = Number(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(n) && String(value ?? '').trim() !== '' ? Math.round(n) : null;
};
const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && String(value ?? '').trim() !== '' ? n : null;
};
const bool = (value) => /^(1|yes|true)$/i.test(String(value ?? '').trim());
const list = (value, separator = ',') =>
  String(value ?? '').split(separator).map((part) => text(part)).filter((part) => part !== null);
const date = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''));
  return match && match[1] !== '0000' ? `${match[1]}-${match[2]}-${match[3]}` : null;
};
const dateTime = (value) => {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/.exec(String(value ?? ''));
  return match ? `${match[1]}T${match[2].length === 5 ? `${match[2]}:00` : match[2]}Z` : null;
};
/** 챔피언 이름 → 비교용 키 ("Kai'Sa" → "kaisa", "Nunu & Willump" → "nunuwillump") */
const championKey = (name) => String(name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

function leagueOf(row) {
  const haystack = `${row.League ?? ''} | ${row.Name ?? ''}`;
  for (const league of LEAGUES) {
    if (league.test.test(row.League ?? '') || league.test.test(row.Name ?? '')) {
      if (league.skip && league.skip.test(haystack)) return null;
      return league.key;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* 수집                                                                */
/* ------------------------------------------------------------------ */

async function fetchTournaments() {
  const year = new Date().getUTCFullYear();
  const found = [];
  for (let y = FIRST_YEAR; y <= year; y++) {
    const rows = await query('Tournaments', `Tournaments.Year=${quote(y)}`, ['DateStart', 'OverviewPage']);
    for (const row of rows) {
      const leagueKey = leagueOf(row);
      const overviewPage = text(row.OverviewPage);
      if (!leagueKey || !overviewPage) continue;
      if (row.TournamentLevel && !/^primary$/i.test(String(row.TournamentLevel).trim())) continue;
      found.push({
        overviewPage,
        name: text(row.Name) ?? overviewPage,
        leagueKey,
        league: text(row.League),
        region: text(row.Region),
        split: text(row.Split),
        year: y,
        dateStart: date(row.DateStart),
        dateEnd: date(row.Date),
        isPlayoffs: bool(row.IsPlayoffs),
      });
    }
  }
  const unique = new Map(found.map((t) => [t.overviewPage, t]));
  return [...unique.values()].sort((a, b) => String(a.dateStart).localeCompare(String(b.dateStart)));
}

function gameRows(tournament, rows) {
  return rows.filter((row) => text(row.GameId)).map((row) => {
    const stats = (n) => ({
      kills: int(row[`Team${n}Kills`]), gold: int(row[`Team${n}Gold`]), towers: int(row[`Team${n}Towers`]),
      dragons: int(row[`Team${n}Dragons`]), barons: int(row[`Team${n}Barons`]), heralds: int(row[`Team${n}RiftHeralds`]),
      grubs: int(row[`Team${n}VoidGrubs`]), atakhans: int(row[`Team${n}Atakhans`]), inhibitors: int(row[`Team${n}Inhibitors`]),
    });
    const winner = int(row.Winner);
    return {
      gameId: text(row.GameId), matchId: text(row.MatchId), overviewPage: tournament.overviewPage, leagueKey: tournament.leagueKey,
      playedAt: dateTime(row.DateTime_UTC), patch: text(row.Patch), gameInMatch: int(row.N_GameInMatch),
      blueTeam: text(row.Team1) ?? '?', redTeam: text(row.Team2) ?? '?', winner: winner === 1 || winner === 2 ? winner : null,
      lengthMinutes: num(row.Gamelength_Number),
      bluePicks: list(row.Team1Picks), redPicks: list(row.Team2Picks), blueBans: list(row.Team1Bans), redBans: list(row.Team2Bans),
      bluePlayers: list(row.Team1Players), redPlayers: list(row.Team2Players),
      blueStats: JSON.stringify(stats(1)), redStats: JSON.stringify(stats(2)),
      riotGameId: text(row.RiotPlatformGameId), vod: /^https?:\/\//i.test(String(row.VOD ?? '')) ? text(row.VOD) : null,
    };
  });
}

function draftRows(tournament, rows) {
  const five = (row, prefix) => [1, 2, 3, 4, 5].map((n) => text(row[`${prefix}${n}`]) ?? '');
  return rows.filter((row) => text(row.GameId)).map((row) => ({
    gameId: text(row.GameId), overviewPage: tournament.overviewPage, team1: text(row.Team1), team2: text(row.Team2), phase: text(row.Phase),
    team1Bans: five(row, 'Team1Ban'), team2Bans: five(row, 'Team2Ban'),
    team1Picks: five(row, 'Team1Pick'), team2Picks: five(row, 'Team2Pick'),
    team1Roles: five(row, 'Team1Role'), team2Roles: five(row, 'Team2Role'),
  }));
}

function playerRows(tournament, rows) {
  const perGame = new Map();
  const out = [];
  for (const row of rows) {
    const gameId = text(row.GameId);
    const champion = text(row.Champion);
    if (!gameId || !champion) continue;
    const slot = (perGame.get(gameId) ?? 0) + 1;
    perGame.set(gameId, slot);
    if (slot > 10) continue;
    const items = String(row.Items ?? '');
    out.push({
      gameId, slot, overviewPage: tournament.overviewPage, player: text(row.Link) ?? text(row.Name) ?? '?', team: text(row.Team),
      side: int(row.Side), role: text(row.IngameRole) ?? text(row.Role), champion, championKey: championKey(champion),
      win: row.PlayerWin === null ? null : /^yes$/i.test(String(row.PlayerWin).trim()),
      kills: int(row.Kills), deaths: int(row.Deaths), assists: int(row.Assists), gold: int(row.Gold), cs: int(row.CS),
      damage: int(row.DamageToChampions), vision: int(row.VisionScore),
      items: list(items, items.includes(';') ? ';' : ','), trinket: text(row.Trinket),
      keystone: text(row.KeystoneRune), primaryTree: text(row.PrimaryTree), secondaryTree: text(row.SecondaryTree),
      spells: list(row.SummonerSpells),
    });
  }
  return out;
}

/** 여러 줄을 한 번에 넣는다 (있으면 갱신). */
async function upsert(db, table, keys, rows, jsonColumns = []) {
  if (!rows.length) return;
  const columns = Object.keys(rows[0]);
  const updates = columns.filter((c) => !keys.includes(c)).map((c) => `"${c}"=EXCLUDED."${c}"`);
  const hasUpdatedAt = table !== 'NgProPlayerGame';
  for (let start = 0; start < rows.length; start += 200) {
    const chunk = rows.slice(start, start + 200);
    const values = [];
    const tuples = chunk.map((row) => `(${columns.map((c) => {
      values.push(row[c]);
      return `$${values.length}${jsonColumns.includes(c) ? '::jsonb' : ''}`;
    }).join(',')})`);
    await db.query(
      `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(',')}) VALUES ${tuples.join(',')}
       ON CONFLICT (${keys.map((k) => `"${k}"`).join(',')}) DO UPDATE SET ${updates.join(',')}${hasUpdatedAt ? ',"updatedAt"=NOW()' : ''}`,
      values,
    );
  }
}

async function syncTournament(db, tournament) {
  const where = (table) => `${table}.OverviewPage=${quote(tournament.overviewPage)}`;
  const games = gameRows(tournament, await query('ScoreboardGames', where('ScoreboardGames'), ['DateTime_UTC', 'GameId']));
  const drafts = games.length ? draftRows(tournament, await query('PicksAndBansS7', where('PicksAndBansS7'), ['GameId', '_ID'])) : [];
  const players = games.length ? playerRows(tournament, await query('ScoreboardPlayers', where('ScoreboardPlayers'), ['GameId', '_ID'])) : [];

  await db.query('BEGIN');
  try {
    await upsert(db, 'NgProTournament', ['overviewPage'], [{ ...tournament }]);
    await upsert(db, 'NgProGame', ['gameId'], games, ['blueStats', 'redStats']);
    await upsert(db, 'NgProDraft', ['gameId'], drafts);
    // 선수 기록은 경기 단위로 통째로 바꾼다 (정정된 기록이 남지 않게).
    if (players.length) {
      await db.query('DELETE FROM "NgProPlayerGame" WHERE "overviewPage"=$1', [tournament.overviewPage]);
      await upsert(db, 'NgProPlayerGame', ['gameId', 'slot'], players);
    }
    await db.query('UPDATE "NgProTournament" SET "gameCount"=$2,"syncedAt"=NOW(),"updatedAt"=NOW() WHERE "overviewPage"=$1',
      [tournament.overviewPage, games.length]);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  }
  return { games: games.length, drafts: drafts.length, players: players.length };
}

/** 이 대회를 지금 다시 받아야 하는가 */
function isDue(mode, tournament, state, today) {
  const end = tournament.dateEnd ?? tournament.dateStart;
  const daysSinceEnd = end ? (Date.parse(today) - Date.parse(end)) / 86400000 : 0;
  const started = !tournament.dateStart || tournament.dateStart <= today;
  if (!started) return false;
  if (!state?.syncedAt) return true;
  // 끝난 지 2주가 지난 뒤에 한 번이라도 받았다면 더 받지 않는다 (기록이 굳은 대회).
  const syncedAfterSettled = end && Date.parse(state.syncedAt) > Date.parse(end) + 14 * 86400000;
  if (syncedAfterSettled) return false;
  if (mode === 'backfill') return daysSinceEnd < 14 || state.gameCount === 0;
  return daysSinceEnd < 14;
}

async function connect() {
  const { loadEnvConfig } = require('@next/env');
  const { Client } = require('pg');
  loadEnvConfig(process.cwd());
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL missing');
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  return db;
}

async function status(db) {
  const one = async (sql) => (await db.query(sql)).rows;
  const totals = (await one(`SELECT (SELECT COUNT(*) FROM "NgProTournament")::int t, (SELECT COUNT(*) FROM "NgProGame")::int g,
    (SELECT COUNT(*) FROM "NgProDraft")::int d, (SELECT COUNT(*) FROM "NgProPlayerGame")::int p,
    (SELECT MIN("playedAt") FROM "NgProGame") a, (SELECT MAX("playedAt") FROM "NgProGame") b`))[0];
  console.log('--- 프로 경기 수집 현황 ---');
  console.log(`대회 ${totals.t}개 / 경기 ${totals.g}판 / 밴픽 ${totals.d}판 / 선수 기록 ${totals.p}줄`);
  if (totals.a) console.log(`기간: ${new Date(totals.a).toISOString().slice(0, 10)} ~ ${new Date(totals.b).toISOString().slice(0, 10)}`);
  for (const row of await one(`SELECT "leagueKey" k, "year" y, COUNT(*)::int t, SUM("gameCount")::int g FROM "NgProTournament" GROUP BY 1,2 ORDER BY 2,1`)) {
    console.log(`  ${row.y} ${String(row.k).padEnd(12)} 대회 ${String(row.t).padStart(2)}개, 경기 ${row.g}판`);
  }
  const size = (await one(`SELECT pg_size_pretty(SUM(pg_total_relation_size(c.oid))) s FROM pg_class c WHERE c.relname IN ('NgProTournament','NgProGame','NgProDraft','NgProPlayerGame')`))[0];
  console.log(`DB 사용량: ${size.s}`);
}

async function check() {
  console.log('--- Leaguepedia 연결 확인 (DB 는 건드리지 않습니다) ---');
  for (const table of Object.keys(WANT)) {
    const fields = await availableFields(table);
    console.log(`✅ ${table}: 항목 ${fields.length}/${WANT[table].length}개 사용 가능`);
  }
  const tournaments = await fetchTournaments();
  console.log(`✅ 수집 대상 대회 ${tournaments.length}개 (${FIRST_YEAR}년~)`);
  const perLeague = {};
  for (const t of tournaments) perLeague[`${t.year} ${t.leagueKey}`] = (perLeague[`${t.year} ${t.leagueKey}`] ?? 0) + 1;
  for (const [key, count] of Object.entries(perLeague)) console.log(`   ${key.padEnd(18)} ${count}개`);
  console.log('--- 대회 목록 (잘못 들어온 대회가 있는지 확인용) ---');
  for (const t of tournaments) console.log(`   [${t.leagueKey}] ${t.dateStart ?? '????-??-??'}  ${t.name}`);
  const sample = [...tournaments].reverse().find((t) => t.dateStart && t.dateStart <= new Date().toISOString().slice(0, 10));
  if (sample) {
    const games = gameRows(sample, await query('ScoreboardGames', `ScoreboardGames.OverviewPage=${quote(sample.overviewPage)}`, ['DateTime_UTC', 'GameId']));
    console.log(`✅ 표본 대회 "${sample.name}": 경기 ${games.length}판`);
    if (games[0]) {
      const g = games[0];
      console.log(`   예) ${g.playedAt} ${g.blueTeam} vs ${g.redTeam}, 패치 ${g.patch}, 승자 ${g.winner}, ${g.lengthMinutes}분`);
      console.log(`       블루 픽 ${g.bluePicks.join(', ')} / 레드 픽 ${g.redPicks.join(', ')}`);
    }
  }
  console.log(`요청 ${requestCount}회 사용. 이 출력 전체를 복사해서 보내주세요.`);
}

async function run(mode) {
  // 같은 수집이 두 번 겹쳐 돌지 않게 한다 (12시간 넘은 잠금은 죽은 것으로 본다).
  try {
    const age = Date.now() - fs.statSync(LOCK).mtimeMs;
    if (age < 12 * 3600000) { console.log('이미 수집이 진행 중입니다. (.naegun-pro-sync.lock)'); return; }
  } catch { /* 잠금 없음 */ }
  fs.writeFileSync(LOCK, String(process.pid));
  const db = await connect();
  try {
    await db.query(SCHEMA);
    log(`대회 목록을 받는 중… (${FIRST_YEAR}년~)`);
    const tournaments = await fetchTournaments();
    const states = new Map((await db.query('SELECT "overviewPage","syncedAt","gameCount" FROM "NgProTournament"')).rows.map((r) => [r.overviewPage, r]));
    const today = new Date().toISOString().slice(0, 10);
    const due = tournaments.filter((t) => isDue(mode, t, states.get(t.overviewPage), today));
    log(`대상 대회 ${tournaments.length}개 중 이번에 받을 대회 ${due.length}개`);
    let games = 0, failed = 0;
    for (let i = 0; i < due.length; i++) {
      const t = due[i];
      try {
        const result = await syncTournament(db, t);
        games += result.games;
        log(`(${i + 1}/${due.length}) [${t.leagueKey}] ${t.name}: 경기 ${result.games}판, 밴픽 ${result.drafts}판, 선수 기록 ${result.players}줄`);
      } catch (error) {
        failed++;
        log(`(${i + 1}/${due.length}) ❌ [${t.leagueKey}] ${t.name}: ${error?.message ?? error}`);
        if (/계속 연결하지 못했습니다/.test(String(error?.message))) break;
      }
      fs.utimesSync(LOCK, new Date(), new Date());
    }
    log(`끝. 이번에 받은 경기 ${games}판, 실패한 대회 ${failed}개, 요청 ${requestCount}회`);
    await status(db);
    if (failed) process.exitCode = 1;
  } finally {
    await db.end().catch(() => {});
    fs.rmSync(LOCK, { force: true });
  }
}

async function main() {
  const mode = process.argv[2] ?? '';
  if (mode === 'check') return check();
  if (mode === 'backfill' || mode === 'daily') return run(mode);
  if (mode === 'status') {
    const db = await connect();
    try { await status(db); } finally { await db.end(); }
    return;
  }
  console.log('사용법: node scripts/naegun-pro-sync.cjs check | backfill | daily | status');
  process.exitCode = 2;
}

if (require.main === module) {
  main().catch((error) => {
    console.error('❌', error?.message ?? error);
    process.exitCode = 1;
  });
}

module.exports = { leagueOf, isDue, championKey, gameRows, draftRows, playerRows, dateTime, date, list, quote, LEAGUES };
