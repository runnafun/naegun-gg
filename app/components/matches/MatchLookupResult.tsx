import Link from "next/link";
import {frameImage} from "@/app/lib/naegun-shop-products";

import type {
  MatchLookupData,
} from "../../data/matches";

import MatchRuleGuide from
  "./MatchRuleGuide";

// naegun-ranked-teams-view-v1
type Props = {
  match: MatchLookupData;
  draft?: {phase:string;bans:({name:string;image:string;round:number}|null)[]};
  teams?: {
    blue: MatchLookupData["players"];
    red: MatchLookupData["players"];
  };
};

export default function MatchLookupResult({
  match,
  teams,
  draft,
}: Props) {
  return (
    <section className="match-lookup-hero">
      <div className="match-lookup-hero-overlay" />

      <div className="match-lookup-container">
        <div className="match-lookup-heading">
          <h1>{match.code}</h1>

          <span>
            {match.matchType}
            {" · "}
            {match.fearlessType}
          </span>
        </div>

        <section className="match-lookup-rule-area">
          <h2 className="match-lookup-section-title">
            룰 설명
          </h2>

          <MatchRuleGuide
            onlyRuleTitle={
              match.ruleTitle
            }
            onlyRuleKey={
              match.ruleKey
            }
            showHeading={false}
            defaultOpen
          />
        </section>

        {draft&&<section className="match-lookup-rule-area">
          <h2 className="match-lookup-section-title">팀 뽑기 · 밴 금지 안내</h2>
          <p>{draft.phase==='DONE'?'팀 뽑기 완료 · 트래커 연결 후 내전시작':draft.phase==='REVEAL'?'밴 금지 선택 완료':['BAN'].includes(draft.phase)?'팀 배정 완료 · 밴 금지 챔피언 선택 중':'팀 뽑기 진행 중'}</p>
          {['REVEAL','DONE'].includes(draft.phase)&&<div style={{display:'flex',gap:24,flexWrap:'wrap',marginTop:16}}>{draft.bans.filter(b=>b!==null).map((ban,i)=><div key={i} style={{display:'flex',alignItems:'center',gap:12}}><img src={ban.image} alt={ban.name} width={52} height={52}/><strong>{ban.name} · {ban.round}라운드 밴 금지</strong></div>)}{!draft.bans.some(Boolean)&&<p>선택된 밴 금지 챔피언이 없습니다.</p>}</div>}
          <p style={{marginTop:12}}>밴 금지는 해당 챔피언을 금지할 수 없다는 뜻입니다. 플레이 라인은 팀원끼리 정해주세요.</p>
        </section>}
        <section className="match-lookup-players">
          <h2 className="match-lookup-section-title">
            내전 조회결과
          </h2>

          {(teams ? [
            {
              key: "blue",
              label: "블루팀",
              players: teams.blue,
            },
            {
              key: "red",
              label: "레드팀",
              players: teams.red,
            },
          ] : [
            {
              key: "all",
              label: null,
              players: match.players,
            },
          ]).map((group) => (
            <div
              key={group.key}
              className={`match-lookup-team-group match-lookup-team-group--${group.key}`}
            >
              {group.label && (
                <div className="match-lookup-team-label">
                  <strong>{group.label}</strong>
                  <span>{group.players.length}명</span>
                </div>
              )}
              <div className="match-lookup-table">
            <div className="match-lookup-table-header">
              <span>닉네임</span>
              <span>주챔프 / 부챔프</span>
              <span>주포지션</span>
              <span>부포지션</span>
              <span>현재 티어</span>
              <span>탑레이팅</span>
              <span>티어평가도</span>
              <span>최근승률</span>
              <span>내전랭킹</span>
            </div>

            {group.players.map(
              (player) => (
                <div
                  key={player.id}
                  className="match-lookup-table-row"
                >
                  {player.gameName && player.tagLine ? (
                    <Link
                      href={
                        `/profile-search/result?gameName=${encodeURIComponent(
                          player.gameName
                        )}&tagLine=${encodeURIComponent(
                          player.tagLine
                        )}`
                      }
                      className="match-lookup-player match-lookup-player-link"
                    >
                      <div className="match-lookup-profile-image">
                        <img
                          src={
                            player.profileIcon
                          }
                          alt=""
                        />
                        {player.frameSku&&frameImage(player.frameSku)&&<img src={frameImage(player.frameSku)!} loading="lazy" alt="" className="ng-shop-frame-deco"/>}
                      </div>

                      <span>
                        {
                          player.nickname
                        }
                      </span>
                    </Link>
                  ) : (
                    <div className="match-lookup-player">
                      <div className="match-lookup-profile-image">
                        <img
                          src={
                            player.profileIcon
                          }
                          alt=""
                        />
                        {player.frameSku&&frameImage(player.frameSku)&&<img src={frameImage(player.frameSku)!} loading="lazy" alt="" className="ng-shop-frame-deco"/>}
                      </div>

                      <span>
                        {
                          player.nickname
                        }
                      </span>
                    </div>
                  )}

                  <div className="match-lookup-champions">
                    {player.mainChampionImage ? (
                      <>
                        <div className="match-lookup-champion-image">
                          <img
                            src={
                              player.mainChampionImage
                            }
                            alt=""
                          />
                        </div>

                        {player.subChampionImage && (
                          <div className="match-lookup-champion-image">
                            <img
                              src={
                                player.subChampionImage
                              }
                              alt=""
                            />
                          </div>
                        )}
                      </>
                    ) : (
                      <span
                        style={{
                          color:
                            "rgba(255,255,255,.35)",
                        }}
                      >
                        -
                      </span>
                    )}
                  </div>

                  <div className="match-lookup-position">
                    <span>
                      {player.mainRole}
                    </span>
                  </div>

                  <div className="match-lookup-position">
                    <span>
                      {player.subRole}
                    </span>
                  </div>

                  <strong className="match-lookup-current-rank">
                    {
                      player.currentRank
                    }
                  </strong>

                  <span className="match-lookup-top-rating">
                    {
                      player.topRating
                    }
                  </span>

                  <span className="match-lookup-tier-evaluation">
                    {
                      player.tierEvaluation
                    }
                  </span>

                  <strong className="match-lookup-winrate">
                    {player.recentWinRate >= 0
                      ? `${player.recentWinRate}%`
                      : "-"}
                  </strong>

                  <strong className="match-lookup-ranking">
                    {player.internalRanking > 0
                      ? `${player.internalRanking}위`
                      : "-"}
                  </strong>
                </div>
              )
            )}
              </div>
            </div>
          ))}
        </section>
      </div>
    </section>
  );
}

// NAEGUN_SHOP_V1
