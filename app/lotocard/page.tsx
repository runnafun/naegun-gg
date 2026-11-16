import { notFound, redirect } from "next/navigation";
import { getSession } from "../lib/auth";
import { prisma } from "../lib/prisma";
import { getDiscordAvatarUrl } from "../lib/discord";

export const dynamic = "force-dynamic";
export const metadata = { title: "롤토카드 · 관리자 테스트 | 내전.GG", robots: { index: false, follow: false } };

export default async function LotoCardPage() {
  const session = await getSession();
  if (!session) redirect("/");
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, role: true, status: true, discordAccount: true, adminCredential: { select: { username: true } } },
  });
  if (!user || user.status !== "ACTIVE" || !["ADMIN", "SUPER_ADMIN"].includes(user.role)) notFound();
  const profile = JSON.stringify({ id: user.id, name: user.discordAccount?.globalName || user.discordAccount?.username || user.adminCredential?.username || "관리자", avatar: user.discordAccount ? getDiscordAvatarUrl(user.discordAccount) : null }).replace(/</g, "\\u003c");
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin"><title>롤토카드</title><link rel="stylesheet" href="/lotocard/game.css?v=11"><link rel="preconnect" href="https://ddragon.leagueoflegends.com"></head><body><div id="game-root"><div class="loading">롤토카드를 불러오는 중…</div></div><script type="application/json" id="profile">${profile}</script><script type="module" src="/lotocard/main.mjs?v=11"></script></body></html>`;
  return <iframe title="롤토카드 관리자 테스트" srcDoc={html} allow="autoplay; fullscreen" style={{ position: "fixed", inset: 0, width: "100%", height: "100dvh", border: 0, zIndex: 1000, background: "#100b07" }} />;
}
