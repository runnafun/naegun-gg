#!/usr/bin/env node
// NGG_PRO_COMPS_V1 — 챔피언 태그로 프로 경기의 조합 유형을 판정해 보고 통계를 출력한다 (읽기 전용)
const fs = require('node:fs');
const path = require('node:path');
const { loadEnvConfig } = require('@next/env');
const { Client } = require('pg');
loadEnvConfig(process.cwd());

const TAGS = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'app/data/champion-tags.json'), 'utf8')).champions;
const TYPES = ['돌진', '포킹', '받아치기', '스플릿', '픽'];
const MIX_GAP = Number(process.env.NGG_MIX_GAP || 0.3);

/** 5명의 태그를 합쳐 유형별 원점수를 만든다 */
function rawScores(champions) {
  const sum = { engage: 0, dive: 0, poke: 0, protect: 0, split: 0, pick: 0, scale: 0 };
  let ad = 0, ap = 0, engagers = 0;
  for (const name of champions) {
    const t = TAGS[name];
    if (!t) return null;
    for (const key of Object.keys(sum)) sum[key] += t[key];
    if (t.damage === 'AD') ad += 1; else if (t.damage === 'AP') ap += 1; else { ad += 0.5; ap += 0.5; }
    if (t.engage >= 2) engagers += 1;
  }
  return {
    scores: [sum.dive + 0.5 * sum.engage, sum.poke, sum.protect + 0.5 * sum.scale, sum.split, sum.pick],
    ad, ap, engagers, scale: sum.scale,
  };
}

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const games = (await db.query(`SELECT g."gameId",g."playedAt",g."leagueKey",g."blueTeam",g."redTeam",g."winner",g."lengthMinutes",g."bluePicks",g."redPicks",
      d."team1" FROM "NgProGame" g LEFT JOIN "NgProDraft" d USING ("gameId") WHERE g."winner" IN (1,2) ORDER BY g."playedAt"`)).rows;
    const teams = [];
    let untagged = 0;
    for (const g of games) {
      const blue = rawScores(g.bluePicks), red = rawScores(g.redPicks);
      if (!blue || !red) { untagged++; continue; }
      teams.push({ g, side: 1, picks: g.bluePicks, ...blue, win: g.winner === 1 }, { g, side: 2, picks: g.redPicks, ...red, win: g.winner === 2 });
    }
    // 유형별 점수를 전체 프로 경기 분포로 표준화한다 (점수 단위가 유형마다 달라서).
    const mean = TYPES.map((_, i) => teams.reduce((a, t) => a + t.scores[i], 0) / teams.length);
    const sd = TYPES.map((_, i) => Math.sqrt(teams.reduce((a, t) => a + (t.scores[i] - mean[i]) ** 2, 0) / teams.length) || 1);
    for (const t of teams) {
      t.z = t.scores.map((s, i) => (s - mean[i]) / sd[i]);
      const order = t.z.map((z, i) => [z, i]).sort((a, b) => b[0] - a[0]);
      t.margin = order[0][0] - order[1][0];
      t.type = t.margin < MIX_GAP ? '혼합' : TYPES[order[0][1]];
      t.second = TYPES[order[1][1]];
    }
    const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1).padStart(5) : '    -');
    const ALL = [...TYPES, '혼합'];
    console.log('=== 1. 판정 기준 ===');
    console.log(`경기 ${games.length}판, 팀 ${teams.length}개 (태그 없는 챔피언이 있어 제외된 경기 ${untagged}판), 혼합 기준 ${MIX_GAP}`);
    console.log('유형별 원점수 평균/표준편차: ' + TYPES.map((n, i) => `${n} ${mean[i].toFixed(2)}/${sd[i].toFixed(2)}`).join('  '));

    console.log('=== 2. 유형별 비중·승률·경기 시간별 승률 ===');
    console.log('유형       팀수   비중   승률  | 28분미만  28~35분  35분이상 | 평균경기시간');
    for (const type of ALL) {
      const rows = teams.filter((t) => t.type === type);
      const wins = rows.filter((t) => t.win).length;
      const bucket = (lo, hi) => { const r = rows.filter((t) => t.g.lengthMinutes >= lo && t.g.lengthMinutes < hi); return `${pct(r.filter((t) => t.win).length, r.length)}%(${String(r.length).padStart(4)})`; };
      const avg = rows.reduce((a, t) => a + (t.g.lengthMinutes || 0), 0) / (rows.length || 1);
      console.log(`${type.padEnd(6, '　')} ${String(rows.length).padStart(5)} ${pct(rows.length, teams.length)}% ${pct(wins, rows.length)}% | ${bucket(0, 28)} ${bucket(28, 35)} ${bucket(35, 999)} | ${avg.toFixed(1)}분`);
    }

    console.log('=== 3. 유형 대 유형 승률 (가로줄 유형이 세로줄 유형을 상대로, 괄호는 판수) ===');
    console.log('          ' + ALL.map((n) => n.padEnd(11, '　')).join(''));
    const byGame = new Map();
    for (const t of teams) { const pair = byGame.get(t.g.gameId) ?? []; pair.push(t); byGame.set(t.g.gameId, pair); }
    for (const a of ALL) {
      const cells = ALL.map((b) => {
        let n = 0, w = 0;
        for (const [x, y] of byGame.values()) {
          if (x.type === a && y.type === b) { n++; if (x.win) w++; }
          if (a !== b && y.type === a && x.type === b) { n++; if (y.win) w++; }
        }
        return a === b ? '     -      ' : `${pct(w, n)}%(${String(n).padStart(3)}) `;
      });
      console.log(`${a.padEnd(6, '　')} ${cells.join('')}`);
    }

    console.log('=== 4. 연도별 유형 비중 (%) ===');
    for (const year of [...new Set(teams.map((t) => new Date(t.g.playedAt).getUTCFullYear()))]) {
      const rows = teams.filter((t) => new Date(t.g.playedAt).getUTCFullYear() === year);
      console.log(`${year}: ` + ALL.map((type) => `${type} ${pct(rows.filter((t) => t.type === type).length, rows.length).trim()}`).join('  '));
    }

    console.log('=== 5. 유형별 실제 조합 예시 (판정이 납득되는지 확인용, 최근 경기 중 점수 차가 큰 것) ===');
    const recent = teams.filter((t) => Date.parse(t.g.playedAt) > Date.parse(teams[teams.length - 1].g.playedAt) - 200 * 86400000);
    for (const type of ALL) {
      const rows = recent.filter((t) => t.type === type).sort((x, y) => (type === '혼합' ? x.margin - y.margin : y.margin - x.margin)).slice(0, 5);
      console.log(`[${type}]`);
      for (const t of rows) console.log(`  ${(t.side === 1 ? t.g.blueTeam : t.g.redTeam).slice(0, 18).padEnd(18)} ${t.picks.join(', ')}  (차 ${t.margin.toFixed(2)}, 2순위 ${t.second}, ${t.win ? '승' : '패'})`);
    }

    console.log('=== 6. 보조 지표 ===');
    const group = (label, keyOf) => {
      const map = new Map();
      for (const t of teams) { const k = keyOf(t); const v = map.get(k) ?? [0, 0]; v[0]++; if (t.win) v[1]++; map.set(k, v); }
      console.log(label + ': ' + [...map.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]))).map(([k, v]) => `${k} ${pct(v[1], v[0]).trim()}%(${v[0]})`).join('  '));
    };
    group('이니시 챔피언 수별 승률', (t) => `${Math.min(t.engagers, 4)}명`);
    group('AD 비중별 승률', (t) => (t.ad >= 4 ? 'AD4+' : t.ad >= 3 ? 'AD3' : t.ad >= 2 ? 'AD2' : 'AD1이하'));
    group('후반 점수별 승률', (t) => (t.scale >= 9 ? '9+' : t.scale >= 6 ? '6~8' : t.scale >= 3 ? '3~5' : '0~2'));
    group('진영별 승률', (t) => (t.side === 1 ? '블루' : '레드'));
    const fp = (year) => { const rows = teams.filter((t) => new Date(t.g.playedAt).getUTCFullYear() === year && t.g.team1 && (t.side === 1 ? t.g.blueTeam : t.g.redTeam) === t.g.team1); return `${year} ${pct(rows.filter((t) => t.win).length, rows.length).trim()}%(${rows.length})`; };
    console.log('밴픽표 팀1(선픽 추정) 승률: ' + [2024, 2025, 2026].map(fp).join('  '));
    console.log('=== 끝. 이 출력 전체를 복사해서 보내주세요 ===');
  } finally {
    await db.end();
  }
})().catch((e) => { console.error('❌', e.message); process.exitCode = 1; });
