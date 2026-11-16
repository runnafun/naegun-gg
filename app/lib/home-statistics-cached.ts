import { getHomeStatistics } from "./home-statistics";

type HomeStats = Awaited<ReturnType<typeof getHomeStatistics>>;

const TTL_MS = 5 * 60 * 1000; // 5분
let cached: { at: number; value: HomeStats } | null = null;
let inflight: Promise<HomeStats> | null = null;

export async function getHomeStatisticsCached(): Promise<HomeStats> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  if (!inflight) {
    inflight = getHomeStatistics()
      .then((value) => {
        cached = { at: Date.now(), value };
        return value;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}
