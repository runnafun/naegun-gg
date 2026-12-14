// NGG_COMP_V2 — 조합 유형 설명 (일반론. 숫자가 아니라 글로 된 안내)
import type { CompType, Role } from "./core";

export const ROLE_KO: Record<Role, string> = { Top: "탑", Jungle: "정글", Mid: "미드", Bot: "원딜", Support: "서폿" };

export const TYPE_INFO: Record<CompType, { summary: string; plan: string }> = {
  돌진: {
    summary: "상대 후방으로 파고들어 한타를 여는 조합",
    plan: "시야와 인원 우위를 만든 뒤 오브젝트 앞에서 먼저 싸움을 거세요.",
  },
  포킹: {
    summary: "대치 구도에서 체력을 깎아 놓고 싸우는 조합",
    plan: "오브젝트 전에 먼저 자리를 잡고 견제하세요. 정면으로 물리면 불리합니다.",
  },
  받아치기: {
    summary: "들어오는 상대를 받아치며 캐리를 지키는 조합",
    plan: "먼저 열지 말고 캐리 주변에서 싸우세요. 정면 한타가 유리합니다.",
  },
  스플릿: {
    summary: "사이드 1대1 압박으로 수적 우위를 만드는 조합",
    plan: "본대는 싸움을 피하고, 사이드 주도권으로 오브젝트와 타워를 교환하세요.",
  },
  픽: {
    summary: "한 명을 먼저 끊고 수적 우위로 굴리는 조합",
    plan: "시야를 장악해 한 명을 끊은 뒤 오브젝트를 가져가세요. 정면 5대5는 피하세요.",
  },
  혼합: {
    summary: "한쪽으로 쏠리지 않은 균형형 조합",
    plan: "상황에 맞춰 싸움 방식을 고를 수 있습니다. 대신 뚜렷한 강점 구간도 없습니다.",
  },
};
