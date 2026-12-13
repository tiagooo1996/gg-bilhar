// GG Bilhar v3.0 (Lote C) — retenção só no cliente, com dados que o
// servidor já manda no getState/home: caixa de entrada do sino e
// tutorial da primeira partida. Nenhuma ação nova no servidor: os
// avisos são derivados do estado atual e o "lido" vive no aparelho
// (localStorage por perfil). Limite honesto: aviso que nasce com o
// app fechado (ex.: prêmio de temporada, presente de admin) não tem
// como aparecer aqui sem uma tabela de notificações no servidor.

export type InboxKind = "daily" | "missions" | "roulette" | "chat" | "event" | "achievements";

export interface InboxItem {
  /** id estável do aviso: muda quando o fato muda (ex.: missões 1 → 2),
   * então um aviso novo volta a contar como não lido. */
  id: string;
  kind: InboxKind;
  count: number;
}

export interface InboxInput {
  canClaimDaily: boolean;
  pendingMissions: number;
  rouletteSpins: number;
  chatUnread: number;
  eventGiftAvailable: boolean;
  achievementsUnlocked: number;
  /** dia local (AAAA-MM-DD) para o aviso diário voltar amanhã */
  todayKey: string;
}

/** Avisos derivados do estado atual, na ordem de importância para o
 * jogador novo: recompensa do dia primeiro, conquistas por último. */
export function deriveInboxItems(input: InboxInput): InboxItem[] {
  const items: InboxItem[] = [];
  if (input.canClaimDaily) items.push({ id: `daily-${input.todayKey}`, kind: "daily", count: 1 });
  if (input.eventGiftAvailable) items.push({ id: `event-gift-${input.todayKey}`, kind: "event", count: 1 });
  if (input.pendingMissions > 0)
    items.push({ id: `missions-${input.pendingMissions}`, kind: "missions", count: input.pendingMissions });
  if (input.chatUnread > 0) items.push({ id: `chat-${input.chatUnread}`, kind: "chat", count: input.chatUnread });
  if (input.rouletteSpins > 0)
    items.push({ id: `roulette-${input.rouletteSpins}`, kind: "roulette", count: input.rouletteSpins });
  if (input.achievementsUnlocked > 0)
    items.push({ id: `achievements-${input.achievementsUnlocked}`, kind: "achievements", count: input.achievementsUnlocked });
  return items;
}

export function unreadInboxCount(items: InboxItem[], seenIds: readonly string[]): number {
  const seen = new Set(seenIds);
  return items.filter((i) => !seen.has(i.id)).length;
}

export const inboxSeenKey = (profileId: number) => `gg-inbox-seen-${profileId}`;

export function readInboxSeen(profileId: number): string[] {
  try {
    const raw = localStorage.getItem(inboxSeenKey(profileId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function saveInboxSeen(profileId: number, ids: readonly string[]): void {
  try {
    // teto de ids guardados: só os mais recentes importam
    localStorage.setItem(inboxSeenKey(profileId), JSON.stringify(ids.slice(-60)));
  } catch {
    // sem localStorage: o selo volta na próxima abertura, sem quebrar
  }
}

// ------------------------------------------------- tutorial 1ª partida --

export const tutorialDoneKey = (profileId: number) => `gg-tutorial-v1-${profileId}`;

/** Tutorial só para quem ainda não jogou nenhuma partida e ainda não
 * viu/pulou o tutorial neste aparelho. Veterano em aparelho novo
 * (matches > 0) nunca vê. */
export function shouldShowTutorial(matches: number, done: boolean): boolean {
  return !done && matches <= 0;
}

export function readTutorialDone(profileId: number): boolean {
  try {
    return localStorage.getItem(tutorialDoneKey(profileId)) === "1";
  } catch {
    return false;
  }
}

export function saveTutorialDone(profileId: number): void {
  try {
    localStorage.setItem(tutorialDoneKey(profileId), "1");
  } catch {
    // sem localStorage: aparece de novo na próxima partida, pulável
  }
}
