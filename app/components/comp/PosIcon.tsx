// NGG_POS_ICON_V1 — 포지션 아이콘 (탑·정글·미드·원딜·서폿)
// 그림은 public/positions/ 에 둔다 (설치할 때 받아 둔다). 없으면 글자로 보여준다.
// 색은 글자색을 따라간다 (CSS mask).
import positionIcons from "@/app/data/position-icons.json";

export type PosKey = "Top" | "Jungle" | "Mid" | "Bot" | "Support";

const FILE: Record<PosKey, string> = { Top: "top", Jungle: "jungle", Mid: "mid", Bot: "bot", Support: "support" };
const KO: Record<PosKey, string> = { Top: "탑", Jungle: "정글", Mid: "미드", Bot: "원딜", Support: "서폿" };

/** 사이트 곳곳의 표기(TOP, JUG, ADC, 서폿 …)를 하나로 맞춘다 */
export function toPosKey(value: string | null | undefined): PosKey | null {
  const v = String(value ?? "").trim().toLowerCase();
  if (["top", "탑"].includes(v)) return "Top";
  if (["jungle", "jug", "jg", "jgl", "정글"].includes(v)) return "Jungle";
  if (["mid", "middle", "미드"].includes(v)) return "Mid";
  if (["bot", "bottom", "adc", "ad", "원딜"].includes(v)) return "Bot";
  if (["support", "sup", "supp", "spt", "utility", "서폿", "서포터"].includes(v)) return "Support";
  return null;
}

type Props = { role: PosKey; size?: number; label?: boolean; className?: string };

export default function PosIcon({ role, size = 18, label = false, className = "" }: Props) {
  if (!positionIcons.available) return <span className={`ngg-pos-text ${className}`}>{KO[role]}</span>;
  const url = `url(/positions/${FILE[role]}.${positionIcons.ext === "png" ? "png" : "svg"})`;
  return (
    <span className={`ngg-pos ${className}`} title={KO[role]}>
      <i
        role="img"
        aria-label={KO[role]}
        style={{ width: size, height: size, WebkitMaskImage: url, maskImage: url }}
      />
      {label && <span>{KO[role]}</span>}
    </span>
  );
}
