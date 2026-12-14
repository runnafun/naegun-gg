// NGG_COMP_V1 — 미리 집계해 둔 프로 통계의 모양 (scripts/naegun-pro-aggregate.cjs 가 만든다)
import type { CompType, Norm, Role } from "./core";

/** [판수, 승수] */
export type Tally = [number, number];

export type ChampionStat = {
  /** 픽 */
  p: number;
  /** 승 */
  w: number;
  /** 밴 */
  b: number;
  /** 포지션별 [판수, 승수] */
  r: Partial<Record<Role, Tally>>;
};

export type CompStats = {
  version: number;
  generatedAt: string;
  source: string;
  games: number;
  recentGames: number;
  from: string;
  to: string;
  recentFrom: string;
  norm: Norm;
  types: Record<CompType, { teams: number; wins: number; byLength: Tally[]; avgLength: number }>;
  matchups: Record<CompType, Partial<Record<CompType, Tally>>>;
  /** 이니시 챔피언 0·1·2·3·4명 이상 */
  engage: Tally[];
  side: { blue: Tally; red: Tally };
  /** 후반 점수 0~2, 3~5, 6~8, 9 이상 */
  scale: Tally[];
  champions: { all: Record<string, ChampionStat>; recent: Record<string, ChampionStat> };
  /** [챔피언A, 챔피언B, 판수, 승수] (같은 팀) */
  pairs: [string, string, number, number][];
  /** [포지션, 챔피언A, 챔피언B, 판수, A의 승수] (맞상대) */
  lanes: [string, string, string, number, number][];
};

export type SimilarGame = {
  gameId: string;
  date: string;
  league: string;
  tournament: string;
  patch: string | null;
  blueTeam: string;
  redTeam: string;
  bluePicks: string[];
  redPicks: string[];
  /** 내 조합과 닮은 쪽: 1 블루, 2 레드 */
  side: 1 | 2;
  overlap: number;
  won: boolean;
  lengthMinutes: number | null;
  vod: string | null;
  blueLogo?: string | null;
  redLogo?: string | null;
};

// ---------- NGG_COMP_V2: 프로 조합 목록, 챔피언 상세 ----------

export type LineupGame = {
  id: string;
  /** 날짜 */
  d: string;
  /** 리그 */
  lg: string;
  /** 대회 이름 */
  t: string;
  /** 패치 */
  pt: string | null;
  /** 블루·레드 팀 이름 */
  b: string;
  r: string;
  /** 블루·레드 픽 [탑, 정글, 미드, 원딜, 서폿] */
  bp: string[];
  rp: string[];
  /** 블루·레드 조합 유형 */
  bt: CompType;
  rt: CompType;
  /** 이긴 쪽: 1 블루, 2 레드 */
  w: 1 | 2;
  len: number | null;
  vod: string | null;
};

export type LineupFile = { version: number; generatedAt: string; games: LineupGame[] };

/** [이름, 판수, 승수] */
export type NameTally = [string, number, number];

export type ChampionBuild = {
  /** recent: 최근 기간 기준, all: 최근 표본이 적어 전체 기간 기준 */
  scope: "recent" | "all";
  n: number;
  w: number;
  /** 평균 킬·데스·어시스트 */
  kda: [number, number, number];
  items: NameTally[];
  /** [핵심 룬, 주 계열, 보조 계열, 판수, 승수] */
  runes: [string, string, string, number, number][];
  /** [스펠, 스펠, 판수, 승수] */
  spells: [string, string, number, number][];
};

export type ChampionRoleDetail = {
  all: Tally;
  recent: Tally;
  build: ChampionBuild;
  /** 맞상대: [상대 챔피언, 판수, 내 승수] */
  vs: NameTally[];
};

export type ChampionGame = {
  d: string;
  t: string;
  role: Role;
  player: string;
  team: string;
  opp: string;
  vs: string;
  win: boolean;
  k: number | null;
  de: number | null;
  a: number | null;
  items: string[];
  rune: string | null;
  spells: string[];
  len: number | null;
};

export type ChampionDetail = {
  version: number;
  name: string;
  id: string;
  roles: Partial<Record<Role, ChampionRoleDetail>>;
  /** 같은 팀으로 자주 나온 챔피언 */
  with: NameTally[];
  games: ChampionGame[];
};
