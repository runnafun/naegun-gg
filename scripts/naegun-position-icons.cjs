#!/usr/bin/env node
/**
 * NGG_POS_ICON_V1 — 포지션 아이콘 5개를 받아 public/positions/ 에 저장하고,
 * app/data/position-icons.json 에 사용 여부를 적는다. (빌드 전에 한 번 실행)
 * 받지 못하면 사이트는 글자(탑·정글…)로 보여준다.
 */
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.NGG_CDRAGON || 'https://raw.communitydragon.org/latest/plugins';
const NAMES = { top: 'top', jungle: 'jungle', mid: 'middle', bot: 'bottom', support: 'utility' };
const CANDIDATES = [
  { ext: 'svg', url: (n) => `${BASE}/rcp-fe-lol-static-assets/global/default/svg/position-${n}.svg` },
  { ext: 'png', url: (n) => `${BASE}/rcp-fe-lol-parties/global/default/icon-position-${n}.png` },
  { ext: 'png', url: (n) => `${BASE}/rcp-fe-lol-clash/global/default/assets/images/position-selector/positions/icon-position-${n}.png` },
];
const DIR = path.join(process.cwd(), 'public', 'positions');
const FLAG = path.join(process.cwd(), 'app', 'data', 'position-icons.json');

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  for (const candidate of CANDIDATES) {
    const files = {};
    try {
      for (const [key, name] of Object.entries(NAMES)) {
        const response = await fetch(candidate.url(name), { signal: AbortSignal.timeout(20000) });
        if (!response.ok) throw new Error(`HTTP ${response.status} ${candidate.url(name)}`);
        const bytes = Buffer.from(await response.arrayBuffer());
        const looksRight = candidate.ext === 'svg' ? bytes.toString('utf8', 0, 400).includes('<svg') : bytes.subarray(1, 4).toString() === 'PNG';
        if (!looksRight || bytes.length < 100) throw new Error(`그림이 아님 ${candidate.url(name)}`);
        files[key] = bytes;
      }
    } catch (error) {
      console.log(`  ⚠️ ${error.message}`);
      continue;
    }
    for (const [key, bytes] of Object.entries(files)) fs.writeFileSync(path.join(DIR, `${key}.${candidate.ext}`), bytes);
    fs.writeFileSync(FLAG, `${JSON.stringify({ available: true, ext: candidate.ext })}\n`);
    console.log(`✅ 포지션 아이콘 5개 저장 (${candidate.ext})`);
    return;
  }
  fs.writeFileSync(FLAG, `${JSON.stringify({ available: false, ext: 'svg' })}\n`);
  console.log('⚠️ 포지션 아이콘을 받지 못했습니다. 글자로 표시합니다. (이 출력을 그대로 보내 주세요)');
})();
