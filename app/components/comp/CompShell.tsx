// NGG_COMP_V3 — 챔피언·조합 페이지 공통 틀: 기존 페이지와 같은 배경 히어로 + 1440px 본문
import type { ReactNode } from "react";

import Footer from "../Footer";
import Header from "../Header";
import ChampionSearch, { type ChampionOption } from "./ChampionSearch";

import "./comp.css";

type Props = {
  menu: "champions" | "comp";
  title: string;
  description: string;
  champions: ChampionOption[];
  imageBase: string;
  /** 조합 메뉴의 하위 탭 */
  tab?: "lineups" | "check";
  children: ReactNode;
};

export default function CompShell({ menu, title, description, champions, imageBase, tab, children }: Props) {
  return (
    <>
      <Header active={menu} />
      <main className="ngg-comp-page">
        <section className="ngg-comp-hero">
          <div className="ngg-comp-hero-overlay" />
          <div className="ngg-comp-hero-content">
            <h1>{title}</h1>
            <p>{description}</p>
            <ChampionSearch champions={champions} imageBase={imageBase} />
          </div>
        </section>
        <div className="ngg-comp-section">
          <div className="ngg-comp-inner">
            {menu === "comp" && (
              <nav className="ngg-comp-tabs">
                <a href="/comp" className={tab === "lineups" ? "on" : ""}>
                  프로 조합
                </a>
                <a href="/comp/check" className={tab === "check" ? "on" : ""}>
                  조합 체크
                </a>
              </nav>
            )}
            {children}
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
