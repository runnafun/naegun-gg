/**
 * NGG_COMP_V1 — 조합 유형 판정 (타입이 붙은 입구).
 * 실제 계산은 core-logic.js 에 있고, 집계 스크립트도 같은 파일을 쓴다.
 * 판정은 추정이다. 화면에는 "추정"으로 표기한다.
 */
import logic from "./core-logic.js";

export const ROLES = ["Top", "Jungle", "Mid", "Bot", "Support"] as const;
export type Role = (typeof ROLES)[number];

export const COMP_TYPES = ["돌진", "포킹", "받아치기", "스플릿", "픽"] as const;
export type BaseCompType = (typeof COMP_TYPES)[number];
export type CompType = BaseCompType | "혼합";
export const ALL_COMP_TYPES: CompType[] = [...COMP_TYPES, "혼합"];

export type TagKey = "engage" | "dive" | "poke" | "protect" | "split" | "pick" | "scale";
export type TagValues = Record<TagKey, number>;

export type ChampionTag = TagValues & {
  id: string;
  ko: string;
  damage: "AD" | "AP" | "MIX";
  roles?: Partial<Record<Role, Partial<TagValues>>>;
};
export type TagTable = Record<string, ChampionTag>;

export type Norm = { mean: number[]; sd: number[]; mixGap: number };

export type TeamProfile = {
  count: number;
  sums: TagValues;
  scores: number[];
  ad: number;
  ap: number;
  engagers: number;
  missing: string[];
};

export type Verdict = { type: CompType; second: BaseCompType; margin: number; z: number[] };

export const DEFAULT_NORM = logic.DEFAULT_NORM as Norm;

/** picks 는 [탑, 정글, 미드, 원딜, 서폿] 순서. 빈 자리는 null. */
export const teamProfile = logic.teamProfile as (
  tags: TagTable,
  picks: (string | null | undefined)[],
) => TeamProfile;

/** 5명이 모두 정해진 팀의 조합 유형. 5명이 아니면 null. */
export const classify = logic.classify as (profile: TeamProfile, norm: Norm) => Verdict | null;

/** 승률이 50%와 다르다고 볼 만한가 (표본이 작으면 false) */
export const isSignificant = logic.isSignificant as (
  wins: number,
  games: number,
  minGames?: number,
) => boolean;

export const percent = (wins: number, games: number): string =>
  games > 0 ? `${((100 * wins) / games).toFixed(1)}%` : "-";
