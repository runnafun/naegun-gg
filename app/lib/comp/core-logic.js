/**
 * NGG_COMP_V1 — 조합 유형 판정의 실제 계산.
 * 사이트(core.ts 를 거쳐)와 집계 스크립트(scripts/naegun-pro-aggregate.cjs)가 이 파일 하나를 같이 쓴다.
 * 타입이 없는 순수 JavaScript 로 둔 이유: 집계 스크립트가 빌드 도구 없이 바로 불러올 수 있어야 해서.
 */
const ROLES = ["Top", "Jungle", "Mid", "Bot", "Support"];
const COMP_TYPES = ["돌진", "포킹", "받아치기", "스플릿", "픽"];
const TAG_KEYS = ["engage", "dive", "poke", "protect", "split", "pick", "scale"];

/** 프로 데이터가 아직 없을 때 쓰는 기본값 (2024~2026 프로 경기 12,098팀 기준) */
const DEFAULT_NORM = {
  mean: [8.33, 4.35, 6.0, 2.58, 5.3],
  sd: [2.45, 1.82, 2.01, 1.44, 2.02],
  mixGap: 0.3,
};

/** 포지션 보정을 반영한 챔피언 태그 */
function tagFor(tags, name, role) {
  const base = tags[name];
  if (!base) return null;
  const override = role && base.roles ? base.roles[role] : undefined;
  const out = {};
  for (const key of TAG_KEYS) out[key] = override && override[key] !== undefined ? override[key] : base[key];
  return out;
}

/** picks 는 [탑, 정글, 미드, 원딜, 서폿] 순서. 빈 자리는 null. */
function teamProfile(tags, picks) {
  const sums = { engage: 0, dive: 0, poke: 0, protect: 0, split: 0, pick: 0, scale: 0 };
  let count = 0;
  let ad = 0;
  let ap = 0;
  let engagers = 0;
  const missing = [];
  picks.slice(0, 5).forEach((name, index) => {
    if (!name) return;
    const tag = tagFor(tags, name, ROLES[index] || null);
    if (!tag) {
      missing.push(name);
      return;
    }
    count += 1;
    for (const key of TAG_KEYS) sums[key] += tag[key];
    const damage = tags[name].damage;
    if (damage === "AD") ad += 1;
    else if (damage === "AP") ap += 1;
    else {
      ad += 0.5;
      ap += 0.5;
    }
    if (tag.engage >= 2) engagers += 1;
  });
  return {
    count,
    sums,
    // [돌진, 포킹, 받아치기, 스플릿, 픽]
    scores: [sums.dive + 0.5 * sums.engage, sums.poke, sums.protect + 0.5 * sums.scale, sums.split, sums.pick],
    ad,
    ap,
    engagers,
    missing,
  };
}

/** 5명이 모두 정해진 팀의 조합 유형. 5명이 아니면 null. */
function classify(profile, norm) {
  if (profile.count !== 5) return null;
  const z = profile.scores.map((score, index) => (score - norm.mean[index]) / (norm.sd[index] || 1));
  const order = z.map((value, index) => [value, index]).sort((a, b) => b[0] - a[0]);
  const margin = order[0][0] - order[1][0];
  return {
    type: margin < norm.mixGap ? "혼합" : COMP_TYPES[order[0][1]],
    second: COMP_TYPES[order[1][1]],
    margin,
    z,
  };
}

/** 승률이 50%와 다르다고 볼 만한가 (표본이 작으면 false) */
function isSignificant(wins, games, minGames) {
  if (games < (minGames === undefined ? 100 : minGames)) return false;
  const z = (wins / games - 0.5) / Math.sqrt(0.25 / games);
  return Math.abs(z) >= 2;
}

module.exports = { ROLES, COMP_TYPES, TAG_KEYS, DEFAULT_NORM, tagFor, teamProfile, classify, isSignificant };
