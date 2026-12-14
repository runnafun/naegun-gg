// NGG_COMP_V2 — 승률 표기 (서버·클라이언트 공용)
// 50%와 차이가 확인될 때만 색을 붙이고, 표본이 적으면 회색으로 둔다.
import { isSignificant, percent } from "@/app/lib/comp/core";

type Props = { games: number; wins: number; unit?: string; minGames?: number; hideCount?: boolean };

export function rateTone(games: number, wins: number, minGames = 100): "up" | "down" | "flat" | "none" {
  if (games < Math.min(30, minGames)) return "none";
  if (!isSignificant(wins, games, minGames)) return "flat";
  return wins / games >= 0.5 ? "up" : "down";
}

export default function Rate({ games, wins, unit = "판", minGames = 100, hideCount }: Props) {
  if (!games) return <span className="ngg-comp-rate none">-</span>;
  const tone = rateTone(games, wins, minGames);
  return (
    <span className={`ngg-comp-rate ${tone}`}>
      <b>{percent(wins, games)}</b>
      {!hideCount && (
        <small>
          {games.toLocaleString()}
          {unit}
        </small>
      )}
    </span>
  );
}
