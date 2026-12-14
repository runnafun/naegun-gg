/**
 * 탑레이팅(회원이 직접 등록하는 최고 솔로랭크) 검증.
 * - 아이언~다이아몬드: 단계 I~IV, LP는 저장하지 않음(0)
 * - 마스터~챌린저: 단계 없음, 100점 단위 LP
 * 등록된 값은 자동으로 바뀌지 않으며, 재등록이나 관리자 수정으로만 변경된다.
 */
export type TopRating = { tier: string; rank: string | null; lp: number };

const DIVISION_TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND"];
const APEX_TIERS = ["MASTER", "GRANDMASTER", "CHALLENGER"];
const DIVISIONS = ["I", "II", "III", "IV"];
const ARABIC_DIVISIONS: Record<string, string> = { "1": "I", "2": "II", "3": "III", "4": "IV" };
export const TOP_RATING_MAX_APEX_LP = 3000;

export function parseTopRating(input: unknown): TopRating | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as { tier?: unknown; rank?: unknown; lp?: unknown };
  const tier = String(raw.tier ?? "").trim().toUpperCase();

  if (DIVISION_TIERS.includes(tier)) {
    const given = String(raw.rank ?? "").trim().toUpperCase();
    const rank = ARABIC_DIVISIONS[given] ?? given;
    if (!DIVISIONS.includes(rank)) return null;
    return { tier, rank, lp: 0 };
  }

  if (APEX_TIERS.includes(tier)) {
    const lp = Number(raw.lp ?? 0);
    if (!Number.isInteger(lp) || lp < 0 || lp > TOP_RATING_MAX_APEX_LP || lp % 100 !== 0) return null;
    return { tier, rank: null, lp };
  }

  return null;
}
