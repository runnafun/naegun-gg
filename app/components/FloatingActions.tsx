"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

// 화면 오른쪽 아래에 떠 있는 버튼: 디스코드 서버 참가 / 맨 위로
const DISCORD_INVITE_URL = "https://discord.gg/yyQ9tKzqV";

// 전체 화면을 쓰는 페이지에서는 가리지 않도록 숨긴다.
const HIDDEN_PREFIXES = ["/admin", "/team-draft", "/lotocard"];

export default function FloatingActions() {
  const pathname = usePathname() ?? "";
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 400);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (HIDDEN_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return null;
  }

  const scrollToTop = () => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  };

  return (
    <div className="ngg-float">
      <a
        className="ngg-float-btn ngg-float-discord"
        href={DISCORD_INVITE_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="내전.GG 디스코드 서버 참가"
        title="디스코드 서버 참가"
      >
        <img src="/images/discord.png" alt="" width={30} height={26} />
      </a>

      <button
        type="button"
        className={`ngg-float-btn ngg-float-top${showTop ? " is-visible" : ""}`}
        onClick={scrollToTop}
        aria-label="맨 위로"
        title="맨 위로"
        tabIndex={showTop ? 0 : -1}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 20V5M5.5 11.5 12 5l6.5 6.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}
