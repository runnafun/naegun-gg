"use client";

/* eslint-disable @next/next/no-img-element */
// NGG_COMP_V2 — 챔피언 검색창: 고르면 그 챔피언 페이지로 간다.
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { matchChampion, searchRank } from "@/app/lib/comp/search";

export type ChampionOption = { name: string; id: string; ko: string };

type Props = { champions: ChampionOption[]; imageBase: string };

export default function ChampionSearch({ champions, imageBase }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const results = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    const hits = champions.filter((c) => matchChampion(q, c.ko, c.name, c.id));
    return hits.sort((a, b) => searchRank(q, a.ko) - searchRank(q, b.ko)).slice(0, 8);
  }, [champions, query]);

  function go(option: ChampionOption | undefined) {
    if (!option) return;
    setOpen(false);
    setQuery("");
    router.push(`/champions/${option.id}`);
  }

  return (
    <div className="ngg-comp-search">
      <input
        type="text"
        value={query}
        placeholder="챔피언 검색 (초성 가능: ㅇㄹ)"
        aria-label="챔피언 검색"
        onChange={(event) => {
          setQuery(event.target.value);
          setCursor(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 150);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setCursor((value) => Math.min(value + 1, results.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setCursor((value) => Math.max(value - 1, 0));
          } else if (event.key === "Enter") go(results[cursor]);
          else if (event.key === "Escape") setOpen(false);
        }}
      />
      {open && results.length > 0 && (
        <ul
          onMouseDown={() => {
            if (blurTimer.current) clearTimeout(blurTimer.current);
          }}
        >
          {results.map((option, index) => (
            <li key={option.id}>
              <button type="button" className={index === cursor ? "on" : ""} onClick={() => go(option)}>
                <img src={`${imageBase}${option.id}.png`} alt="" />
                {option.ko}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
