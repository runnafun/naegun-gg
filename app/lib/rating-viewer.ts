// NGG_RATING_V2 — 별점·한줄평 API 공통: 로그인 회원 / 대상 회원 찾기
import { getSession } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";

/** 로그인한 정상 회원 */
export async function getRatingViewer() {
  const session = await getSession();
  if (!session) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, role: true, status: true },
  });
  if (!user || user.status !== "ACTIVE") return null;
  return { id: user.id, isAdmin: user.role === "ADMIN" || user.role === "SUPER_ADMIN" };
}

export async function findRatingTarget(gameName: unknown, tagLine: unknown) {
  const name = typeof gameName === "string" ? gameName.trim() : "";
  const tag = typeof tagLine === "string" ? tagLine.trim() : "";
  if (!name || !tag || name.length > 40 || tag.length > 20) return null;
  return prisma.riotAccount.findFirst({
    where: {
      gameName: { equals: name, mode: "insensitive" },
      tagLine: { equals: tag, mode: "insensitive" },
      user: { status: { not: "DELETED" } },
    },
    select: { userId: true },
  });
}
