// NGG_COMP_V2 — 챔피언 검색 (한글, 초성, 영어)
const CHOSEONG = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";

/** 한글 초성만 뽑는다 ("아리" → "ㅇㄹ") */
export function choseong(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.charCodeAt(0) - 0xac00;
    out += code >= 0 && code <= 11171 ? CHOSEONG[Math.floor(code / 588)] : ch;
  }
  return out;
}

export const compact = (text: string) => text.toLowerCase().replace(/[\s'.&]/g, "");

/** 검색어가 챔피언(한국어 이름, 영어 이름, id)에 맞는가 */
export function matchChampion(query: string, ko: string, name: string, id: string): boolean {
  const q = compact(query);
  if (!q) return true;
  return (
    compact(ko).includes(q) ||
    compact(name).includes(q) ||
    compact(id).includes(q) ||
    choseong(ko).replace(/\s/g, "").includes(q)
  );
}

/** 검색 결과 순서: 이름이 검색어로 시작 → 초성이 검색어로 시작 → 그 밖 (같으면 짧은 이름 먼저) */
export function searchRank(query: string, ko: string): number {
  const q = compact(query);
  const name = compact(ko);
  const base = name.startsWith(q) ? 0 : choseong(name).startsWith(q) ? 1 : 2;
  return base * 100 + name.length;
}
