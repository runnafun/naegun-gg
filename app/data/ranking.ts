export type RankingUser = {
  puuid: string;
  frameSku?: string|null;
  gameName: string;
  tagLine: string;
  rank: number;
  summonerName: string;
  profileIcon: string;
  internalRank: string;
  internalRankImage?: string;
  soloTier: string;
  mostChampions: string[];
  winRate: number | null;
};

// NAEGUN_SHOP_V1
