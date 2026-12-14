#!/usr/bin/env node
/**
 * NGG_PRO_LOGOS_V1 — 프로 팀 로고를 Leaguepedia 에서 한 번 받아 public/pro-teams/ 에 저장한다.
 * 사이트는 저장해 둔 파일만 보여준다 (Leaguepedia 를 매번 부르지 않는다).
 *
 *   node scripts/naegun-pro-logos.cjs          새 팀 로고만 받는다
 *   node scripts/naegun-pro-logos.cjs all      전부 다시 받는다
 *   node scripts/naegun-pro-logos.cjs off      로고 표시를 끈다 (목록만 비움, 10분 안에 반영)
 *   node scripts/naegun-pro-logos.cjs status   지금 상태
 *
 * 팀 로고는 각 팀의 상표다. 내려 달라는 요청을 받으면 off 로 바로 끈다.
 */
const fs = require('node:fs');
const path = require('node:path');
const { loadEnvConfig } = require('@next/env');
const { Client } = require('pg');
loadEnvConfig(process.cwd());

const API = process.env.NGG_LP_API || 'https://lol.fandom.com/api.php';
const DELAY_MS = Number(process.env.NGG_LP_DELAY_MS || 8000);
const USER_AGENT = 'NaegunGG-ProSync/1.0 (community site; contact via https://xn--220b355b.com)';
const DIR = path.join(process.cwd(), 'public', 'pro-teams');
const KEY = 'team-logos-v1';
const SIZE = 96;
const BATCH = 20;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (...args) => console.log(new Date().toISOString().slice(11, 19), ...args);
let lastRequestAt = 0;

async function api(params) {
  const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
  for (let attempt = 1; attempt <= 6; attempt++) {
    const wait = lastRequestAt + DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
    let body = null;
    let problem = '';
    try {
      const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
      const text = await response.text();
      try { body = JSON.parse(text); } catch { problem = `HTTP ${response.status}, JSON 이 아닌 응답`; }
    } catch (error) {
      problem = `네트워크 오류: ${error?.message ?? error}`;
    }
    if (body && !body.error) return body;
    if (body?.error) {
      const text = String(body.error.code ?? '') + String(body.error.info ?? '');
      if (!/ratelimit|maxlag|readonly|internal_api_error|timeout/i.test(text)) throw new Error(`Leaguepedia 오류: ${text.slice(0, 200)}`);
      problem = '요청 제한';
    }
    const pause = Math.min(10 * 60000, 30000 * 2 ** (attempt - 1));
    log(`  ⏳ ${problem} → ${Math.round(pause / 1000)}초 뒤 다시 시도 (${attempt}/6)`);
    await sleep(process.env.NGG_LP_API ? 50 : pause);
  }
  throw new Error('Leaguepedia 에 계속 연결하지 못했습니다. 나중에 다시 실행하세요.');
}

