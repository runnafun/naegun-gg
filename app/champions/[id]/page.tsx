/* eslint-disable @next/next/no-img-element */
// NGG_COMP_V3 — 챔피언 상세: 프로 빌드(아이템·룬·스펠), 맞상대, 같이 나온 챔피언, 최근 프로 경기
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import CompShell from "../../components/comp/CompShell";
import PosIcon from "../../components/comp/PosIcon";
import Rate from "../../components/comp/Rate";
import { findAsset, getCompAssets, type Asset } from "../../lib/comp/assets";
import { ROLES, percent, type Role } from "../../lib/comp/core";
import { CHAMPION_LIST, CHAMPION_TAGS, championNameById, getChampionDetail, getCompStats, getTeamLogos } from "../../lib/comp/server";
import { ROLE_KO } from "../../lib/comp/type-info";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ role?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const name = championNameById((await params).id);
  const ko = name ? CHAMPION_TAGS[name].ko : "챔피언";
  return { title: `${ko} 빌드·카운터 | 내전.GG`, description: `${ko}의 프로 경기 기준 아이템, 룬, 스펠, 맞상대 정보.` };
}

const BOOT_NAME = /boots|greaves|treads|steelcaps|shoes|lucidity|swiftness|crushers|advance|march|spellslinger/i;

function Icon({ asset, size = 32 }: { asset: Asset & { found: boolean }; size?: number }) {
  return asset.found ? (
    <img className="ngg-comp-icon" src={asset.image} alt={asset.ko} title={asset.ko} width={size} height={size} loading="lazy" />
  ) : (
    <span className="ngg-comp-icon text" title={asset.ko} style={{ minWidth: size, height: size }}>
      {asset.ko.slice(0, 6)}
    </span>
  );
}

