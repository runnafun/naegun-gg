import { prisma } from "./prisma";
import { getDiscordAvatarUrl } from "./discord";

export type HomeRankingUser = {
  puuid: string;
  rank: number;
  gameName: string;
  tagLine: string;
  tier: string;
  avatarUrl: string;
};

const DEFAULT_AVATAR = "https://cdn.discordapp.com/embed/avatars/0.png";

// NAEGUN_HOME_DISCORD_AVATAR_V1: the caller supplies the actual live top ten.
export async function getHomeRankingAvatars(puuids: string[]): Promise<Map<string, string>> {
  if (puuids.length === 0) return new Map<string, string>();
  const accounts = await prisma.riotAccount.findMany({
    where: { puuid: { in: puuids }, user: { status: "ACTIVE" } },
    select: {
      puuid: true,
      user: { select: { discordAccount: { select: { discordUserId: true, avatarHash: true } } } },
    },
  });
  return new Map(accounts.map((account) => {
    const discord = account.user.discordAccount;
    const avatar = discord ? getDiscordAvatarUrl(discord) : null;
    const fallback = discord
      ? `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(discord.discordUserId) >> BigInt(22)) % BigInt(6))}.png`
      : DEFAULT_AVATAR;
    return [account.puuid, avatar ? avatar.replace("?size=128", "?size=512") : fallback];
  }));
}