/** 위키 제목 비교용: 밑줄=공백, 첫 글자 대문자 */
const titleKey = (title) => { const t = String(title).replace(/_/g, ' ').replace(/\s+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
const slug = (team) => team.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'team';

/** 파일 제목 여러 개의 그림 주소를 한 번에 묻는다. 돌려주는 값: Map(제목 → 주소) */
async function imageUrls(titles) {
  const found = new Map();
  for (let i = 0; i < titles.length; i += BATCH) {
    const chunk = titles.slice(i, i + BATCH);
    const body = await api({ action: 'query', prop: 'imageinfo', iiprop: 'url', iiurlwidth: String(SIZE), titles: chunk.join('|') });
    const pages = Array.isArray(body?.query?.pages) ? body.query.pages : Object.values(body?.query?.pages ?? {});
    for (const page of pages) {
      const info = page?.imageinfo?.[0];
      const url = info?.thumburl || info?.url;
      if (url && page.title) found.set(titleKey(page.title), url);
    }
  }
  return found;
}

async function download(url, base) {
  const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'image/png,image/*;q=0.8' }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const type = String(response.headers.get('content-type') || '');
  const ext = /png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : /jpe?g/.test(type) ? 'jpg' : /svg/.test(type) ? 'svg' : /gif/.test(type) ? 'gif' : '';
  if (!ext) throw new Error(`그림이 아님 (${type || '종류 없음'})`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 100 || bytes.length > 2 * 1024 * 1024) throw new Error(`크기 이상 (${bytes.length}바이트)`);
  const file = `${base}.${ext}`;
  fs.writeFileSync(path.join(DIR, file), bytes);
  return file;
}

(async () => {
  const mode = process.argv[2] || 'new';
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS "NgProStat" ("key" TEXT PRIMARY KEY, "data" JSONB NOT NULL, "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    const save = (data) => db.query(`INSERT INTO "NgProStat" ("key","data") VALUES ($1,$2::jsonb) ON CONFLICT ("key") DO UPDATE SET "data"=EXCLUDED."data","updatedAt"=NOW()`, [KEY, JSON.stringify(data)]);
    const current = (await db.query(`SELECT "data" FROM "NgProStat" WHERE "key"=$1`, [KEY])).rows[0]?.data ?? { logos: {} };

    if (mode === 'off') { await save({ logos: {}, off: true, updatedAt: new Date().toISOString() }); console.log('✅ 팀 로고 표시를 껐습니다. (다시 켜려면 all 로 실행)'); return; }
    if (mode === 'status') { console.log(`팀 로고 ${Object.keys(current.logos ?? {}).length}개 등록됨${current.off ? ' (꺼짐)' : ''}`); return; }

    const teams = (await db.query(`SELECT team, COUNT(*)::int AS games FROM (SELECT "blueTeam" AS team FROM "NgProGame" UNION ALL SELECT "redTeam" FROM "NgProGame") t WHERE team IS NOT NULL AND team <> '' GROUP BY team ORDER BY games DESC`)).rows.map((row) => row.team);
    fs.mkdirSync(DIR, { recursive: true });
    const logos = mode === 'all' ? {} : { ...(current.logos ?? {}) };
    for (const [team, file] of Object.entries(logos)) if (!fs.existsSync(path.join(process.cwd(), 'public', file))) delete logos[team];
    const need = teams.filter((team) => !logos[team]);
    log(`프로 팀 ${teams.length}개, 로고를 받을 팀 ${need.length}개`);
    if (!need.length) { await save({ logos, updatedAt: new Date().toISOString() }); console.log('✅ 새로 받을 로고가 없습니다.'); return; }

    // 1) Leaguepedia 의 로고 파일 이름 규칙: "<팀 이름>logo square.png"
    const guess = new Map(need.map((team) => [team, titleKey(`File:${team}logo square.png`)]));
    const urls = await imageUrls([...guess.values()]);
    const picked = new Map();
    for (const team of need) if (urls.has(guess.get(team))) picked.set(team, urls.get(guess.get(team)));
    log(`  이름 규칙으로 찾음: ${picked.size}/${need.length}`);

    // 2) 못 찾은 팀은 팀 표(Teams)의 Image 항목으로 다시 찾는다
    const rest = need.filter((team) => !picked.has(team));
    if (rest.length) {
      try {
        const byTeam = new Map();
        for (let i = 0; i < rest.length; i += BATCH) {
          const chunk = rest.slice(i, i + BATCH);
          const where = `Teams.Name IN (${chunk.map((team) => `"${team.replace(/\\/g, '').replace(/"/g, '\\"')}"`).join(',')})`;
          const body = await api({ action: 'cargoquery', tables: 'Teams', fields: 'Teams.Name=F0,Teams.Image=F1', where, limit: '500' });
          for (const item of body.cargoquery ?? []) { const row = item.title ?? item; if (row.F0 && row.F1) byTeam.set(row.F0, titleKey(`File:${row.F1}`)); }
        }
        if (byTeam.size) {
          const more = await imageUrls([...new Set(byTeam.values())]);
          for (const [team, title] of byTeam) if (more.has(title)) picked.set(team, more.get(title));
        }
        log(`  팀 표로 추가로 찾음: 합계 ${picked.size}/${need.length}`);
      } catch (error) {
        log(`  ⚠️ 팀 표 조회는 건너뜁니다: ${error.message}`);
      }
    }

    // 3) 내려받기
    let done = 0;
    const used = new Set(Object.values(logos));
    for (const [team, url] of picked) {
      let base = slug(team);
      for (let n = 2; [...used].some((file) => file.startsWith(`/pro-teams/${base}.`)); n++) base = `${slug(team)}-${n}`;
      try {
        const file = await download(url, base);
        logos[team] = `/pro-teams/${file}`;
        used.add(logos[team]);
        done++;
      } catch (error) {
        log(`  ⚠️ ${team}: ${error.message}`);
      }
      await sleep(process.env.NGG_LP_API ? 0 : 400);
    }
    await save({ logos, source: 'Leaguepedia (lol.fandom.com)', updatedAt: new Date().toISOString() });
    const missing = teams.filter((team) => !logos[team]);
    console.log(`✅ 팀 로고 ${done}개 저장 (전체 ${Object.keys(logos).length}/${teams.length}팀)`);
    if (missing.length) console.log(`   로고를 못 찾은 팀 ${missing.length}개: ${missing.slice(0, 25).join(', ')}${missing.length > 25 ? ' …' : ''}`);
  } finally {
    await db.end();
  }
})().catch((error) => { console.error('❌', error.message); process.exitCode = 1; });
