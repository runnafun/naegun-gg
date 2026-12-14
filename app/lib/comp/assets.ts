// NGG_COMP_V2 — 아이템·룬·스펠의 한국어 이름과 그림 (라이엇 Data Dragon, 하루 한 번만 받는다)
// 프로 데이터에는 영어 이름만 있어서, 영어 이름으로 찾아 한국어 이름과 그림 주소를 붙인다.
// 받지 못하면 빈 표를 돌려주고 화면은 영어 이름 글자로만 보여준다.

export type Asset = { ko: string; image: string; boots?: boolean };
export type CompAssets = {
  version: string;
  championBase: string;
  /** 챔피언 큰 그림: `${splashBase}${id}_0.jpg` */
  splashBase: string;
  items: Record<string, Asset>;
  runes: Record<string, Asset>;
  spells: Record<string, Asset>;
};

const CDN = (process.env.NGG_DDRAGON || "https://ddragon.leagueoflegends.com").replace(/\/$/, "");
const FALLBACK_VERSION = "16.19.1";
const DAY_MS = 24 * 60 * 60 * 1000;

/** 이름 비교용: 소문자, 글자와 숫자만 */
export const assetKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

let cached: { expires: number; data: CompAssets } | null = null;
let pending: Promise<CompAssets> | null = null;

async function json<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error(`${url} ${response.status}`);
  return (await response.json()) as T;
}

type ItemFile = { data: Record<string, { name: string; tags?: string[]; maps?: Record<string, boolean>; gold?: { purchasable?: boolean } }> };
type RuneFile = { key: string; name: string; icon: string; slots: { runes: { key: string; name: string; icon: string }[] }[] }[];
type SpellFile = { data: Record<string, { id: string; name: string }> };

async function load(): Promise<CompAssets> {
  const versions = await json<string[]>(`${CDN}/api/versions.json`);
  const version = /^\d+\.\d+\.\d+$/.test(versions[0]) ? versions[0] : FALLBACK_VERSION;
  const data = (locale: string, file: string) => `${CDN}/cdn/${version}/data/${locale}/${file}.json`;
  const [itemEn, itemKo, runeEn, runeKo, spellEn, spellKo] = await Promise.all([
    json<ItemFile>(data("en_US", "item")),
    json<ItemFile>(data("ko_KR", "item")),
    json<RuneFile>(data("en_US", "runesReforged")),
    json<RuneFile>(data("ko_KR", "runesReforged")),
    json<SpellFile>(data("en_US", "summoner")),
    json<SpellFile>(data("ko_KR", "summoner")),
  ]);

  const items: Record<string, Asset> = {};
  // 같은 이름의 아이템이 여러 개면 소환사의 협곡에서 살 수 있는 것을 우선한다.
  const score = (item: ItemFile["data"][string]) => (item.maps?.["11"] ? 2 : 0) + (item.gold?.purchasable ? 1 : 0);
  const best: Record<string, number> = {};
  for (const [id, item] of Object.entries(itemEn.data)) {
    const key = assetKey(item.name.replace(/<[^>]+>/g, ""));
    if (!key || (key in items && best[key] >= score(item))) continue;
    best[key] = score(item);
    items[key] = {
      ko: (itemKo.data[id]?.name ?? item.name).replace(/<[^>]+>/g, ""),
      image: `${CDN}/cdn/${version}/img/item/${id}.png`,
      boots: item.tags?.includes("Boots") || undefined,
    };
  }

  const runes: Record<string, Asset> = {};
  runeEn.forEach((tree, treeIndex) => {
    const treeKo = runeKo[treeIndex];
    runes[assetKey(tree.name)] = { ko: treeKo?.name ?? tree.name, image: `${CDN}/cdn/img/${tree.icon}` };
    tree.slots.forEach((slot, slotIndex) => {
      slot.runes.forEach((rune, runeIndex) => {
        const ko = treeKo?.slots[slotIndex]?.runes[runeIndex]?.name ?? rune.name;
        runes[assetKey(rune.name)] = { ko, image: `${CDN}/cdn/img/${rune.icon}` };
      });
    });
  });

  const spells: Record<string, Asset> = {};
  for (const [id, spell] of Object.entries(spellEn.data)) {
    const key = assetKey(spell.name);
    if (key in spells && !/^Summoner(Flash|Smite|Teleport|Heal|Barrier|Dot|Exhaust|Haste|Boost)$/.test(id)) continue;
    spells[key] = { ko: spellKo.data[id]?.name ?? spell.name, image: `${CDN}/cdn/${version}/img/spell/${id}.png` };
  }

  return { version, championBase: `${CDN}/cdn/${version}/img/champion/`, splashBase: `${CDN}/cdn/img/champion/splash/`, items, runes, spells };
}

export async function getCompAssets(): Promise<CompAssets> {
  if (cached && cached.expires > Date.now()) return cached.data;
  if (pending) return pending;
  pending = load()
    .then((data) => {
      cached = { expires: Date.now() + DAY_MS, data };
      return data;
    })
    .catch((error) => {
      console.error("COMP_ASSETS", error instanceof Error ? error.message : error);
      const data = cached?.data ?? {
        version: FALLBACK_VERSION,
        championBase: `${CDN}/cdn/${FALLBACK_VERSION}/img/champion/`,
        splashBase: `${CDN}/cdn/img/champion/splash/`,
        items: {},
        runes: {},
        spells: {},
      };
      // 실패하면 5분 뒤에 다시 시도한다.
      cached = { expires: Date.now() + 5 * 60 * 1000, data };
      return data;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** 영어 이름으로 한국어 이름·그림을 찾는다. 없으면 영어 이름 그대로 (그림 없음). */
export function findAsset(table: Record<string, Asset>, name: string): Asset & { found: boolean } {
  const hit = table[assetKey(name)];
  return hit ? { ...hit, found: true } : { ko: name, image: "", found: false };
}