export default async function ChampionPage({ params, searchParams }: Props) {
  const name = championNameById((await params).id);
  if (!name) notFound();
  const tag = CHAMPION_TAGS[name];
  const [detail, stats, assets, logos] = await Promise.all([getChampionDetail(tag.id), getCompStats(), getCompAssets(), getTeamLogos()]);

  const played = ROLES.filter((role) => detail?.roles[role]).sort(
    (a, b) => (detail!.roles[b]!.all[0] ?? 0) - (detail!.roles[a]!.all[0] ?? 0),
  );
  const wanted = (await searchParams).role;
  const wantedRole = (Array.isArray(wanted) ? wanted[0] : wanted) as Role | undefined;
  const role: Role | null = wantedRole && played.includes(wantedRole) ? wantedRole : played[0] ?? null;
  const data = role ? detail!.roles[role]! : null;
  const build = data?.build ?? null;

  const champ = (other: string) => {
    const t = CHAMPION_TAGS[other];
    return { ko: t?.ko ?? other, id: t?.id ?? other, image: `${assets.championBase}${t?.id ?? "Aatrox"}.png` };
  };
  const overall = stats?.champions.recent[name];
  const checkSlots = ROLES.map((r) => (r === role ? tag.id : "")).join(".");
  const items = (build?.items ?? []).map(([itemName, n, w]) => ({ n, w, asset: findAsset(assets.items, itemName), raw: itemName }));
  const isBoots = (item: (typeof items)[number]) => (item.asset.found ? Boolean(item.asset.boots) : BOOT_NAME.test(item.raw));
  const boots = items.filter(isBoots).slice(0, 4);
  const core = items.filter((item) => !isBoots(item)).slice(0, 10);
  // 카운터: 20판 이상 만난 상대 중 승률이 낮은 순 / 높은 순
  const faced = (data?.vs ?? []).filter(([, n]) => n >= 20);
  const hard = [...faced].sort((x, y) => x[2] / x[1] - y[2] / y[1]).slice(0, 5).filter(([, n, w]) => w / n < 0.5);
  const easy = [...faced].sort((x, y) => y[2] / y[1] - x[2] / x[1]).slice(0, 5).filter(([, n, w]) => w / n > 0.5);
  const share = (n: number) => (build && build.n ? `${((n / build.n) * 100).toFixed(0)}%` : "-");
  const width = (n: number) => ({ width: `${build && build.n ? Math.min(100, (n / build.n) * 100) : 0}%` });

  return (
    <CompShell
      menu="champions"
      title="챔피언 정보를 확인하세요"
      description="프로 경기 기록으로 보는 챔피언별 승률과 빌드, 상성"
      champions={CHAMPION_LIST}
      imageBase={assets.championBase}
    >
      <section className="ngg-comp-champ-head">
        <div className="splash" style={{ backgroundImage: `url(${assets.splashBase}${tag.id}_0.jpg)` }} />
        <img src={`${assets.championBase}${tag.id}.png`} alt="" width={104} height={104} />
        <div className="main">
          <h2>
            {tag.ko}
            <small>{role ? `${ROLE_KO[role]} · 프로 경기 기준` : "프로 경기 기록 없음"}</small>
          </h2>
          <div className="ngg-comp-pills">
            {played.map((r) => (
              <a key={r} href={`/champions/${tag.id}?role=${r}`} className={r === role ? "on" : ""}>
                <PosIcon role={r} size={16} label /> <small>{detail!.roles[r]!.all[0].toLocaleString()}판</small>
              </a>
            ))}
          </div>
        </div>
        {data && build && (
          <dl className="ngg-comp-head-stats">
            <div>
              <dt>승률</dt>
              <dd>
                <Rate games={data.recent[0] || data.all[0]} wins={data.recent[0] ? data.recent[1] : data.all[1]} minGames={60} hideCount />
              </dd>
            </div>
            <div>
              <dt>픽률</dt>
              <dd>{overall && stats?.recentGames ? percent(overall.p, stats.recentGames) : "-"}</dd>
            </div>
            <div>
              <dt>밴률</dt>
              <dd>{overall && stats?.recentGames ? percent(overall.b, stats.recentGames) : "-"}</dd>
            </div>
            <div>
              <dt>평균 KDA</dt>
              <dd>{build.kda.join(" / ")}</dd>
            </div>
          </dl>
        )}
        {role && (
          <div className="ngg-comp-head-links">
            <a href={`/comp/check?a=${checkSlots}`}>이 챔피언으로 조합 체크</a>
            <a href={`/comp?champ=${tag.id}`}>들어간 프로 조합 보기</a>
          </div>
        )}
      </section>

      {!data || !build || !role ? (
        <section className="ngg-comp-card">
          <p className="ngg-comp-empty">수집한 기간에 프로 경기 기록이 없는 챔피언입니다.</p>
        </section>
      ) : (
        <>
          <nav className="ngg-comp-anchors">
            <a href="#build">빌드</a>
            <a href="#counter">카운터</a>
            <a href="#with">챔피언 조합</a>
            <a href="#pro">프로 빌드</a>
            <span>
              {build.scope === "recent"
                ? `최근 프로 ${build.n.toLocaleString()}판 기준`
                : `최근 표본이 적어 전체 기간 ${build.n.toLocaleString()}판 기준 (옛 패치 아이템이 섞일 수 있음)`}
            </span>
          </nav>

          <div className="ngg-comp-layout">
            <div className="ngg-comp-main">
              <section className="ngg-comp-card" id="build">
                <div className="ngg-comp-card-title">
                  <span>{tag.ko} 룬 세팅</span>
                </div>
                <div className="ngg-comp-runes">
                  {build.runes.map(([keystone, primary, secondary, n, w], index) => {
                    const k = findAsset(assets.runes, keystone);
                    const trees = [primary, secondary].filter(Boolean).map((tree) => findAsset(assets.runes, tree));
                    return (
                      <div key={`${keystone}|${primary}|${secondary}`} className={index === 0 ? "top" : ""}>
                        <span className="icons">
                          <Icon asset={k} size={48} />
                          {trees.map((tree) => (
                            <Icon key={tree.ko} asset={tree} size={26} />
                          ))}
                        </span>
                        <strong>
                          {k.ko}
                          <em>{trees.map((tree) => tree.ko).join(" + ")}</em>
                        </strong>
                        <span className="num">
                          <b>{share(n)}</b>
                          <em>{n.toLocaleString()}판 · 픽률</em>
                        </span>
                        <span className="num">
                          <Rate games={n} wins={w} minGames={60} hideCount />
                          <em>승률</em>
                        </span>
                      </div>
                    );
                  })}
                  {build.runes.length === 0 && <p className="ngg-comp-empty">룬 기록이 없습니다.</p>}
                </div>
              </section>

              <section className="ngg-comp-card">
                <div className="ngg-comp-card-title">
                  <span>소환사 주문</span>
                </div>
                <div className="ngg-comp-rows">
                  <div className="head">
                    <span>주문</span>
                    <span>픽률</span>
                    <span>게임 수</span>
                    <span>승률</span>
                  </div>
                  {build.spells.map(([a, b, n, w]) => {
                    // 점멸을 앞에 둔다.
                    const pair = [a, b].sort((x, y) => Number(y === "Flash") - Number(x === "Flash")).map((spell) => findAsset(assets.spells, spell));
                    return (
                      <div key={`${a}|${b}`}>
                        <span className="what">
                          <span className="ngg-comp-icons">
                            <Icon asset={pair[0]} size={32} />
                            <Icon asset={pair[1]} size={32} />
                          </span>
                          <strong>{pair.map((spell) => spell.ko).join(" + ")}</strong>
                        </span>
                        <span className="ngg-comp-bar">
                          <i style={width(n)} />
                          <b>{share(n)}</b>
                        </span>
                        <span className="dim">{n.toLocaleString()}</span>
                        <Rate games={n} wins={w} minGames={60} hideCount />
                      </div>
                    );
                  })}
                </div>
              </section>

              {[
                { title: "핵심 아이템", list: core },
                { title: "신발", list: boots },
              ].map((group) => (
                <section className="ngg-comp-card" key={group.title}>
                  <div className="ngg-comp-card-title">
                    <span>{group.title}</span>
                    {group.title === "핵심 아이템" && <small>경기가 끝났을 때 들고 있던 아이템 기준 (구매 순서는 기록에 없음)</small>}
                  </div>
                  <div className="ngg-comp-rows">
                    <div className="head">
                      <span>아이템</span>
                      <span>픽률</span>
                      <span>게임 수</span>
                      <span>승률</span>
                    </div>
                    {group.list.map((item) => (
                      <div key={item.raw}>
                        <span className="what">
                          <Icon asset={item.asset} size={36} />
                          <strong>{item.asset.ko}</strong>
                        </span>
                        <span className="ngg-comp-bar">
                          <i style={width(item.n)} />
                          <b>{share(item.n)}</b>
                        </span>
                        <span className="dim">{item.n.toLocaleString()}</span>
                        <Rate games={item.n} wins={item.w} minGames={60} hideCount />
                      </div>
                    ))}
                    {group.list.length === 0 && <p className="ngg-comp-empty">기록이 없습니다.</p>}
                  </div>
                </section>
              ))}

              <section className="ngg-comp-card" id="pro">
                <div className="ngg-comp-card-title">
                  <span>프로 빌드</span>
                  <small>프로 선수가 최근 경기에서 실제로 간 룬·주문·아이템</small>
                </div>
                <div className="ngg-comp-pro-games">
                  {(detail?.games ?? []).map((game, index) => {
                    const opp = champ(game.vs);
                    const rune = game.rune ? findAsset(assets.runes, game.rune) : null;
                    return (
                      <div key={index} className={game.win ? "win" : "lose"}>
                        <b>{game.win ? "승" : "패"}</b>
                        <div className="who">
                          <strong>
                            {logos[game.team] && <img className="ngg-comp-team-logo small" src={logos[game.team]} alt="" loading="lazy" />}
                            {game.player} <em>{game.team}</em>
                          </strong>
                          <em>
                            <PosIcon role={game.role} size={12} label /> · {game.t} · {game.d}
                          </em>
                        </div>
                        <div className="vs">
                          <em>vs</em>
                          <img className="ngg-comp-icon round" src={opp.image} alt={opp.ko} title={opp.ko} width={32} height={32} loading="lazy" />
                        </div>
                        <div className="kda">
                          {game.k ?? "-"} / {game.de ?? "-"} / {game.a ?? "-"}
                        </div>
                        <div className="ngg-comp-icons">
                          {rune && <Icon asset={rune} size={30} />}
                          {game.spells.map((spell) => (
                            <Icon key={spell} asset={findAsset(assets.spells, spell)} size={30} />
                          ))}
                        </div>
                        <div className="ngg-comp-icons items">
                          {game.items.map((item) => (
                            <Icon key={item} asset={findAsset(assets.items, item)} size={30} />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            <aside className="ngg-comp-side">
              <section className="ngg-comp-card" id="counter">
                <div className="ngg-comp-card-title">
                  <span>{tag.ko} 카운터</span>
                  <small>{ROLE_KO[role]} 맞상대 · 전체 기간</small>
                </div>
                {[
                  { label: "상대하기 어려운 챔피언", list: hard, tone: "down" },
                  { label: "상대하기 쉬운 챔피언", list: easy, tone: "up" },
                ].map((group) => (
                  <div className="ngg-comp-counter" key={group.label}>
                    <h3>{group.label}</h3>
                    <div>
                      {group.list.map(([other, n, w]) => {
                        const c = champ(other);
                        return (
                          <a key={other} href={`/champions/${c.id}?role=${role}`} title={c.ko}>
                            <img src={c.image} alt={c.ko} width={48} height={48} loading="lazy" />
                            <b className={group.tone}>{percent(w, n)}</b>
                            <em>{n.toLocaleString()}판</em>
                          </a>
                        );
                      })}
                      {group.list.length === 0 && <p>20판 이상 만난 상대 중에는 없습니다.</p>}
                    </div>
                  </div>
                ))}
                <div className="ngg-comp-rows compact">
                  <div className="head">
                    <span>자주 만난 상대</span>
                    <span>게임 수</span>
                    <span>승률</span>
                  </div>
                  {data.vs.slice(0, 8).map(([other, n, w]) => {
                    const c = champ(other);
                    return (
                      <a key={other} href={`/champions/${c.id}?role=${role}`}>
                        <span className="what">
                          <img className="ngg-comp-icon round" src={c.image} alt="" width={30} height={30} loading="lazy" />
                          <strong>{c.ko}</strong>
                        </span>
                        <span className="dim">{n.toLocaleString()}</span>
                        <Rate games={n} wins={w} minGames={60} hideCount />
                      </a>
                    );
                  })}
                  {data.vs.length === 0 && <p className="ngg-comp-empty">맞상대 표본이 부족합니다.</p>}
                </div>
              </section>

              <section className="ngg-comp-card" id="with">
                <div className="ngg-comp-card-title">
                  <span>{tag.ko} 조합</span>
                  <small>같은 팀일 때 · 전체 기간</small>
                </div>
                <div className="ngg-comp-rows compact">
                  <div className="head">
                    <span>같이 나온 챔피언</span>
                    <span>게임 수</span>
                    <span>승률</span>
                  </div>
                  {(detail?.with ?? []).map(([other, n, w]) => {
                    const c = champ(other);
                    return (
                      <a key={other} href={`/comp?champ=${tag.id}.${c.id}`} title="두 챔피언이 같이 나온 프로 조합 보기">
                        <span className="what">
                          <img className="ngg-comp-icon round" src={c.image} alt="" width={30} height={30} loading="lazy" />
                          <strong>{c.ko}</strong>
                        </span>
                        <span className="dim">{n.toLocaleString()}</span>
                        <Rate games={n} wins={w} hideCount />
                      </a>
                    );
                  })}
                  {(detail?.with ?? []).length === 0 && <p className="ngg-comp-empty">표본이 부족합니다.</p>}
                </div>
              </section>
            </aside>
          </div>
        </>
      )}

      <p className="ngg-comp-source">
        프로 경기 데이터 출처:{" "}
        <a href="https://lol.fandom.com" target="_blank" rel="noopener noreferrer">
          Leaguepedia
        </a>{" "}
        (CC BY-SA 3.0). 아이템·룬·주문 그림과 이름: Riot Games Data Dragon.
      </p>
    </CompShell>
  );
}
