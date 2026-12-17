// GG Bilhar — app shell: splash/login, lobby, 3D match screen, shop, profile,
// ranking, tournaments, missions and achievements. Game data (profile, coins,
// inventory, missions) lives on the server via typed actions.

import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
ArrowLeft,
ArrowLeftRight,
Award,
Banknote,
Bell,
Bot,
CalendarCheck,
Check,
ChevronLeft,
Clock,
Copy,
ChevronRight,
Clapperboard,
Coins,
CreditCard,
Crown,
Download,
ExternalLink,
Eye,
EyeOff,
Flag,
Flame,
Gamepad2,
Gem,
Gift,
Globe,
Hand,
Heart,
Home,
Languages,
Loader2,
Lock,
Layers,
LogIn,
Medal,
Megaphone,
MessageCircle,
Music,
Package,
PartyPopper,
Pause,
Puzzle,
Pencil,
Play,
Receipt,
RefreshCw,
RotateCcw,
ScrollText,
Search,
Send,
Settings,
Shield,
ShoppingCart,
Snowflake,
Sparkles,
Sparkle,
Star,
Swords,
Target,
TreePine,
Trophy,
User,
UserMinus,
UserPlus,
Users,
Vibrate,
Volume2,
VolumeX,
Wallet,
X,
Zap,
ZoomIn,
} from "lucide-react";
import { api, clearExpiredSession, getSessionToken, getStoredProfileId, isSessionError, logoutServerSession, SESSION_EXPIRED_EVENT, type ApiRequest, type ApiResponse } from "./api";
import { authErrorMessage, SESSION_EXPIRED_MESSAGE } from "./game/authErrors";
import { isTrustedExternalLink, isTrustedPayLink, openTrustedExternalLink } from "./links";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import {
ACHIEVEMENTS,
AD_TIERS,
AI_LEVELS,
AI_NAMES,
BALL_COLORS,
EXCHANGE_PACKS,
MISSIONS,
PASS_TIERS,
RANK_COLORS,
RANK_FOR_RARITY,
RARITY_COLORS,
RARITY_LABELS,
applyCatalogSync,
avatarByKey,
feltPatternOf,
ballSetColors,
ballSetDisc,
  ballSetGlow,
getShopItems,
itemById,
rankOf,
type CueStats,
type Rarity,
type ShopItem,
} from "./game/catalog";
import { AVATAR_IMAGES, ITEM_IMAGES, PASSE_DRAGON_BANNER } from "./game/itemImages";
import { TROPHY_ART, TROPHY_IMAGES } from "./game/trophyImages";
import { liveStateApplyDecision, liveUiSignature } from "./game/liveView";
import { LiveSocket, type LiveAimMsg } from "./game/liveSocket";
import {
  MIN_PULL_TO_SHOOT,
  POWER_PULL_REST,
  clampPowerPull,
  decidePowerRelease,
  pullFromDrag,
  shotPowerFromPull,
  shouldResetPowerPull,
  type PowerAimSnapshot,
} from "./game/powerCurve";
import {
  TURN_SECONDS,
  clockSecondsLeft,
  localTurnSecondsLeft,
  makeClockAnchor,
  shouldReanchor,
  type LiveClockAnchor,
} from "./game/liveClock";
import mesaHero from "./assets/mesa-preta-premium.webp";
import logoImg from "./assets/logo-gg-bilhar.webp";
import medalhaOuro from "./assets/medalha-ouro.webp";
import medalhaPrata from "./assets/medalha-prata.webp";
import medalhaBronze from "./assets/medalha-bronze.webp";
import bauDropImg from "./assets/bau-drop-gg.webp";
import bauDropAbertoImg from "./assets/bau-drop-gg-aberto.webp";
const SEASON_MEDAL_ART = [medalhaOuro, medalhaPrata, medalhaBronze] as const;
// v2.79 (velocidade): o Painel Admin só carrega quando o dono abre —
// fora do bundle inicial que todo jogador baixa na abertura.
const AdminScreen = lazy(() => import("./Admin").then((m) => ({ default: m.AdminScreen })));
import type {
  PoolGame,
  AbilityState,
  Difficulty,
  GameMode,
  HudState,
  LiveEngineState,
  LiveShotParams,
  LiveShotSettled,
  MatchConfig,
} from "./game/engine";
import { BallSetDots } from "./game/BallSetDots";
import { FrameArt, FxTrailPreview, fxKindOf, type FrameArtKind } from "./game/ShopArt";
// v6.0: grade da loja com foto estática pré-gerada do modelo real
// (ShopPreview, <img> puro, zero WebGL rolando); o 3D vivo girando
// fica só no detalhe do item, em chunk separado.
import { ShopPreview as ItemPreviewLazy } from "./game/ShopPreview";
import { PlayerName, badgeRoleOfProfile, type BadgeRole } from "./game/PlayerName";
// Versão 2.64: idioma PT/EN de toda a interface do jogador (o Admin
// fica em português). `tr()` traduz strings fixas; `getLocale()` dá o
// locale de números e datas no idioma atual.
import { abilityDesc, abilityName, getLang, getLocale, itemBlurb, itemName, LangProvider, orderTitle, seasonLabel, tr, useLang } from "./i18n";
import { fmtCompact, fmtExact } from "./game/compactNumber";
import {
  deriveInboxItems,
  readInboxSeen,
  readTutorialDone,
  saveInboxSeen,
  saveTutorialDone,
  shouldShowTutorial,
  unreadInboxCount,
  type InboxItem,
} from "./retention";

const FIELDS = actionFields<typeof Actions>();

type GameState = ApiResponse<typeof api, "getState">;
type Screen = "lobby" | "shop" | "recarga" | "passe" | "profile" | "ranking" | "tournaments" | "missions" | "achievements" | "ads" | "admin" | "online" | "friends" | "roleta" | "liga" | "natal" | "fragmentos" | "colecao";

// Versão 2.88: todo número exibido no jogo é compacto a partir de
// 1000 — 1K, 1,5K, 12K, 999K, 1M, 2,5M, 1B (pedido do dono). Uma
// função única (game/compactNumber) para perfil, loja, topo,
// recompensas, rank, liga, passe, aposta e estatísticas. O valor
// exato continua em aria-labels/tooltips via fmtExact.
const fmt = (n: number) => fmtCompact(n, getLocale());
/** v3.0 (auditoria M8): texto de catálogo/servidor com número cru
 * ("Acumule 5.000 moedas") é exibido compacto (5K) sem editar a fonte. */
const compactTextNumbers = (text: string): string =>
  text.replace(/\b(\d{1,3}(?:\.\d{3})+)\b/g, (m) => fmt(Number(m.replace(/\./g, ""))));
const fmtK = fmt;
const fmtBrl = (cents: number) =>
  (cents / 100).toLocaleString(getLocale(), { style: "currency", currency: "BRL" });

// ------------------------------------------------- Fragmentos (v3.2) --
type FragmentAward = NonNullable<ApiResponse<typeof api, "spinRoulette">["fragment"]>;
type FragmentCueState = ApiResponse<typeof api, "getFragments">["cues"][number];

/** Aviso de fragmento ganho (pedido do dono): arte do taco, +N e
 * progresso X/Y — usado na roleta, baú, missões, evento e fim da
 * partida online. Nunca mostra percentual de chance. */
function FragmentAwardCard({ award }: { award: FragmentAward | null | undefined }) {
  if (!award) return null;
  const item = itemById(award.cueId);
  const img = ITEM_IMAGES[award.cueId];
  const pct = Math.min(100, Math.round((Math.min(award.progress, award.required) / Math.max(1, award.required)) * 100));
  return (
    <div className="gg-pop mt-3 flex items-center gap-3 rounded-2xl border border-[rgba(168,85,247,0.65)] bg-[linear-gradient(150deg,rgba(124,58,237,0.28),rgba(13,6,32,0.92))] p-3 text-left" role="status" aria-label={tr("Fragmento ganho: {name}", { name: itemName(item) })}>
      {img ? (
        <img src={img} alt="" aria-hidden className="h-16 w-24 shrink-0 rounded-xl object-contain p-1" style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }} />
      ) : (
        <span className="flex h-16 w-24 shrink-0 items-center justify-center rounded-xl bg-black/35 text-purple-300" aria-hidden><Puzzle size={30} /></span>
      )}
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm leading-tight font-black text-white">
          <span className="text-[var(--gold)]">{tr(award.amount === 1 ? "+{n} fragmento" : "+{n} fragmentos", { n: fmt(award.amount) })}</span>
          <span className="min-w-0 break-words">{itemName(item)}</span>
        </p>
        {award.convertedCoins > 0 ? (
          <p className="mt-1 text-xs leading-snug font-bold text-[var(--gold)]">
            {tr("Taco já seu: convertido em +{n} moedas", { n: fmt(award.convertedCoins) })}
          </p>
        ) : award.owned ? (
          <p className="mt-1 text-xs leading-snug font-bold text-[var(--dim)]">{tr("Você já possui este taco.")}</p>
        ) : (
          <>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-black/55" role="progressbar" aria-valuenow={pct} aria-label={tr("Progresso de fragmentos de {name}", { name: itemName(item) })}>
              <div className="h-full rounded-full bg-gradient-to-r from-[#a855f7] via-[#38bdf8] to-[#f5c542]" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1 text-xs font-black text-purple-200 tabular-nums">
              {tr("{a} / {b} fragmentos", { a: fmt(award.progress), b: fmt(award.required) })}
              {award.canForge ? <span className="text-[var(--gold)]"> — {tr("completo! Forje na tela de Fragmentos.")}</span> : null}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function FragmentProgressBar({ amount, required, label }: { amount: number; required: number; label: string }) {
  const pct = Math.min(100, Math.round((Math.min(amount, required) / Math.max(1, required)) * 100));
  return (
    <div>
      <div className="h-2.5 overflow-hidden rounded-full bg-black/55" role="progressbar" aria-valuenow={pct} aria-label={label}>
        <div className="h-full rounded-full bg-gradient-to-r from-[#a855f7] via-[#38bdf8] to-[#f5c542]" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs font-black text-purple-200 tabular-nums">{tr("{a} / {b} fragmentos", { a: fmt(amount), b: fmt(required) })}</p>
    </div>
  );
}

/** Tela de Fragmentos (v3.2): os 9 tacos exclusivos, progresso do
 * servidor, botão Forjar (atômico no servidor) e equipar. */
function FragmentsScreen({ state, back, toast, goRecharge, go }: { state: GameState; back: () => void; toast: (m: string) => void; goRecharge: () => void; go: (s: Screen) => void }) {
  const { profile } = state;
  const queryClient = useQueryClient();
  const fragmentsQ = useQuery({
    queryKey: ["fragments", profile.id],
    queryFn: () => api.getFragments({ profileId: profile.id }),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["fragments", profile.id] });
    void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });
  };
  const forge = useMutation({
    mutationFn: async (cueId: string) => api.forgeCue({ profileId: profile.id, cueId }),
    onSuccess: (r) => {
      const item = itemById(r.cueId);
      toast(
        r.convertedCoins > 0
          ? tr("{name} forjado! Fragmentos restantes viraram +{n} moedas.", { name: itemName(item), n: fmt(r.convertedCoins) })
          : tr("{name} forjado! Ele já está no seu inventário.", { name: itemName(item) }),
      );
      refresh();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Não foi possível forjar agora.")),
  });
  const equip = useMutation({
    mutationFn: async (item: ShopItem) => api.equipItem({ profileId: profile.id, itemId: item.id }),
    onSuccess: (_r, item) => {
      toast(tr("{name} equipado!", { name: itemName(item) }));
      refresh();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao equipar.")),
  });
  const cues: FragmentCueState[] = fragmentsQ.data?.cues ?? [];
  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <ScreenHeader title={tr("Fragmentos de Tacos")} onBack={back} />
      <WalletRow state={state} goRecharge={goRecharge} />
      <div className="gg-panel gg-glow mt-4 p-4">
        <p className="flex items-center gap-2 font-black text-[var(--gold)]"><Puzzle size={19} aria-hidden /> {tr("Tacos exclusivos de fragmentos")}</p>
        <p className="mt-1.5 text-sm leading-relaxed font-semibold text-[var(--dim)]">
          {tr("Estes tacos não estão à venda por moedas nem diamantes. Junte fragmentos e forje o taco quando completar a meta. Fragmento de taco que você já tem vira moedas automaticamente.")}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-[12px] leading-snug font-bold">
          <button type="button" className="rounded-xl border border-[rgba(168,85,247,0.45)] bg-black/30 px-3 py-2.5 text-left" onClick={() => go("roleta")}>{tr("Roleta de Prêmios")}</button>
          <button type="button" className="rounded-xl border border-[rgba(56,189,248,0.45)] bg-black/30 px-3 py-2.5 text-left" onClick={() => go("online")}>{tr("Vitórias online")}</button>
          <button type="button" className="rounded-xl border border-[rgba(245,197,66,0.45)] bg-black/30 px-3 py-2.5 text-left" onClick={() => go("shop")}>{tr("Baú GG na Loja")}</button>
          <button type="button" className="rounded-xl border border-[rgba(74,222,128,0.45)] bg-black/30 px-3 py-2.5 text-left" onClick={() => go("missions")}>{tr("Missões e eventos")}</button>
        </div>
      </div>
      {fragmentsQ.isError ? (
        <div className="mt-4"><QueryErrorState message={tr("Não foi possível carregar seus fragmentos.")} onRetry={() => void fragmentsQ.refetch()} retrying={fragmentsQ.isFetching} /></div>
      ) : fragmentsQ.isPending ? (
        <div className="gg-panel mt-4 p-5 text-center" role="status"><p className="text-sm font-bold text-[var(--dim)]">{tr("Carregando seus fragmentos…")}</p></div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 min-[620px]:grid-cols-2">
          {cues.map((cueState) => {
            const item = itemById(cueState.cueId);
            const img = ITEM_IMAGES[item.id];
            const equipped = profile.equippedCue === item.id;
            const missing = Math.max(0, cueState.required - cueState.amount);
            return (
              <article key={item.id} className={`gg-panel gg-shop-card gg-rarity-${item.rarity} flex min-w-0 flex-col overflow-hidden`} style={cueState.canForge ? { borderColor: "rgba(245,197,66,0.75)" } : undefined}>
                <div className="relative" style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}>
                  {img ? <img src={img} alt={tr("Arte de {name}", { name: itemName(item) })} className="aspect-[3/2] w-full object-contain" loading="lazy" /> : <div className="flex aspect-[3/2] items-center justify-center text-purple-300"><Puzzle size={54} aria-hidden /></div>}
                  <span className="absolute top-2 left-2 flex h-9 w-9 items-center justify-center rounded-lg text-xl font-black italic" style={{ background: "rgba(5,2,12,0.72)", color: RANK_COLORS[rankOf(item)], border: `2px solid ${RANK_COLORS[rankOf(item)]}` }} aria-label={`Rank ${rankOf(item)}`}>{rankOf(item)}</span>
                  <span className="absolute top-2 right-2 flex items-center gap-1 rounded-md border border-[rgba(168,85,247,0.7)] bg-black/65 px-1.5 py-0.5 text-[10px] font-black tracking-wide text-purple-200 uppercase"><Puzzle size={11} aria-hidden />{tr("Fragmentos")}</span>
                </div>
                <div className="flex flex-1 flex-col p-3.5">
                  <p className="text-base leading-snug font-black break-words">{itemName(item)}</p>
                  <span className="mt-1 inline-flex w-fit rounded-md px-1.5 py-0.5 text-[10px] font-black whitespace-nowrap uppercase" style={{ color: RARITY_COLORS[item.rarity], border: `1px solid ${RARITY_COLORS[item.rarity]}` }}>{tr(RARITY_LABELS[item.rarity])}</span>
                  <p className="mt-1.5 text-xs leading-relaxed font-semibold text-[var(--dim)]">{itemBlurb(item)}</p>
                  {item.stats && <div className="mt-2.5"><StatBars stats={item.stats} compact /></div>}
                  {item.ability && (
                    <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug font-bold" style={{ color: item.ability.color }}>
                      <Zap size={13} className="mt-0.5 shrink-0" fill="currentColor" aria-hidden />
                      <span className="min-w-0"><strong>{abilityName(item.ability)}</strong> — {abilityDesc(item.ability)}</span>
                    </p>
                  )}
                  <div className="mt-3">
                    {cueState.owned ? (
                      <p className="flex items-center gap-1.5 text-sm font-black text-green-400"><Check size={16} aria-hidden /> {tr("No seu inventário")}</p>
                    ) : (
                      <FragmentProgressBar amount={cueState.amount} required={cueState.required} label={tr("Progresso de fragmentos de {name}", { name: itemName(item) })} />
                    )}
                    <p className="mt-1 text-[11px] leading-snug font-semibold text-[var(--dim)]">
                      {cueState.owned
                        ? tr("Fragmentos novos deste taco viram +{n} moedas cada.", { n: fmt(cueState.dupCoins) })
                        : cueState.active
                          ? tr("Meta de forja: {n} fragmentos.", { n: fmt(cueState.required) })
                          : tr("Este taco não está caindo nas fontes agora, mas seu progresso fica guardado.")}
                    </p>
                  </div>
                  <div className="mt-auto pt-3">
                    {equipped ? (
                      <span className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-green-400/50 bg-green-500/15 px-3 py-2.5 text-sm font-black text-green-300"><Check size={16} aria-hidden /> {tr("Equipado")}</span>
                    ) : cueState.owned ? (
                      <button type="button" className="gg-btn-primary min-h-11 w-full px-3 py-2.5 text-sm disabled:opacity-45" disabled={equip.isPending} onClick={() => equip.mutate(item)}>{tr("Equipar {name}", { name: itemName(item) })}</button>
                    ) : cueState.canForge ? (
                      <button type="button" className="gg-btn-gold flex min-h-11 w-full items-center justify-center gap-1.5 px-3 py-2.5 text-sm disabled:opacity-45" disabled={forge.isPending} onClick={() => forge.mutate(item.id)}><Puzzle size={16} aria-hidden /> {forge.isPending ? tr("Forjando…") : tr("Forjar {name}", { name: itemName(item) })}</button>
                    ) : (
                      <span className="flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] bg-black/30 px-3 py-2.5 text-center text-sm font-black text-[var(--dim)]">{tr("Faltam {n} fragmentos", { n: fmt(missing) })}</span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Fotos com requisito (Versão 2.60): texto do requisito para exibir
// na loja e no perfil — o desbloqueio de verdade é do servidor
// (state.unlockedPhotos); aqui é só exibição.
function photoRequirementText(item: ShopItem, onlineWins: number): string | null {
  if (item.ownerOnly) return tr("Exclusiva do dono");
  if (item.staffOnly) return tr("Exclusiva para moderadores");
  if (item.unlockOnlineWins)
    return tr("{a} / {b} vitórias online", { a: onlineWins, b: item.unlockOnlineWins });
  return null;
}

// Sensibilidade da mira (v2.65; escala recalibrada na v4.0 a pedido
// do dono — vídeo do Roberto oscilando em volta da bola 8):
// "baixa" bem baixa mesmo ≈ 0,07°/px (100px ≈ 7°, ajuste fino),
// "normal" ≈ 0,34°/px (100px ≈ 34°), "alta" ≈ 0,76°/px
// (100px ≈ 76°). Fatores e medição em aimDrag.ts.
export type AimSensitivity = "baixa" | "normal" | "alta";
export const AIM_SENSITIVITY_FACTORS: Record<AimSensitivity, number> = {
  baixa: 0.1,
  normal: 0.5,
  alta: 1.1,
};
export const AIM_SENSITIVITY_KEY = "gg-aim-sens";
export function readAimSensitivity(): AimSensitivity {
  try {
    const v = localStorage.getItem(AIM_SENSITIVITY_KEY);
    if (v === "baixa" || v === "normal" || v === "alta") return v;
    // migração do controle antigo (Normal/Fina): "fina" vira "baixa"
    if (localStorage.getItem("gg-aim") === "fina") return "baixa";
  } catch {
    // sem localStorage: padrão
  }
  return "normal";
}
export function saveAimSensitivity(v: AimSensitivity): void {
  try {
    localStorage.setItem(AIM_SENSITIVITY_KEY, v);
  } catch {
    // sem localStorage: vale só nesta sessão
  }
}

export function AvatarBadge({
  avatarKey,
  size = 44,
  frame = "transparent",
  frameArt,
  photoUrl,
  crown = false,
  christmas = false,
}: {
  avatarKey: string;
  size?: number;
  frame?: string;
  /** Arte desenhada da moldura equipada (item.frameArt do catálogo):
   * anel de diamantes da Dragon, medalha, neon, elite, prisma,
   * guirlanda de Natal, coroa — desenhada em volta do avatar/foto.
   * Quando presente, substitui a coroa/guirlanda simples (crown/
   * christmas), que já fazem parte da arte. */
  frameArt?: FrameArtKind;
  /** The player's own uploaded photo; when set it replaces the preset
   * avatar art everywhere the badge is shown. */
  photoUrl?: string;
  /** Moldura com coroa (ex.: Moldura Dourada da Coroa): uma coroinha
   * dourada sobre o anel, sem emoji — ícone Lucide. */
  crown?: boolean;
  /** Moldura Natalina (Versão 2.72): guirlanda verde com bolinhas
   * vermelhas e douradas em volta do anel. */
  christmas?: boolean;
}) {
  const a = avatarByKey(avatarKey);
  const Icon = a.icon;
  // v5.5 (print do dono: "foto não se encaixa na moldura"): toda
  // moldura desenhada é um anel CIRCULAR — com moldura equipada a
  // foto/avatar é recortado em círculo do mesmo diâmetro do miolo
  // do anel, senão os cantos da foto quadrada vazam para fora.
  const framed = !!frameArt && frameArt !== "none";
  const badgeRadius = framed ? "50%" : undefined;
  let badge: React.ReactNode;
  // Foto do jogo equipada (Versão 2.59b): o avatarKey "foto-..." vence
  // a foto enviada antes — sem isso, quem já tinha enviado foto nunca
  // veria a foto do jogo que escolheu, porque photoUrl tinha
  // prioridade sobre o avatar em todo lugar. Avatar comum continua
  // perdendo para a foto enviada, como antes.
  if (photoUrl && !avatarKey.startsWith("foto-")) {
    badge = (
      <img
        src={photoUrl}
        alt={tr("Foto de perfil do jogador")}
        className="block shrink-0 rounded-full object-cover object-center"
        style={{
          width: size,
          height: size,
          borderRadius: badgeRadius,
          border: `2.5px solid ${frame}`,
          boxShadow: "inset 0 -6px 12px rgba(0,0,0,0.35), 0 2px 6px rgba(0,0,0,0.4)",
          background: a.bg,
        }}
      />
    );
  } else if (AVATAR_IMAGES[avatarKey]) {
    const avatarImg = AVATAR_IMAGES[avatarKey]!;
    const isGamePhoto = avatarKey.startsWith("foto-");
    badge = (
      <img
        src={avatarImg}
        alt={isGamePhoto ? tr("Foto de perfil do jogo") : tr("Avatar {label}", { label: tr(a.label) })}
        className={`block shrink-0 object-cover object-center ${isGamePhoto && !framed ? "rounded-[22%]" : "rounded-full"}`}
        style={{
          width: size,
          height: size,
          borderRadius: badgeRadius,
          border: `2.5px solid ${frame}`,
          boxShadow: "inset 0 -6px 12px rgba(0,0,0,0.35), 0 2px 6px rgba(0,0,0,0.4)",
          background: a.bg,
        }}
      />
    );
  } else {
    badge = (
      <div
        className="flex shrink-0 items-center justify-center overflow-hidden rounded-full text-white"
        style={{
          width: size,
          height: size,
          borderRadius: badgeRadius,
          background: a.bg,
          border: `2.5px solid ${frame}`,
          boxShadow: "inset 0 -6px 12px rgba(0,0,0,0.35), inset 0 4px 8px rgba(255,255,255,0.18)",
        }}
        aria-label={tr("Avatar {label}", { label: tr(a.label) })}
      >
        <Icon size={Math.round(size * 0.58)} strokeWidth={2.2} aria-hidden />
      </div>
    );
  }
  if (frameArt && frameArt !== "none") {
    // v5.5: encaixe exato foto↔moldura. Nas artes VIP/Neon GG o
    // miolo transparente é ~61–69% do canvas e a imagem entra a
    // 151%/134% da caixa do FrameArt — para o miolo ter EXATAMENTE
    // o diâmetro da foto, o FrameArt entra a 108% do tamanho dela,
    // centrado; coroa/placa transbordam e esse transbordo vira
    // margem reservada (antes a margem era menor que o transbordo:
    // a moldura era cortada pelo cartão e invadia o nome).
    const photoFrame = frameArt === "vip" || frameArt === "neon-gg";
    const frameSize = photoFrame ? Math.round(size * 1.08) : size + 8;
    // transbordo real da arte: coroa/placa pesam no vertical, nas
    // laterais o anel é mais justo — margem assimétrica reserva só
    // o necessário e não empurra o nome para a linha de baixo.
    const overflowY = photoFrame
      ? Math.ceil(((frameArt === "vip" ? 1.51 : 1.34) * frameSize - size) / 2) + 2
      : 4;
    const overflowX = photoFrame ? Math.ceil(size * 0.19) + 2 : 4;
    return (
      <span
        className="relative inline-flex shrink-0"
        style={{ width: size, height: size, margin: `${overflowY}px ${overflowX}px` }}
      >
        {badge}
        <span
          aria-hidden
          className="pointer-events-none absolute"
          style={{
            left: "50%",
            top: "50%",
            width: frameSize,
            height: frameSize,
            transform: "translate(-50%, -50%)",
          }}
        >
          <FrameArt kind={frameArt} size={frameSize} />
        </span>
      </span>
    );
  }
  if (christmas) {
    // guirlanda: anel verde tracejado + 8 bolinhas (vermelho/ouro)
    // sobre o anel do avatar — CSS puro, sem imagem e sem emoji
    const dot = Math.max(4, Math.round(size * 0.11));
    return (
      <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
        {badge}
        <span
          aria-hidden
          className={`pointer-events-none absolute ${avatarKey.startsWith("foto-") ? "rounded-[24%]" : "rounded-full"}`}
          style={{ inset: -2, border: "3px dashed #16a34a", filter: "drop-shadow(0 0 3px rgba(34,197,94,0.8))" }}
        />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, i) => (
          <span
            key={deg}
            aria-hidden
            className="pointer-events-none absolute rounded-full"
            style={{
              width: dot,
              height: dot,
              left: "50%",
              top: "50%",
              marginLeft: -dot / 2,
              marginTop: -dot / 2,
              background: i % 2 === 0 ? "#ef4444" : "#f5c542",
              boxShadow: `0 0 5px ${i % 2 === 0 ? "rgba(239,68,68,0.9)" : "rgba(245,197,66,0.9)"}`,
              transform: `rotate(${deg}deg) translateY(${-(size / 2 + 1)}px)`,
            }}
          />
        ))}
      </span>
    );
  }
  if (!crown) return badge;
  // a coroa senta sobre o topo do anel, centralizada
  return (
    <span className="relative inline-flex shrink-0" style={{ paddingTop: Math.round(size * 0.16) }}>
      {badge}
      <Crown
        size={Math.round(size * 0.42)}
        className="absolute top-0 left-1/2 -translate-x-1/2 text-[#f5c542]"
        fill="#f5c542"
        strokeWidth={2}
        aria-label={tr("Moldura Dourada da Coroa")}
      />
    </span>
  );
}

function BallDot({ n, size = 18, colors = BALL_COLORS, disc = "#f8f7f2" }: { n: number; size?: number; colors?: Record<number, string>; disc?: string }) {
  const color = colors[n] ?? "#888";
  const striped = n >= 9;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-black"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.5,
        letterSpacing: n >= 10 ? "-0.06em" : undefined,
        color: "#0a0a10",
        background: striped
          ? `linear-gradient(180deg, #ffffff 32%, ${color} 32%, ${color} 68%, #ffffff 68%)`
          : `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.28), rgba(255,255,255,0) 55%), ${color}`,
        border: "1px solid rgba(0,0,0,0.5)",
        boxShadow: "inset -2px -3px 4px rgba(0,0,0,0.35), inset 2px 3px 4px rgba(255,255,255,0.3), 0 1px 3px rgba(0,0,0,0.5)",
      }}
      role="img"
      aria-label={tr("Bola {n}", { n })}
    >
      <span
        className="flex items-center justify-center rounded-full"
        style={{ width: size * 0.56, height: size * 0.56, background: disc, lineHeight: 1, border: "1px solid rgba(10,10,16,0.45)" }}
      >
        {n}
      </span>
    </span>
  );
}

// An unfilled tray circle on a match plate, exactly like the reference
// game: a dark, slightly recessed disc with NO ball and NO number. A real
// BallDot takes its place only when a ball is actually pocketed.
function EmptySlot({ size = 18 }: { size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full"
      style={{
        width: size,
        height: size,
        background: "radial-gradient(circle at 50% 38%, rgba(56,72,140,0.55), rgba(4,7,16,0.95) 72%)",
        border: "1px solid rgba(150,180,255,0.5)",
        boxShadow: "inset 0 2px 5px rgba(0,0,0,0.8), inset 0 -1px 2px rgba(255,255,255,0.12)",
      }}
      aria-hidden
    />
  );
}

function Logo({ compact = false, inline = false }: { compact?: boolean; inline?: boolean }) {
  // Versão 2.15: the official artwork the owner sent — golden GG with the
  // crown on top, crossed cues behind, the 8 ball on the second G and
  // BILHAR underneath. The JPG's checkerboard was cut out into real
  // transparency (asset logo-gg-bilhar.webp), so the art sits straight
  // on the game's dark background wherever the logo appears: the lobby
  // lockup (inline, large), the splash and the compact screen headers.
  if (inline) {
    return (
      <img
        src={logoImg}
        alt="GG Bilhar"
        width={150}
        height={149}
        className="gg-float select-none"
        style={{ filter: "drop-shadow(0 10px 22px rgba(0,0,0,0.55)) drop-shadow(0 0 26px rgba(168,85,247,0.35))" }}
        draggable={false}
      />
    );
  }
  return (
    <div className="flex flex-col items-center select-none">
      <img
        src={logoImg}
        alt="GG Bilhar"
        width={compact ? 92 : 208}
        height={compact ? 91 : 206}
        className={compact ? undefined : "gg-float"}
        style={{ filter: "drop-shadow(0 10px 22px rgba(0,0,0,0.55)) drop-shadow(0 0 26px rgba(168,85,247,0.35))" }}
        draggable={false}
      />
      {!compact && (
        <p className="mt-1 text-[13px] font-semibold text-[var(--dim)] italic">{tr("Sua mira. Sua estratégia. Sua vitória.")}</p>
      )}
    </div>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-6" role="dialog" aria-label={title} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {/* Versão 2.63: painel sólido (gg-panel-solid) — o gg-panel
          começa com roxo a 28% de opacidade e a tela de trás aparecia
          por trás do modal no print do dono. */}
      <div className="gg-panel-solid gg-pop max-h-[86dvh] w-full max-w-lg overflow-y-auto rounded-b-none p-5 sm:rounded-b-[14px]">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="min-w-0 flex-1 text-lg font-black">{title}</h2>
          <button type="button" onClick={onClose} aria-label={tr("Fechar")} className="gg-btn-ghost flex h-11 w-11 shrink-0 items-center justify-center">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Toast({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-4">
      <div className="gg-panel gg-pop px-4 py-2.5 text-sm font-bold" role="status">
        {msg}
      </div>
    </div>
  );
}

/** v3.0 (auditoria M6/G8): padrão único de erro de consulta — nunca
 * mentir, sumir nem travar em "Carregando…": mensagem clara de
 * jogador + botão de tentar de novo. */
function QueryErrorState({ message, onRetry, retrying = false }: { message: string; onRetry: () => void; retrying?: boolean }) {
  return (
    <div className="gg-panel mt-4 p-5 text-center" role="alert">
      <p className="font-black">{message}</p>
      <p className="mt-1 text-sm font-semibold text-[var(--dim)]">{tr("Confira sua conexão e tente de novo.")}</p>
      <button type="button" className="gg-btn-primary mt-3 inline-flex items-center gap-2 px-5 py-2.5 text-sm disabled:opacity-50" onClick={onRetry} disabled={retrying}>
        <RefreshCw size={15} aria-hidden /> {retrying ? tr("Carregando…") : tr("Tentar de novo")}
      </button>
    </div>
  );
}

// ------------------------------------------- Avisos + Baú drop --
// Pedido do dono: painel de aviso global (ele manda, aparece para
// todos; fechar grava no servidor e não volta) e baú drop flutuante
// pequeno na home/lobby com contagem regressiva — tocar abre, o
// prêmio entra na hora e o baú some para quem pegou. O overlay só é
// montado fora da partida (o AppShell troca a árvore inteira pelo
// GameScreen durante o jogo), então nada cobre a mesa: quem está
// jogando vê ao voltar ao lobby. Polling leve de 20s só nesta tela.
type HomeBroadcast = ApiResponse<typeof api, "getHomeNotices">["broadcasts"][number];
type HomeChestDrop = ApiResponse<typeof api, "getHomeNotices">["drops"][number];
type DropClaimPrize = ApiResponse<typeof api, "claimChestDrop">;

function dropCountdownLabel(expiresAt: number, nowMs: number): string {
  const left = Math.max(0, Math.floor((expiresAt - nowMs) / 1000));
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function HomeNoticesOverlay({ profileId, toast, hidden = false }: { profileId: number; toast: (m: string) => void; hidden?: boolean }) {
  const queryClient = useQueryClient();
  const [dismissedIds, setDismissedIds] = useState<ReadonlySet<number>>(new Set());
  const [claimedIds, setClaimedIds] = useState<ReadonlySet<number>>(new Set());
  const [openingDropId, setOpeningDropId] = useState<number | null>(null);
  const [prize, setPrize] = useState<DropClaimPrize | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  // v4.9 (auditoria): timer da revelação com cleanup — sem isso ele
  // disparava depois de desmontar (setState em componente morto).
  const revealTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(revealTimerRef.current), []);
  const noticesQ = useQuery({
    queryKey: ["home-notices", profileId],
    queryFn: () => api.getHomeNotices({ profileId }),
    refetchInterval: 20_000,
  });
  const broadcasts = (noticesQ.data?.broadcasts ?? []).filter((b) => !dismissedIds.has(b.id));
  const broadcast: HomeBroadcast | undefined = broadcasts[0];
  const drops = (noticesQ.data?.drops ?? []).filter(
    (d) => !claimedIds.has(d.id) && d.expiresAt > nowMs,
  );
  const drop: HomeChestDrop | undefined = drops[0];
  // Texto da frase do prêmio vem do catálogo de frases (só busca se
  // o baú no ar ou o prêmio aberto for uma frase).
  const phrasesQ = useQuery({
    queryKey: ["quick-phrases", profileId],
    queryFn: () => api.getQuickPhrases({ profileId }),
    enabled: drop?.rewardKind === "phrase" || prize?.rewardKind === "phrase",
  });
  const phraseText = (phraseId: string) =>
    phrasesQ.data?.phrases.find((ph) => ph.id === phraseId)?.text ?? "";

  // Contagem regressiva do baú (1s, só enquanto há baú na tela).
  useEffect(() => {
    if (!drop) return;
    setNowMs(Date.now());
    const iv = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(iv);
  }, [drop?.id]);

  const dismiss = useMutation({
    mutationFn: (broadcastId: number) => api.dismissBroadcast({ profileId, broadcastId }),
    onError: () => {
      // sem rede o aviso volta no próximo polling — honesto, sem travar
      void queryClient.invalidateQueries({ queryKey: ["home-notices", profileId] });
    },
  });
  const closeBroadcast = (b: HomeBroadcast) => {
    setDismissedIds((prev) => new Set(prev).add(b.id));
    dismiss.mutate(b.id);
  };

  const claim = useMutation({
    mutationFn: (dropId: number) => api.claimChestDrop({ profileId, dropId }),
    onSuccess: (result, dropId) => {
      setClaimedIds((prev) => new Set(prev).add(dropId));
      // tremida curta do baú fechado, depois o prêmio com o baú aberto
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = window.setTimeout(() => {
        setOpeningDropId(null);
        setPrize(result);
      }, 950);
      void queryClient.invalidateQueries({ queryKey: ["state", profileId] });
      void queryClient.invalidateQueries({ queryKey: ["premium-shop", profileId] });
      void queryClient.invalidateQueries({ queryKey: ["quick-phrases", profileId] });
      void queryClient.invalidateQueries({ queryKey: ["home-notices", profileId] });
    },
    onError: (e, dropId) => {
      setOpeningDropId(null);
      setClaimedIds((prev) => new Set(prev).add(dropId));
      toast(e instanceof Error ? tr(e.message) : tr("Algo deu errado. Tente de novo."));
      void queryClient.invalidateQueries({ queryKey: ["home-notices", profileId] });
    },
  });
  const openDrop = (d: HomeChestDrop) => {
    if (openingDropId != null || claim.isPending) return;
    setOpeningDropId(d.id);
    claim.mutate(d.id);
  };

  const prizeLabel = (p: DropClaimPrize): string => {
    switch (p.rewardKind) {
      case "coins": return tr("{n} moedas", { n: fmt(p.rewardAmount) });
      case "gems": return tr("{n} diamantes", { n: fmt(p.rewardAmount) });
      case "item": return itemName(itemById(p.rewardItemId));
      case "fragment": return itemName(itemById(p.rewardItemId));
      case "vip-days":
        return tr(p.rewardAmount === 1 ? "{n} dia de VIP GG" : "{n} dias de VIP GG", { n: fmt(p.rewardAmount) });
      case "phrase": {
        const text = phraseText(p.rewardItemId);
        return text ? `${tr("Frase rápida nova")}: “${tr(text)}”` : tr("Frase rápida nova");
      }
      case "chest":
        return tr(p.rewardAmount === 1 ? "{n} Baú GG guardado" : "{n} Baús GG guardados", { n: fmt(p.rewardAmount) });
    }
  };

  if (hidden) return null;
  const remaining = drop && drop.totalQuantity > 0
    ? Math.max(0, drop.totalQuantity - drop.claimedCount)
    : null;

  return (
    <>
      {drop && !prize && (
        <div className="fixed right-3 bottom-20 z-[45] flex flex-col items-end">
          <button
            type="button"
            onClick={() => openDrop(drop)}
            disabled={openingDropId != null}
            aria-label={`${tr("Baú drop")} — ${tr("Presente do dono")}. ${tr("Toque para abrir")}. ${dropCountdownLabel(drop.expiresAt, nowMs)}`}
            className="relative flex flex-col items-end"
          >
            <span
              aria-hidden
              className="gg-chest-glow absolute top-1/2 left-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{ background: "radial-gradient(circle, rgba(245,197,66,0.5) 0%, rgba(168,85,247,0.35) 45%, transparent 70%)" }}
            />
            <img
              src={bauDropImg}
              alt=""
              aria-hidden
              draggable={false}
              className={`relative w-16 drop-shadow-[0_8px_16px_rgba(0,0,0,0.6)] ${openingDropId === drop.id ? "gg-chest-shake" : "gg-chest-float"}`}
            />
            <span className="relative -mt-1 flex items-center gap-1 rounded-full border border-[rgba(245,197,66,0.65)] bg-[rgba(13,6,32,0.92)] px-2 py-0.5 text-[11px] leading-tight font-black whitespace-nowrap text-[var(--gold)] tabular-nums">
              <Clock size={11} aria-hidden /> {dropCountdownLabel(drop.expiresAt, nowMs)}
            </span>
            {remaining != null && (
              <span className="relative mt-1 rounded-full bg-[rgba(13,6,32,0.85)] px-2 py-0.5 text-[10px] leading-tight font-black whitespace-nowrap text-purple-200">
                {remaining === 1 ? tr("Último baú!") : tr("Restam {n} baús", { n: fmt(remaining) })}
              </span>
            )}
          </button>
        </div>
      )}

      {openingDropId != null && !prize && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6" role="status" aria-label={tr("Abrindo o baú…")}>
          <div className="flex flex-col items-center text-center">
            <img src={bauDropImg} alt="" aria-hidden draggable={false} className="gg-chest-shake w-44 drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]" />
            <p className="mt-2 text-base font-black text-[var(--gold)]">{tr("Abrindo o baú…")}</p>
          </div>
        </div>
      )}

      {prize && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-6" role="dialog" aria-label={tr("Baú drop")}>
          <div className="gg-panel-solid gg-pop max-h-[86dvh] w-full max-w-md overflow-y-auto rounded-b-none p-5 text-center sm:rounded-b-[14px]">
            <img src={bauDropAbertoImg} alt="" aria-hidden draggable={false} className="mx-auto w-52 max-w-full drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]" />
            <p className="mt-1 text-xs font-black tracking-wide text-[var(--dim)] uppercase">{tr("Você ganhou")}</p>
            <p className="mt-0.5 text-2xl leading-tight font-black break-words text-[var(--gold)]">{prizeLabel(prize)}</p>
            {prize.fragment && <FragmentAwardCard award={prize.fragment} />}
            {prize.converted && !prize.fragment && (
              <p className="mt-1.5 text-sm font-semibold text-[var(--dim)]">
                {tr("Item repetido convertido em {n} {unit}.", {
                  n: fmt(prize.convertedAmount),
                  unit: prize.convertedCurrency === "gems" ? tr("diamantes") : tr("moedas"),
                })}
              </p>
            )}
            <button type="button" className="gg-btn-gold mt-4 w-full px-4 py-3 text-base" onClick={() => setPrize(null)}>
              {tr("Entendi")}
            </button>
          </div>
        </div>
      )}

      {broadcast && !prize && openingDropId == null && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-6" role="dialog" aria-label={tr("Aviso do GG Bilhar")}>
          <div className="gg-panel-solid gg-pop max-h-[86dvh] w-full max-w-md overflow-y-auto rounded-b-none p-5 sm:rounded-b-[14px]">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[rgba(245,197,66,0.6)] bg-[linear-gradient(150deg,rgba(245,197,66,0.25),rgba(124,58,237,0.35))] text-[var(--gold)]" aria-hidden>
                <Megaphone size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-black tracking-wide text-purple-300 uppercase">{tr("Aviso do GG Bilhar")}</p>
                <h2 className="text-lg leading-tight font-black break-words">{broadcast.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => closeBroadcast(broadcast)}
                aria-label={tr("Fechar")}
                className="gg-btn-ghost flex h-11 w-11 shrink-0 items-center justify-center"
              >
                <X size={18} />
              </button>
            </div>
            <p className="mt-3 text-[15px] leading-relaxed font-semibold break-words whitespace-pre-wrap">{broadcast.message}</p>
            {broadcasts.length > 1 && (
              <p className="mt-2 text-xs font-bold text-[var(--dim)]">
                {tr("Aviso {a} de {b}", { a: 1, b: broadcasts.length })}
              </p>
            )}
            <button type="button" className="gg-btn-gold mt-4 w-full px-4 py-3 text-base" onClick={() => closeBroadcast(broadcast)}>
              {tr("Entendi")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------- splash --
function Splash({ onEnter, sessionNotice = false }: { onEnter: (id: number, sessionToken?: string) => void; sessionNotice?: boolean }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"menu" | "register" | "login">(sessionNotice ? "login" : "menu");
  const [name, setName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirm, setRegConfirm] = useState("");
  const [regError, setRegError] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [legal, setLegal] = useState<"terms" | "privacy" | "google" | "forgot" | null>(null);

  const create = useMutation({
    mutationFn: async () =>
      api.createProfile({ name: name.trim(), email: regEmail.trim(), password: regPassword }),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["profiles"] });
      onEnter(r.profileId, r.sessionToken);
    },
    onError: (e) => setRegError(tr(authErrorMessage(e, "register"))),
  });

  const login = useMutation({
    mutationFn: async () => api.loginProfile({ email: loginEmail.trim(), password: loginPassword }),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["profiles"] });
      onEnter(r.profileId, r.sessionToken);
    },
    onError: (e) => setLoginError(tr(authErrorMessage(e, "login"))),
  });

  const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
  const inputCls =
    "w-full rounded-xl border border-[var(--border)] bg-black/40 px-3 py-2.5 text-white outline-none placeholder:text-[var(--dim)] focus:border-[var(--accent)]";

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-5 py-8">
      <Logo />
      <div className="mt-8 w-full space-y-3">
        {sessionNotice && mode === "login" && (
          <p className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-center text-sm font-bold text-amber-200" role="status">
            {tr(SESSION_EXPIRED_MESSAGE)}
          </p>
        )}
        {mode === "menu" && (
          <>
            {/* v3.0 (auditoria G1/L2): quem chega pelo vídeo é novo — a
                ação principal é criar conta (com o benefício), Entrar
                vem depois e o Google, que ainda não funciona, vira um
                link discreto "em breve", não o botão mais visível. */}
            <button type="button" className="gg-btn-gold flex w-full items-center justify-center gap-2 px-4 py-3.5 text-base" onClick={() => setMode("register")}>
              <Gift size={19} aria-hidden />{tr("Criar conta grátis e ganhar 1K moedas")}</button>
            <button type="button" className="gg-btn-primary flex w-full items-center justify-center gap-2 px-4 py-3" onClick={() => setMode("login")}>
              <LogIn size={18} />{tr("Entrar")}</button>
            <button type="button" className="w-full py-2 text-sm font-semibold text-[var(--dim)]" onClick={() => setLegal("google")}>
              <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-white align-middle font-black text-[#4285f4]">G</span>{tr("Entrar com Google — em breve")}</button>
            <button type="button" className="w-full py-2 text-sm font-semibold text-[var(--accent)]" onClick={() => setLegal("forgot")}>{tr("Esqueceu sua senha?")}</button>
          </>
        )}
        {mode === "login" && (
          <form
            noValidate
            className="gg-panel gg-pop space-y-3 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!emailOk(loginEmail)) {
                setLoginError(tr("Digite um e-mail válido."));
                return;
              }
              if (!loginPassword) {
                setLoginError(tr("Digite a sua senha."));
                return;
              }
              setLoginError("");
              login.mutate();
            }}
          >
            <p className="text-sm font-bold">{tr("Entre com seu e-mail e senha")}</p>
            <div>
              <label htmlFor="gg-login-email" className="mb-1 block text-sm font-bold">
                E-mail
              </label>
              <input
                id="gg-login-email"
                {...FIELDS.loginProfile.email}
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder={getLang() === "en" ? "you@example.com" : "voce@exemplo.com"}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="gg-login-password" className="mb-1 block text-sm font-bold">{tr("Senha")}</label>
              <div className="relative">
                <input
                  id="gg-login-password"
                  {...FIELDS.loginProfile.password}
                  type={showLoginPassword ? "text" : "password"}
                  autoComplete="current-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder={tr("Sua senha")}
                  className={`${inputCls} pr-12`}
                />
                <button
                  type="button"
                  aria-label={showLoginPassword ? tr("Ocultar senha") : tr("Mostrar senha")}
                  aria-pressed={showLoginPassword}
                  onClick={() => setShowLoginPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[var(--dim)]"
                >
                  {showLoginPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>
            {loginError && <p className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-300" role="alert">{loginError}</p>}
            <button type="submit" className="gg-btn-primary w-full px-4 py-3" disabled={login.isPending}>
              {login.isPending ? tr("Entrando…") : tr("Entrar")}
            </button>
            <button type="button" className="w-full py-1 text-sm font-semibold text-[var(--dim)]" onClick={() => setMode("menu")}>{tr("Voltar")}</button>
          </form>
        )}
        {mode === "register" && (
          <form
            noValidate
            className="gg-panel space-y-4 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim().length < 2) {
                setRegError(tr("Escolha um nome com pelo menos 2 letras."));
                return;
              }
              if (name.trim().length > 16) {
                setRegError(tr("O nome pode ter no máximo 16 caracteres."));
                return;
              }
              if (!emailOk(regEmail)) {
                setRegError(tr("Digite um e-mail válido."));
                return;
              }
              if (regPassword.length < 4) {
                setRegError(tr("A senha precisa ter pelo menos 4 caracteres."));
                return;
              }
              if (regPassword !== regConfirm) {
                setRegError(tr("A confirmação não bate com a senha. Digite a mesma senha nos dois campos."));
                return;
              }
              setRegError("");
              create.mutate();
            }}
          >
            <div>
              <label htmlFor="gg-name" className="mb-1 block text-sm font-bold">{tr("Nome de jogador")}</label>
              <input
                id="gg-name"
                {...FIELDS.createProfile.name}
                value={name}
                maxLength={16}
                onChange={(e) => setName(e.target.value)}
                placeholder={tr("Ex.: TiagoPro")}
                className={inputCls}
              />
              <p className="mt-1 flex items-center justify-between text-xs font-semibold text-[var(--dim)]">
                <span>{tr("De 2 a 16 caracteres — é o nome que os outros jogadores veem.")}</span>
                <span className="shrink-0 tabular-nums">{name.length}/16</span>
              </p>
            </div>
            <div>
              <label htmlFor="gg-email" className="mb-1 block text-sm font-bold">
                E-mail
              </label>
              <input
                id="gg-email"
                {...FIELDS.createProfile.email}
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder={getLang() === "en" ? "you@example.com" : "voce@exemplo.com"}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="gg-password" className="mb-1 block text-sm font-bold">{tr("Senha")}</label>
              <div className="relative">
                <input
                  id="gg-password"
                  {...FIELDS.createProfile.password}
                  type={showRegPassword ? "text" : "password"}
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder={tr("Crie uma senha")}
                  className={`${inputCls} pr-12`}
                />
                <button
                  type="button"
                  aria-label={showRegPassword ? tr("Ocultar senha") : tr("Mostrar senha")}
                  aria-pressed={showRegPassword}
                  onClick={() => setShowRegPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[var(--dim)]"
                >
                  {showRegPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>
            <p className="-mt-2 text-xs font-semibold text-[var(--dim)]">{tr("Pelo menos 4 caracteres. Guarde bem: ainda não há recuperação automática de senha.")}</p>
            <div>
              <label htmlFor="gg-password-confirm" className="mb-1 block text-sm font-bold">{tr("Confirmar senha")}</label>
              <div className="relative">
                <input
                  id="gg-password-confirm"
                  type={showRegPassword ? "text" : "password"}
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={72}
                  value={regConfirm}
                  onChange={(e) => setRegConfirm(e.target.value)}
                  placeholder={tr("Digite a senha de novo")}
                  className={`${inputCls} pr-12`}
                />
                <button
                  type="button"
                  aria-label={showRegPassword ? tr("Ocultar senha") : tr("Mostrar senha")}
                  aria-pressed={showRegPassword}
                  onClick={() => setShowRegPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[var(--dim)]"
                >
                  {showRegPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>
            {regError && <p className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-300" role="alert">{regError}</p>}
            <button type="submit" className="gg-btn-gold w-full px-4 py-3" disabled={create.isPending}>
              {create.isPending ? tr("Criando…") : tr("Criar conta e ganhar 1K moedas")}
            </button>
            <button type="button" className="w-full py-1 text-sm font-semibold text-[var(--dim)]" onClick={() => setMode("menu")}>{tr("Voltar")}</button>
          </form>
        )}
        <div className="flex items-center justify-center gap-4 pt-2 text-xs font-semibold text-[var(--dim)]">
          <button type="button" onClick={() => setLegal("terms")} className="px-2 py-2">{tr("Termos de uso")}</button>
          <span aria-hidden>•</span>
          <button type="button" onClick={() => setLegal("privacy")} className="px-2 py-2">{tr("Política de privacidade")}</button>
        </div>
        <p className="text-center text-[11px] leading-relaxed text-[var(--dim)]">{tr("Moedas e diamantes são virtuais e valem só dentro do jogo: sem saques e sem valor fora dele. Nas partidas online, a aposta é só em moedas do jogo.")}</p>
      </div>

      {legal === "google" && (
        <Modal title={tr("Entrar com Google")} onClose={() => setLegal(null)}>
          <p className="text-sm leading-relaxed text-[var(--dim)]">{tr("O login com Google chega em breve. Por enquanto, entre com e-mail e senha — seu progresso fica salvo na sua conta.")}</p>
          <button type="button" className="gg-btn-gold mt-4 w-full px-4 py-3" onClick={() => { setLegal(null); setMode("register"); }}>
            {tr("Criar conta grátis e ganhar 1K moedas")}
          </button>
          <button type="button" className="gg-btn-ghost mt-2 w-full px-4 py-3" onClick={() => { setLegal(null); setMode("login"); }}>
            {tr("Entrar com e-mail e senha")}
          </button>
        </Modal>
      )}
      {legal === "forgot" && (
        <Modal title={tr("Recuperação de acesso")} onClose={() => setLegal(null)}>
          <div className="space-y-2 text-sm leading-relaxed text-[var(--dim)]">
            <p className="font-bold text-[var(--text)]">{tr("Ainda não há recuperação automática de senha por e-mail.")}</p>
            <p>{tr("Guarde sua senha num lugar seguro. Se você ainda está logado em outro aparelho, não saia da conta lá — é o seu acesso garantido.")}</p>
            <p>{tr("Perdeu o acesso de vez? Anote seu nome de jogador e o e-mail do cadastro: com esses dois dados o dono do jogo consegue identificar a sua conta e ajudar você. Enquanto isso, você pode criar uma conta nova e jogar na hora.")}</p>
          </div>
          <button type="button" className="gg-btn-primary mt-4 w-full px-4 py-3" onClick={() => { setLegal(null); setMode("login"); }}>
            {tr("Tentar entrar de novo")}
          </button>
          <button type="button" className="gg-btn-ghost mt-2 w-full px-4 py-3" onClick={() => { setLegal(null); setMode("register"); }}>
            {tr("Criar conta nova")}
          </button>
        </Modal>
      )}
      {legal === "terms" && (
        <Modal title={tr("Termos de uso")} onClose={() => setLegal(null)}>
          <div className="space-y-2 text-sm leading-relaxed text-[var(--dim)]">
            <p>{tr("1. O GG Bilhar é um jogo de sinuca virtual para entretenimento.")}</p>
            <p>{tr("2. As moedas e os diamantes do jogo são itens virtuais: valem apenas dentro do jogo, não podem ser sacados, transferidos entre jogadores nem convertidos de volta em dinheiro ou prêmios.")}</p>
            <p>{tr("3. Pacotes de moedas/diamantes e o Passe de Elite podem ser comprados com dinheiro real na Recarga; a compra entrega apenas o item virtual descrito, sem qualquer direito a reembolso em dinheiro do saldo virtual já utilizado.")}</p>
            <p>{tr("4. É proibido usar programas de trapaça. Nas partidas online, contas infratoras podem ser suspensas ou banidas. A aposta das partidas online é só em moedas do jogo: o vencedor leva as moedas apostadas e a revanche dobra a aposta.")}</p>
            <p>{tr("5. Torneios são eventos com jogadores de verdade; a premiação configurada (moedas, diamantes e/ou item) é paga ao campeão.")}</p>
          </div>
        </Modal>
      )}
      {legal === "privacy" && (
        <Modal title={tr("Política de privacidade")} onClose={() => setLegal(null)}>
          <div className="space-y-2 text-sm leading-relaxed text-[var(--dim)]">
            <p>{tr("Sua conta (nome de jogador, e-mail de cadastro, senha guardada de forma protegida — nunca em texto puro —, avatar, estatísticas, moedas, diamantes e inventário) fica salva no servidor do GG Bilhar, para você jogar online e manter seu progresso em qualquer aparelho.")}</p>
            <p>{tr("Não coletamos localização nem contatos. Compras na Recarga registram apenas o pedido (pacote, valor e status); dados de cartão e Pix são processados pelo provedor de pagamento, nunca por este aplicativo.")}</p>
            <p>{tr("Para apagar seus dados, solicite a exclusão da conta ao suporte ou ao dono do jogo.")}</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- game screen --
export interface LaunchInfo {
  config: MatchConfig;
  tournament?: { id: number; stage: "quarters" | "semis" | "final" };
  /** Versão 2.45 (ao vivo): partida contra outro celular — o servidor
   * é a fonte da verdade da mesa; sem isso, a partida é contra a IA. */
  live?: { sessionId: number };
}

/** A sessão ao vivo do servidor, como o cliente a recebe. */
type LiveSessionView = NonNullable<ApiResponse<typeof api, "getLiveSession">["session"]>;

/** Traduz a sessão do servidor (seats por id de perfil: o menor id é
 * o seat 0) para os seats do motor (o jogador local é sempre o 0). */
function toEngineLiveState(session: LiveSessionView): LiveEngineState {
  const me = session.mySeat as 0 | 1;
  const other = (me === 0 ? 1 : 0) as 0 | 1;
  const mapSeat = (seat: number | null): 0 | 1 | null => (seat === null ? null : seat === me ? 0 : 1);
  return {
    balls: session.balls.map((b) => ({ n: b.n, x: b.x, z: b.z, active: b.active })),
    groups: [session.groups[me], session.groups[other]],
    pottedBy: [
      [...session.pottedBy[me]],
      [...session.pottedBy[other]],
    ],
    turnSeat: (session.turnSeat === me ? 0 : 1) as 0 | 1,
    ballInHandSeat: mapSeat(session.ballInHandSeat),
    winnerSeat: mapSeat(session.winnerSeat),
    winReason: session.winReason,
    foulMessage: session.foulMessage,
    message: session.message,
    shotCount: session.shotCount,
  };
}

/** Stat bars for a cue/skin: Precisão, Força, Efeito, Controle (+ Sorte
 * when the item has it). Compact mode fits the shop cards; the full mode
 * adds the numeric values for the detail panel and the pause screen. */
export function StatBars({ stats, compact = false }: { stats: CueStats; compact?: boolean }) {
  // v4.7 (pedido do Tiago): stats pequenos e sutis, padronizados em
  // TODOS os lugares (loja, detalhe, fragmentos, perfil, coleção) —
  // fonte menor, barra fina, menos peso visual que taco/nome/preço.
  // Tamanhos em px: não incham com a fonte maior do Android dele.
  const rows: Array<{ label: string; value: number; color: string }> = [
    { label: tr("Precisão"), value: stats.precisao, color: "#38bdf8" },
    { label: tr("Força"), value: stats.forca, color: "#ef4444" },
    { label: tr("Efeito"), value: stats.efeito, color: "#a855f7" },
    { label: tr("Controle"), value: stats.controle, color: "#4ade80" },
    ...(stats.sorte !== undefined ? [{ label: tr("Sorte"), value: stats.sorte, color: "#f5c542" }] : []),
  ];
  return (
    <div className={compact ? "space-y-[3px]" : "space-y-1"} role="list" aria-label={tr("Atributos do taco")} data-statbars={compact ? "compact" : "padrao"}>
      {rows.map((r) => (
        // v4.8 (prints do Tiago): na fonte maior do Android o rótulo
        // ("PRECISÃO"/"CONTROLE") passava da coluna de 54px e a barra
        // atravessava o texto. Grade com coluna de rótulo larga o
        // bastante p/ fonte 150% + nowrap/ellipsis: a barra NUNCA
        // sobrepõe o rótulo, em nenhum lugar (loja/detalhe/fragmentos/
        // perfil usam este mesmo componente).
        <div
          key={r.label}
          className="grid items-center gap-x-1.5"
          style={{ gridTemplateColumns: compact ? "80px minmax(20px,1fr) 20px" : "88px minmax(28px,1fr) 22px" }}
          role="listitem"
        >
          <span className={`min-w-0 overflow-hidden leading-none font-bold tracking-[-0.02em] text-ellipsis whitespace-nowrap text-[var(--dim)] uppercase ${compact ? "text-[9px]" : "text-[10px]"}`}>
            {r.label}
          </span>
          <div className={`${compact ? "h-[3px]" : "h-1"} min-w-0 overflow-hidden rounded-full bg-black/50`}>
            <div className="h-full rounded-full opacity-90" style={{ width: `${r.value}%`, background: r.color }} />
          </div>
          <span className={`text-right leading-none font-bold text-[var(--dim)] tabular-nums ${compact ? "text-[9px]" : "text-[10px]"}`}>{r.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Pull-to-shoot power bar (Versão 2.2): there is no TACAR button anymore.
 * The player drags the bar to charge — the 3D cue draws back with the
 * charge — and RELEASING the bar fires the shot, like the reference
 * game. Versão 2.19: the owner asked for the pull REVERSED — the drag
 * now starts at the TOP and pulls DOWN (power grows as the finger
 * travels down the bar), and releasing fires. Keyboard: ArrowDown
 * charges, ArrowUp eases off, Enter/Space releases the shot. */
function PowerBar({
  value,
  onChange,
  onShoot,
  onCancel,
  disabled,
  height = 218,
}: {
  value: number;
  onChange: (v: number) => void;
  onShoot: () => void;
  /** v3.0: soltou sem puxar o mínimo, arrastou de volta ao topo ou
   * o sistema cancelou o gesto — NÃO taca. afterPull=true quando
   * tinha puxado de verdade e desistiu (zona de cancelamento). */
  onCancel?: (afterPull: boolean) => void;
  disabled: boolean;
  height?: number;
  /** bare: no "Força" caption on top — just the slot and the yellow
   * percentage under it, like the reference match screen. */
  bare?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  // v4.9 (multi-touch): só o dedo que começou a puxada manda nela —
  // segundo dedo não muda a força nem solta/taca ao levantar.
  const activePointerRef = useRef<number | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  // v3.0: a puxada é o GESTO (distância arrastada a partir de onde o
  // dedo pousou), não a posição absoluta — tocar direto embaixo não
  // vira força máxima instantânea, e arrastar de volta ao topo
  // cancela. peakRef lembra se houve puxada de verdade.
  const dragStartYRef = useRef(0);
  const peakPullRef = useRef(0);
  const currentPullRef = useRef(0);
  const set = (clientY: number) => {
    const el = ref.current;
    if (!el) return;
    // v2.79: mede uma vez por arrasto — getBoundingClientRect a cada
    // pointermove força layout no meio do gesto e atrasa a barra
    const r = rectRef.current ?? el.getBoundingClientRect();
    rectRef.current = r;
    const v = pullFromDrag(dragStartYRef.current, clientY, r.height);
    currentPullRef.current = v;
    peakPullRef.current = Math.max(peakPullRef.current, v);
    onChange(v);
  };
  const release = (systemCancelled: boolean, pointerId?: number) => {
    if (!draggingRef.current) return;
    if (pointerId !== undefined && pointerId !== activePointerRef.current) return;
    draggingRef.current = false;
    activePointerRef.current = null;
    rectRef.current = null;
    if (disabled) return;
    // pointercancel (notificação/gesto do sistema) NUNCA taca;
    // soltar abaixo do mínimo também cancela (zona de cancelamento)
    if (decidePowerRelease(currentPullRef.current, { systemCancelled }) === "shoot") {
      onShoot();
    } else {
      onCancel?.(peakPullRef.current >= MIN_PULL_TO_SHOOT);
    }
    peakPullRef.current = 0;
  };
  return (
    // v2.93: a barra ocupa o espaço que SOBRA na coluna (flex-1 com
    // min-h-0) em vez de uma altura fixa — os 240px fixos
    // transbordavam para cima do controle de efeito no celular do
    // dono (tela mais baixa/fonte maior), enquanto no do primo, mais
    // alto, cabia. `height` vira o teto, nunca o piso.
    <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-1">
      <span className="text-[10px] font-black tracking-wide text-[var(--dim)] uppercase">{tr("Força")}</span>
      <div
        ref={ref}
        role="slider"
        aria-label={tr("Força da tacada — puxe de cima para baixo e solte para tacar")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(shotPowerFromPull(value) * 100)}
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        onKeyDown={(e) => {
          if (disabled) return; // v4.9: teclado respeita disabled
          if (e.key === "ArrowDown") onChange(clampPowerPull(value + 0.05));
          if (e.key === "ArrowUp") onChange(clampPowerPull(value - 0.05));
          if ((e.key === "Enter" || e.key === " ") && !disabled) {
            e.preventDefault();
            if (decidePowerRelease(value, { systemCancelled: false }) === "shoot") onShoot();
            else onCancel?.(value >= MIN_PULL_TO_SHOOT);
          }
        }}
        onPointerDown={(e) => {
          if (disabled || draggingRef.current) return;
          draggingRef.current = true;
          activePointerRef.current = e.pointerId;
          dragStartYRef.current = e.clientY;
          peakPullRef.current = 0;
          currentPullRef.current = POWER_PULL_REST;
          rectRef.current = null;
          e.currentTarget.setPointerCapture(e.pointerId);
          // pousar o dedo não carrega força nenhuma: nasce em 0 e
          // cresce com o arrasto para baixo
          onChange(POWER_PULL_REST);
        }}
        onPointerMove={(e) => {
          if (disabled || !draggingRef.current || e.pointerId !== activePointerRef.current) return;
          set(e.clientY);
        }}
        onPointerUp={(e) => release(false, e.pointerId)}
        onPointerCancel={(e) => release(true, e.pointerId)}
        className="relative min-h-[110px] w-10 flex-1 touch-none overflow-hidden rounded-2xl border"
        style={{
          maxHeight: height,
          background: "linear-gradient(180deg,#0e2242,#060f22)",
          borderColor: "#2b4a7a",
          boxShadow: "inset 0 2px 10px rgba(0,0,0,0.75), 0 4px 14px rgba(0,0,0,0.45)",
        }}
      >
        {/* power fill growing DOWN from the top of the slot (the
            reversed pull) — kept very dim so the slot reads as the
            reference's dark track with the cue inside it, not as a
            rainbow bar; green at the top, red at the bottom where the
            pull — and the power — is greatest */}
        <div
          className="absolute inset-x-[5px] top-[5px] rounded-lg"
          style={{
            height: `calc(max(0px, ${value * 100}% - 10px))`,
            background: "linear-gradient(180deg,#22c55e 0%,#a3e635 30%,#facc15 55%,#f97316 78%,#ef4444 100%)",
            opacity: 0.28,
          }}
          aria-hidden
        />
        {/* v3.0 zona de cancelamento: faixa do topo — arrastar de
            volta até aqui e soltar cancela a tacada */}
        <div
          className="absolute inset-x-0 top-0 border-b border-dashed border-white/35 bg-white/5"
          style={{ height: `${MIN_PULL_TO_SHOOT * 100}%` }}
          aria-hidden
        />
        {/* tick marks at 25/50/75% */}
        {[0.25, 0.5, 0.75].map((t) => (
          <div
            key={t}
            className="absolute right-[3px] left-[3px] border-t border-white/25"
            style={{ top: `calc(${t * 100}% )` }}
            aria-hidden
          />
        ))}
        {/* the cue inside the slot, like the reference game: it slides
            down (draws back) as the shot power grows */}
        <div
          className="absolute left-1/2 flex w-[9px] -translate-x-1/2 flex-col overflow-hidden rounded-full"
          style={{
            top: `calc(8px + ${value * 20}%)`,
            height: "calc(100% - 70px)",
            border: "1px solid rgba(0,0,0,0.55)",
            boxShadow: "0 2px 6px rgba(0,0,0,0.6)",
          }}
          aria-hidden
        >
          <div style={{ height: 8, background: "#38bdf8" }} />
          <div style={{ height: 6, background: "#f5f2e8" }} />
          <div style={{ flex: 1, background: "linear-gradient(90deg,#b57f36,#f2d18c 45%,#c98f3f)" }} />
          <div
            style={{
              height: "min(52px, 42%)",
              background:
                "repeating-linear-gradient(180deg,#3a2415 0 6px,#54371d 6px 12px)",
            }}
          />
          <div style={{ height: 5, background: "#0a0a0e" }} />
        </div>
        {/* marker line at the current power level — measured from
            the TOP now that the pull runs top → bottom */}
        <div className="absolute inset-x-0 border-t border-white/70" style={{ top: `${value * 100}%` }} aria-hidden />
      </div>
      {/* v2.77: a % é a força APLICADA (curva progressiva), não a
          puxada — o que o jogador lê é o que a bola recebe */}
      <span className="text-sm font-black text-[#ffd21f]" style={{ textShadow: "0 1px 4px rgba(0,0,0,0.7)" }}>{Math.round(shotPowerFromPull(value) * 100)}%</span>
    </div>
  );
}

function SpinPad({ spin, onChange, disabled, size = 74 }: { spin: { x: number; y: number }; onChange: (s: { x: number; y: number }) => void; disabled: boolean; size?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const rectRef = useRef<DOMRect | null>(null);
  // v4.9 (multi-touch): só o dedo que pousou no disco move o efeito.
  const activePointerRef = useRef<number | null>(null);
  const set = (clientX: number, clientY: number) => {
    const el = ref.current;
    if (!el) return;
    const r = rectRef.current ?? el.getBoundingClientRect();
    rectRef.current = r;
    let dx = (clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    onChange({ x: dx, y: -dy });
  };
  return (
    <div className="flex shrink-0 flex-col items-center gap-1">
      <div
        ref={ref}
        role="slider"
        aria-label={tr("Efeito na bola branca")}
        aria-valuetext={tr("Efeito horizontal {x}%, vertical {y}%", { x: Math.round(spin.x * 100), y: Math.round(spin.y * 100) })}
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        onKeyDown={(e) => {
          if (disabled) return; // v4.9: teclado respeita disabled
          const step = 0.15;
          if (e.key === "ArrowLeft") onChange({ ...spin, x: Math.max(-1, spin.x - step) });
          if (e.key === "ArrowRight") onChange({ ...spin, x: Math.min(1, spin.x + step) });
          if (e.key === "ArrowUp") onChange({ ...spin, y: Math.min(1, spin.y + step) });
          if (e.key === "ArrowDown") onChange({ ...spin, y: Math.max(-1, spin.y - step) });
        }}
        onPointerDown={(e) => {
          if (disabled || activePointerRef.current !== null) return;
          activePointerRef.current = e.pointerId;
          rectRef.current = null;
          e.currentTarget.setPointerCapture(e.pointerId);
          set(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (disabled || e.pointerId !== activePointerRef.current || e.buttons !== 1) return;
          set(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.pointerId !== activePointerRef.current) return;
          activePointerRef.current = null;
          rectRef.current = null;
        }}
        onPointerCancel={(e) => {
          if (e.pointerId !== activePointerRef.current) return;
          activePointerRef.current = null;
          rectRef.current = null;
        }}
        className="relative touch-none rounded-full"
        style={{
          width: size,
          height: size,
          background: "radial-gradient(circle at 34% 30%, #ffffff, #d9d9de 55%, #a9a9b2)",
          border: "2px solid rgba(216,178,90,0.95)",
          boxShadow: "inset -4px -6px 10px rgba(0,0,0,0.3), inset 0 0 0 3px rgba(70,70,80,0.35), 0 4px 10px rgba(0,0,0,0.5)",
        }}
      >
        {/* dial tick marks around the rim, like the reference spin disc */}
        {Array.from({ length: 12 }, (_, i) => (
          <span
            key={i}
            className="absolute top-1/2 left-1/2 bg-black/30"
            style={{
              width: 2,
              height: i % 3 === 0 ? 7 : 4,
              transform: `translate(-50%,-50%) rotate(${i * 30}deg) translateY(${-(size / 2 - 6)}px)`,
              transformOrigin: "center",
            }}
            aria-hidden
          />
        ))}
        <span className="absolute top-1/2 left-1/2 h-px w-full -translate-x-1/2 bg-black/15" aria-hidden />
        <span className="absolute top-0 left-1/2 h-full w-px -translate-y-0 bg-black/15" aria-hidden style={{ transform: "translateX(-0.5px)" }} />
        <span
          className="absolute rounded-full bg-red-600"
          style={{
            width: 13,
            height: 13,
            left: `calc(50% + ${spin.x * size * 0.4}px - 6.5px)`,
            top: `calc(50% + ${-spin.y * size * 0.4}px - 6.5px)`,
            boxShadow: "0 0 6px rgba(220,38,38,0.8)",
          }}
          aria-hidden
        />
      </div>
      <span className="text-[10px] leading-none font-black tracking-wide text-[var(--dim)] uppercase">{tr("Efeito")}</span>
    </div>
  );
}

/** One pill switch of the in-match Configurações panel (Versão 2.20,
 * copied from the owner's reference menu): label on top, icon beside a
 * blue pill whose knob slides right for ON and left for OFF, with the
 * ON/OFF word showing on the free side — the reference switch exactly. */
function CfgToggle({
  label,
  icon,
  on,
  onToggle,
}: {
  label: string;
  icon: ReactNode;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-[13px] leading-none font-bold text-sky-100">{label}</span>
      <div className="flex items-center gap-1.5">
        <span className="shrink-0 text-sky-200" aria-hidden>
          {icon}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={label}
          onClick={onToggle}
          className="relative h-[30px] w-[70px] shrink-0 rounded-full"
          style={{
            background: "linear-gradient(180deg, #1665ad, #0c3f73)",
            border: "1.5px solid rgba(147,197,253,0.8)",
            boxShadow: "inset 0 2px 6px rgba(0,0,0,0.5), 0 2px 5px rgba(0,0,0,0.3)",
          }}
        >
          <span
            className={`absolute top-1/2 -translate-y-1/2 text-[11px] font-black tracking-wide text-sky-100 ${on ? "left-[9px]" : "right-[9px]"}`}
            aria-hidden
          >
            {on ? "ON" : "OFF"}
          </span>
          <span
            className={`absolute top-1/2 h-[24px] w-[24px] -translate-y-1/2 rounded-full ${on ? "right-[3px]" : "left-[3px]"}`}
            style={{
              background: "radial-gradient(circle at 35% 30%, #bdeaff, #38b6f6 55%, #0284c7)",
              boxShadow: "0 2px 5px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.65)",
            }}
            aria-hidden
          />
        </button>
      </div>
    </div>
  );
}

/** v3.0 (auditoria G2): tutorial da PRIMEIRA partida — cartão pequeno
 * no canto inferior esquerdo, sem cobrir a mesa inteira e sem bloquear
 * o toque na mesa (pointer-events só no cartão). Pulável a qualquer
 * hora; aparece uma vez por perfil/aparelho e nunca para veterano. */
function FirstMatchTutorial({ hasAbility, onDone }: { hasAbility: boolean; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const steps: Array<{ title: string; body: string }> = [
    {
      title: tr("1. Mirar"),
      body: tr("Arraste na mesa para mirar. O taco gira em volta da bola branca — a linha mostra para onde ela vai."),
    },
    {
      title: tr("2. Tacar"),
      body: tr("Puxe a barra da direita para baixo e solte para tacar. Puxou demais? Volte ao topo e solte para cancelar."),
    },
    {
      title: tr("3. Efeito"),
      body: tr("O disco branco é o efeito: toque onde quer bater na bola branca para ela girar depois da tacada."),
    },
    ...(hasAbility
      ? [
          {
            title: tr("4. Habilidade"),
            body: tr("O botão do raio é a habilidade do seu taco. Toque para armar antes de tacar — os usos aparecem nele."),
          },
        ]
      : []),
  ];
  const last = step >= steps.length - 1;
  const cur = steps[Math.min(step, steps.length - 1)]!;
  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex items-end justify-start p-3 pb-16">
      <div className="gg-panel-solid gg-pop pointer-events-auto w-full max-w-[272px] p-4" role="dialog" aria-label={tr("Tutorial da primeira partida")}>
        <p className="text-base font-black text-[var(--gold)]">{cur.title}</p>
        <p className="mt-1 text-sm leading-relaxed font-semibold">{cur.body}</p>
        <div className="mt-3 flex items-center gap-1.5" aria-hidden>
          {steps.map((_, i) => (
            <span key={i} className={`h-1.5 rounded-full ${i === step ? "w-5 bg-[var(--gold)]" : "w-1.5 bg-white/25"}`} />
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <button type="button" className="gg-btn-ghost px-3 py-2.5 text-sm" onClick={onDone}>
            {tr("Pular tutorial")}
          </button>
          <button
            type="button"
            className="gg-btn-gold flex-1 px-3 py-2.5 text-sm"
            onClick={() => (last ? onDone() : setStep((v) => v + 1))}
          >
            {last ? tr("Começar a jogar") : tr("Próximo")}
          </button>
        </div>
      </div>
    </div>
  );
}

function GameScreen({
  state,
  launch,
  onExit,
  onTournamentResult,
  onRematchAccepted,
  toast,
}: {
  state: GameState;
  launch: LaunchInfo;
  onExit: () => void;
  onTournamentResult: (won: boolean) => void;
  /** Versão 2.48 (revanche): a revanche aceita criou uma sessão nova —
   * o App troca o launch para ela (e a GameScreen remonta pela key). */
  onRematchAccepted?: (sessionId: number) => void;
  toast: (m: string) => void;
}) {
  const { profile } = state;
  const cfg = launch.config;
  // Versão 2.63: idioma do seletor na view "Língua" do menu da partida.
  const { lang, setLang } = useLang();
  // Versão 2.45 (ao vivo): a partida é contra outro celular — o
  // servidor valida as tacadas e manda o estado da mesa; nada de IA
  // nem de recordMatch local (o servidor já liquidou os dois lados)
  const isLive = !!launch.live;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<PoolGame | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  // v2.85: hud mais recente p/ callbacks capturados em efeitos
  // longos (poll/socket) saberem se as bolas estão rolando agora
  const hudRef = useRef<HudState | null>(null);
  hudRef.current = hud;
  const [engineReady, setEngineReady] = useState(false);
  const [engineError, setEngineError] = useState("");
  const [gameKey, setGameKey] = useState(0);
  // v2.77 (erro achado pelo dono): a barra nasce e volta sempre ao
  // repouso (0%, topo) — antes nascia em 55% e nunca zerava, então
  // a tacada seguinte já começava puxada.
  const [power, setPower] = useState(POWER_PULL_REST);
  // v3.0: tutorial só na primeira partida deste perfil neste aparelho
  const [tutorialOpen, setTutorialOpen] = useState(() =>
    shouldShowTutorial(profile.matches, readTutorialDone(profile.id)),
  );
  const closeTutorial = () => {
    saveTutorialDone(profile.id);
    setTutorialOpen(false);
  };
  const [spin, setSpin] = useState({ x: 0, y: 0 });
  const [abilityUi, setAbilityUi] = useState<AbilityState | null>(null);
  // poll the engine's ability state so the button beside the power bar
  // shows live uses, recharge and active-effect countdowns
  useEffect(() => {
    if (!cfg.cueAbility) return;
    const iv = setInterval(() => {
      const s = engineRef.current?.getAbilityState();
      if (!s) return;
      // v2.79: só re-renderiza se algo visível mudou (antes eram
      // 4 re-renders/s da tela inteira da partida à toa)
      setAbilityUi((prev) =>
        prev &&
        prev.usesLeft === s.usesLeft &&
        prev.armed === s.armed &&
        Math.ceil(prev.activeLeft) === Math.ceil(s.activeLeft) &&
        Math.ceil(prev.cooldownLeft) === Math.ceil(s.cooldownLeft)
          ? prev
          : s,
      );
    }, 250);
    return () => clearInterval(iv);
  }, [cfg.cueAbility, gameKey]);
  // v2.77: zera a barra (React + motor) — depois de tacar e no
  // começo de cada mira/bola na mão. Sem isto a puxada anterior
  // ficava na barra e a tacada seguinte saía forte puxando pouco.
  const resetPowerBar = () => {
    setPower(POWER_PULL_REST);
    engineRef.current?.resetPower();
  };
  const powerAimPrevRef = useRef<PowerAimSnapshot | null>(null);
  useEffect(() => {
    if (!hud) {
      powerAimPrevRef.current = null;
      return;
    }
    const next: PowerAimSnapshot = { turn: hud.turn, aiming: hud.aiming, placing: hud.placing };
    if (shouldResetPowerPull(powerAimPrevRef.current, next)) resetPowerBar();
    powerAimPrevRef.current = next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hud?.turn, hud?.aiming, hud?.placing, gameKey]);
  const equippedCueItem =
    profile.trialCueUntil > Date.now() && profile.equippedCue === "cue-classic"
      ? itemById("cue-gold")
      : itemById(profile.equippedCue);
  const [paused, setPaused] = useState(false);
  // v3.0: sair no meio pede confirmação (toque acidental não custa a partida/aposta)
  const [confirmExit, setConfirmExit] = useState(false);
  const [muted, setMuted] = useState(() => localStorage.getItem("gg-muted") === "1");
  // Configurações panel (Versão 2.20, copied from the owner's reference
  // menu): Música, Vibração, Abrir chat and the fine-aim sensitivity
  // are separate persisted switches beside the SFX mute — each one is
  // wired to the engine or the match UI, none is decorative
  const [musicOn, setMusicOn] = useState(() => localStorage.getItem("gg-music") === "1");
  const [vibOn, setVibOn] = useState(() => localStorage.getItem("gg-vibration") !== "0");
  const [chatOn, setChatOn] = useState(() => localStorage.getItem("gg-chat") !== "0");
  const [aimSens, setAimSens] = useState<AimSensitivity>(() => readAimSensitivity());
  const [menuView, setMenuView] = useState<"main" | "lingua" | "controle" | "regras">("main");
  const openMenu = () => {
    setMenuView("main");
    setPaused(true);
  };
  const toggleMusic = () => {
    const next = !musicOn;
    setMusicOn(next);
    localStorage.setItem("gg-music", next ? "1" : "0");
    engineRef.current?.setMusicOn(next);
  };
  const toggleSfx = () => {
    const next = !muted;
    setMuted(next);
    localStorage.setItem("gg-muted", next ? "1" : "0");
    engineRef.current?.setMuted(next);
  };
  const toggleVib = () => {
    const next = !vibOn;
    setVibOn(next);
    localStorage.setItem("gg-vibration", next ? "1" : "0");
    engineRef.current?.setVibrationOn(next);
    if (next) {
      try {
        navigator.vibrate?.(30);
      } catch {
        /* vibration unsupported */
      }
    }
  };
  const toggleChat = () => {
    const next = !chatOn;
    setChatOn(next);
    localStorage.setItem("gg-chat", next ? "1" : "0");
    if (!next) setChatOpen(false);
  };
  // turn clock (Versão 2.25): 30 seconds per play, shown in the side
  // column where the decorative 15:53 match clock used to sit — the
  // owner asked for that clock to DO something: it counts down the
  // current player's aim time and, at zero, the turn passes with a
  // foul (engine.timeoutFoul). The old match clock is gone.
  const [timeLeft, setTimeLeft] = useState(TURN_SECONDS);
  const timeLeftRef = useRef(TURN_SECONDS);
  // v2.82 (cronômetro vs IA): prazo monotônico do turno local e o
  // turnSeq que ele cobre — conta posicionando, mirando, na vez da
  // IA e com as bolas rolando, igual ao online.
  const localTurnSeqRef = useRef(-1);
  // v2.85: turno novo que chegou com as bolas ainda rolando fica
  // pendente — o prazo de 45 s só ancora quando a vez realmente
  // começa (bolas paradas, posicionando/mirando)
  const localPendingTurnSeqRef = useRef(-1);
  const localDeadlinePerfRef = useRef(0);
  const localFoulSeqRef = useRef(-1);
  // quick-chat phrases for the chat button in the side column: the picked
  // phrase takes over the message ribbon for a few seconds
  const [chatOpen, setChatOpen] = useState(false);
  const [chatPhrase, setChatPhrase] = useState<string | null>(null);
  const chatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Frases rápidas equipadas (v2.93): as até 5 escolhidas na loja
  // (Loja → Frases). Nasce com as 5 clássicas grátis e troca pelas do
  // servidor quando a partida online abre.
  const [equippedPhrases, setEquippedPhrases] = useState<Array<{ id: string; text: string }>>([
    { id: "boa-sorte", text: "Boa sorte!" },
    { id: "boa-jogada", text: "Boa jogada!" },
    { id: "valeu", text: "Valeu!" },
    { id: "ops", text: "Ops!" },
    { id: "boa-partida", text: "Boa partida!" },
  ]);
  // última frase recebida já exibida (null = ainda não viu nenhuma;
  // a primeira visão só marca a base, sem mostrar frase velha)
  const lastPhraseAtRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isLive) return;
    let cancelled = false;
    void api
      .getQuickPhrases({ profileId: profile.id })
      .then((r) => {
        if (cancelled) return;
        const byId = new Map(r.phrases.map((ph) => [ph.id, ph]));
        const list = r.equippedIds
          .map((id) => byId.get(id))
          .filter((ph): ph is NonNullable<typeof ph> => !!ph)
          .map((ph) => ({ id: ph.id, text: ph.text }));
        if (list.length > 0) setEquippedPhrases(list);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, profile.id]);
  // camera zoom toggle for the side column's middle button (only used
  // when the equipped cue has no active ability to put there)
  const [zoomed, setZoomed] = useState(false);
  const recordedRef = useRef(false);
  // Versão 2.45 (ao vivo): o último estado do servidor, a versão dele
  // (para o baseVersion do submit), a última tacada do adversário já
  // reproduzida e as travas de envio único
  const liveVersionRef = useRef(0);
  const liveSessionRef = useRef<LiveSessionView | null>(null);
  const liveShotAtRef = useRef(0);
  const liveReplayingRef = useRef(false);
  // Versão 2.65 (trava após falta da branca): quando o replay da
  // tacada do adversário começou (epoch ms) — se ele não terminar, o
  // estado autoritativo nunca é aplicado e o jogador fica sem o botão
  // de posicionar, com a partida travada.
  const liveReplayStartedAtRef = useRef(0);
  const liveSubmittingRef = useRef(false);
  const liveTimeoutSentRef = useRef(false);
  // Versão 2.65 (timer): o prazo do turno que o servidor mandou
  // (epoch ms; vale mirando e na bola na mão) — o intervalo do
  // relógio conta a partir dele, sem relógio próprio do cliente.
  const liveDeadlineRef = useRef(0);
  // v2.68: âncora do cronômetro (segundos do servidor + relógio
  // monotônico) — a hora do aparelho não entra na conta, e o número
  // continua descendo mesmo se o poll falhar (ver liveClock.ts).
  const liveClockAnchorRef = useRef<LiveClockAnchor | null>(null);
  // v2.85 (online): prazo novo do servidor que chegou com as bolas
  // ainda rolando/replay em andamento — a EXIBIÇÃO só troca quando as
  // bolas param; o deadline do servidor não muda (a âncora guarda o
  // instante de chegada e extrapola, então o número já entra certo).
  const livePendingClockAnchorRef = useRef<LiveClockAnchor | null>(null);
  // v2.68: estado autoritativo que chegou DURANTE o replay fica na
  // fila e só entra (suave) quando o replay assenta; idem a próxima
  // tacada do adversário se ela começar antes de o replay anterior
  // terminar. liveAppliedVersionRef é a versão já aplicada no motor
  // (liveVersionRef continua sendo a mais recente vista/baseVersion).
  const pendingLiveSessionRef = useRef<LiveSessionView | null>(null);
  const pendingRemoteShotRef = useRef<LiveSessionView["shotInFlight"]>(null);
  const liveAppliedVersionRef = useRef(0);
  // Versão 2.65 (travamento na vez do adversário): a assinatura da
  // última sessão EXIBIDA — o poll só chama setLiveView quando ela
  // muda; mira do adversário não entra nela (ver liveView.ts).
  const liveUiSigRef = useRef("");
  // Versão 2.48 (ao vivo): quando a minha tacada começou (para o
  // shotStartedAt do submit e para travar o liveTimeout enquanto a
  // física rola), a última tacada do adversário já reproduzida via
  // shotInFlight (para o replay via lastShot não duplicar) e a última
  // mira enviada ao adversário (só envia quando mudar)
  const liveShotStartedAtRef = useRef(0);
  const liveShotInFlightRef = useRef(false);
  const liveReplayedShotRef = useRef<(LiveShotParams & { at: number }) | null>(null);
  const liveAimLastSentRef = useRef({ angle: 0, power: 0, cueX: 0, cueZ: 0 });
  // v2.81 (WebSocket): socket da partida + se ele está conectado —
  // conectado, o long-poll HTTP dorme e a mira sai pelo socket; caiu,
  // o HTTP de sempre assume sem travar a partida.
  const liveSocketRef = useRef<LiveSocket<LiveSessionView> | null>(null);
  const liveWsConnectedRef = useRef(false);
  // Versão 2.48 (aposta + revanche): o último estado da sessão ao vivo
  // (para mostrar a aposta no HUD e a revanche no fim) e o relógio da
  // contagem de 30 s do pedido de revanche. Os refs guardam o pedido
  // anterior (para avisar quando expirar) e a troca de sessão já feita.
  const [liveView, setLiveView] = useState<LiveSessionView | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const rematchOfferRef = useRef<number | null>(null);
  const rematchRefusedRef = useRef(false);
  const rematchSwitchingRef = useRef(false);
  const tournamentResultSentRef = useRef(false);
  const [rematchBusy, setRematchBusy] = useState(false);
  const onRematchAcceptedRef = useRef(onRematchAccepted);
  onRematchAcceptedRef.current = onRematchAccepted;
  useEffect(() => {
    if (!liveView?.wager || liveView.wager.offerBySeat === null) return;
    const iv = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(iv);
  }, [liveView?.wager?.offerBySeat, liveView?.wager?.offerExpiresAt]);
  const [rewards, setRewards] = useState<ApiResponse<typeof api, "recordMatch"> | null>(null);
  const [finalWinner, setFinalWinner] = useState<0 | 1 | null>(null);
  // v4.9 (multi-touch): pointerId do dedo que está mirando — segundo
  // dedo na mesa não rouba a mira nem encerra o arraste do primeiro.
  const dragRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null);

  const myTurn = hud ? (cfg.opponent === "local" ? true : hud.turn === 0) : true;

  const recordMut = useMutation({
    mutationFn: async (args: { won: boolean; potted: number }) =>
      api.recordMatch({
        profileId: profile.id,
        mode: cfg.mode,
        won: args.won,
        difficulty: cfg.opponent === "local" ? "local" : cfg.difficulty,
        ballsPotted: args.potted,
        // Versão 2.22: opponent name feeds the match history, and the
        // engine's shot log rides along as AntiXit telemetry — the
        // server judges the parameters of every shot fired.
        opponentName: cfg.opponentName,
        // Card de perfil (Versão 2.55): id do adversário online.
        ...(cfg.opponentProfileId ? { opponentProfileId: cfg.opponentProfileId } : {}),
        shots: engineRef.current?.getShotLog() ?? [],
        ...(launch.tournament
          ? { tournamentId: launch.tournament.id, tournamentStage: launch.tournament.stage }
          : {}),
      }),
    onSuccess: (r) => setRewards(r),
    onError: () => toast(tr("Não foi possível salvar o resultado da partida.")),
  });

  const handleGameOver = async (winner: 0 | 1, pottedByPlayer: number) => {
    if (isLive) {
      // v4.9 (ALTO): ao vivo, fim só com resultado AUTORITATIVO — se
      // a sessão aplicada ainda não tem winnerSeat, este onGameOver
      // é declaração local (física divergiu/Fênix/validação) e NÃO
      // fecha a tela nem avança torneio. Quem encerra é o estado do
      // servidor (applyAuthoritative, que também manda o torneio).
      const s = liveSessionRef.current;
      if (!s || s.winnerSeat === null) return;
      const authWinner = (s.winnerSeat === s.mySeat ? 0 : 1) as 0 | 1;
      setFinalWinner(authWinner);
      if (s.myRewards) setRewards(s.myRewards);
      if (launch.tournament && !tournamentResultSentRef.current) {
        tournamentResultSentRef.current = true;
        onTournamentResult(authWinner === 0);
      }
      return;
    }
    setFinalWinner(winner);
    if (recordedRef.current) return;
    recordedRef.current = true;
    if (cfg.opponent === "local") {
      // local pass-and-play: no coins/XP are paid to a single profile
      setRewards({ coinsEarned: 0, gemsEarned: 0, xpEarned: 0, newLevel: profile.level, leveledUp: false, unlocked: [] });
    } else {
      // GG AntiXit V2 (Versão 2.46): a partida é registrada ANTES de
      // atualizar o torneio — updateTournament só coroa campeão com a
      // final vencida já no histórico (recordMatch). Sem o await, a
      // coroação chegava antes do registro e o campeão legítimo era
      // recusado. Se o registro falhar, o torneio ainda é atualizado
      // (o jogador vê o resultado) e o servidor recusa a coroação
      // sem prova, com mensagem clara.
      try {
        await recordMut.mutateAsync({ won: winner === 0, potted: pottedByPlayer });
      } catch {
        // onError do mutation já mostra o aviso; segue para o torneio
      }
    }
    if (launch.tournament) onTournamentResult(winner === 0);
  };
  const gameOverRef = useRef(handleGameOver);
  gameOverRef.current = handleGameOver;

  // --- Versão 2.45 (ao vivo): envio da tacada local, replay da tacada
  // do adversário, confirmação da bola na mão e saída da sessão
  const handleLiveShotSettled = async (shot: LiveShotSettled) => {
    if (!launch.live || liveSubmittingRef.current) return;
    liveSubmittingRef.current = true;
    try {
      const { session } = await api.submitLiveShot({
        profileId: profile.id,
        sessionId: launch.live.sessionId,
        baseVersion: liveVersionRef.current,
        shot: shot.params,
        result: { ...shot.result, balls: shot.balls },
        // Versão 2.48 (timer): a tacada começou antes do prazo do turno
        // (o onShotStarted guardou o instante) — o servidor não aplica
        // a falta por tempo a ESTE envio, mesmo que o prazo tenha
        // estourado enquanto as bolas rolavam
        ...(liveShotStartedAtRef.current > 0 ? { shotStartedAt: liveShotStartedAtRef.current } : {}),
      });
      liveVersionRef.current = session.version;
      liveSessionRef.current = session;
      // v2.65: a resposta traz o prazo do PRÓXIMO turno (ou o fim) —
      // aplica o deadline e a UI na hora, sem esperar o poll
      noteLiveSession(session, Date.now());
      setLiveView(session);
      applyAuthoritative(session, 180);
      if (session.status === "finished" && session.myRewards) setRewards(session.myRewards);
    } catch (e) {
      toast(e instanceof Error ? tr(e.message) : tr("A tacada não foi aceita pelo servidor."));
      // ressincroniza com o estado do servidor (a tacada local é desfeita)
      try {
        const { session } = await api.getLiveSession({ profileId: profile.id });
        if (session) {
          liveVersionRef.current = session.version;
          noteLiveSession(session, Date.now());
          setLiveView(session);
          applyAuthoritative(session, 320);
        }
      } catch {
        // o poll continua tentando
      }
    } finally {
      // a tacada resolveu (ou falhou): não há mais nada em voo — o
      // liveTimeout volta a valer na próxima vez
      liveShotInFlightRef.current = false;
      liveShotStartedAtRef.current = 0;
      liveSubmittingRef.current = false;
    }
  };
  const liveShotRef = useRef(handleLiveShotSettled);
  liveShotRef.current = handleLiveShotSettled;

  // Versão 2.48 (ao vivo): o taco foi solto — avisa o servidor na hora
  // (trava a falta por tempo e o adversário assiste à tacada em tempo
  // real), sem bloquear a animação; erro silencioso, o submit depois
  // leva o shotStartedAt e o servidor decide
  const handleLiveShotStarted = (shot: { params: LiveShotParams; startedAt: number }) => {
    if (!launch.live) return;
    liveShotInFlightRef.current = true;
    liveShotStartedAtRef.current = shot.startedAt;
    void api
      .liveShotStarted({
        profileId: profile.id,
        sessionId: launch.live.sessionId,
        startedAt: shot.startedAt,
        shot: shot.params,
      })
      .catch(() => undefined);
  };
  const liveShotStartedRef = useRef(handleLiveShotStarted);
  liveShotStartedRef.current = handleLiveShotStarted;

  // v2.68: registra a sessão vista e ancora o cronômetro nela.
  const noteLiveSession = (session: LiveSessionView, reqStartEpochMs: number) => {
    liveSessionRef.current = session;
    liveDeadlineRef.current = session.turnDeadlineMs;
    const anchor = makeClockAnchor({
      deadlineMs: session.turnDeadlineMs,
      secondsLeft: session.turnSecondsLeft,
      serverNowMs: session.serverNowMs,
      requestStartedEpochMs: reqStartEpochMs,
      responseReceivedEpochMs: Date.now(),
      receivedPerfMs: performance.now(),
    });
    // v2.85: com as bolas ainda rolando (replay da tacada do
    // adversário ou minha tacada em voo) o cronômetro NÃO pula para
    // 0:45 — o prazo novo fica pendente e entra quando as bolas
    // param (tick do relógio ao vivo). O deadline do servidor segue
    // valendo; só a troca do número na tela espera a vez começar.
    const ballsRolling =
      !!hudRef.current?.moving || liveReplayingRef.current || liveShotInFlightRef.current;
    if (
      ballsRolling &&
      liveClockAnchorRef.current &&
      anchor.deadlineMs !== liveClockAnchorRef.current.deadlineMs
    ) {
      livePendingClockAnchorRef.current = anchor;
      return;
    }
    livePendingClockAnchorRef.current = null;
    if (shouldReanchor(liveClockAnchorRef.current, anchor, performance.now())) {
      liveClockAnchorRef.current = anchor;
    }
    // v2.77 (cronômetro parado): o número atualiza NA CHEGADA da
    // sessão, sem esperar o próximo tick do intervalo — prazo novo
    // (vez nova, bola na mão, falta) aparece contando na hora dos
    // dois lados, mesmo se o intervalo estiver estrangulado.
    const secs = clockSecondsLeft(liveClockAnchorRef.current, performance.now());
    if (secs !== timeLeftRef.current) {
      timeLeftRef.current = secs;
      setTimeLeft(secs);
    }
  };

  // v2.68: aplica o estado autoritativo no motor com transição suave
  // das posições (sem teletransporte) e marca a versão aplicada.
  const applyAuthoritative = (session: LiveSessionView, smoothMs = 320) => {
    const engineState = toEngineLiveState(session);
    // v4.9: estado aplicado sem vencedor DESFAZ qualquer fim local
    // (finalWinner limpo, torneio rearmado); com vencedor, é ELE que
    // fecha a tela e avança o torneio — nunca a resolução local.
    if (engineState.winnerSeat === null) {
      setFinalWinner(null);
      tournamentResultSentRef.current = false;
    } else {
      setFinalWinner(engineState.winnerSeat);
      if (session.myRewards) setRewards(session.myRewards);
      if (launch.tournament && !tournamentResultSentRef.current) {
        tournamentResultSentRef.current = true;
        onTournamentResult(engineState.winnerSeat === 0);
      }
    }
    engineRef.current?.applyLiveState(engineState, { smoothMs });
    liveAppliedVersionRef.current = session.version;
    if (pendingLiveSessionRef.current && pendingLiveSessionRef.current.version <= session.version) {
      pendingLiveSessionRef.current = null;
    }
  };

  // v3.0: só marca "replaying" se o motor ACEITAR o replay. Se ele
  // recusar (minha tacada ainda rolando etc.), quem chama aplica o
  // estado autoritativo direto e avisa — nunca trava em silêncio.
  const startRemoteReplay = (shot: {
    angle: number;
    power: number;
    spinX: number;
    spinY: number;
    speedFactor: number;
    at: number;
  }): boolean => {
    const eng = engineRef.current;
    if (!eng) return false;
    const accepted = eng.remoteStrike({
      angle: shot.angle,
      power: shot.power,
      spinX: shot.spinX,
      spinY: shot.spinY,
      speedFactor: shot.speedFactor,
    });
    if (accepted) {
      liveReplayingRef.current = true;
      liveReplayStartedAtRef.current = Date.now();
      liveReplayedShotRef.current = { ...shot };
    }
    return accepted;
  };

  const handleLiveRemoteSettled = () => {
    liveReplayingRef.current = false;
    liveReplayStartedAtRef.current = 0;
    // v2.68 (causa do placar 0-4 → 0-3 e da branca teletransportando):
    // antes, ao assentar o replay aplicava-se liveSessionRef — que,
    // se o resultado ainda não tinha chegado pelo poll, era o estado
    // ANTERIOR à tacada: as bolas pulavam de volta e o placar
    // descia; depois o estado novo chegava e tudo pulava de novo.
    // Agora só entra o estado autoritativo que estava NA FILA; sem
    // ele, a mesa fica como o replay deixou até o poll trazer o novo.
    const pending = pendingLiveSessionRef.current;
    if (pending) {
      pendingLiveSessionRef.current = null;
      applyAuthoritative(pending, 320);
    }
    // próxima tacada do adversário que começou durante o replay:
    // reproduz agora, a partir do estado já aplicado
    const nextShot = pendingRemoteShotRef.current;
    pendingRemoteShotRef.current = null;
    const eng = engineRef.current;
    if (nextShot && nextShot.at > liveShotAtRef.current && eng) {
      liveShotAtRef.current = nextShot.at;
      if (!startRemoteReplay(nextShot)) {
        toast(tr("Sincronizando a tacada do adversário…"));
      }
    }
  };
  const liveRemoteRef = useRef(handleLiveRemoteSettled);
  liveRemoteRef.current = handleLiveRemoteSettled;

  // v3.0 watchdog com recuperação VISÍVEL: replay que passa de 8 s
  // (ou flag "replaying" sem replay de verdade no motor — o travamento
  // silencioso do remoteStrike) encerra, aplica o estado autoritativo
  // da fila e avisa o jogador, em vez de congelar na vez do adversário.
  const recoverStuckReplay = (): boolean => {
    if (!liveReplayingRef.current || liveReplayStartedAtRef.current <= 0) return false;
    if (Date.now() - liveReplayStartedAtRef.current <= 8000) return false;
    const eng = engineRef.current;
    if (eng?.isRemoteReplaying) {
      eng.forceRemoteSettle(); // dispara handleLiveRemoteSettled (fila entra)
    } else {
      liveReplayingRef.current = false;
      liveReplayStartedAtRef.current = 0;
      const pending = pendingLiveSessionRef.current;
      pendingLiveSessionRef.current = null;
      if (pending) applyAuthoritative(pending, 320);
    }
    toast(tr("Sincronizando a partida…"));
    return true;
  };
  const recoverStuckReplayRef = useRef(recoverStuckReplay);
  recoverStuckReplayRef.current = recoverStuckReplay;
  useEffect(() => {
    if (!isLive) return;
    const iv = setInterval(() => recoverStuckReplayRef.current(), 1000);
    return () => clearInterval(iv);
  }, [isLive]);

  // Versão 2.65 (timer do servidor): quando uma RESPOSTA DIRETA traz a
  // sessão nova (posicionar a branca, falta por tempo), o relógio tem
  // que começar na hora — sem esperar o próximo poll. O long-poll
  // segura a resposta até 4 s, e sem isso o jogador via o 30 parado e
  // depois um pulo (o "cronômetro bugado"). Atualiza o deadline, a
  // sessão, a assinatura e a UI no ato, para o poll seguinte não
  // re-renderizar à toa.
  const applyLiveSessionNow = (session: LiveSessionView) => {
    liveVersionRef.current = session.version;
    noteLiveSession(session, Date.now());
    liveUiSigRef.current = liveUiSignature({
      version: session.version,
      status: session.status,
      turnSeat: session.turnSeat,
      ballInHandSeat: session.ballInHandSeat,
      winnerSeat: session.winnerSeat,
      turnProfileId: session.turnProfileId,
      turnDeadlineMs: session.turnDeadlineMs,
      offerBySeat: session.wager?.offerBySeat ?? null,
      shotInFlightAt: session.shotInFlight?.at ?? null,
      phraseAt: session.phrase?.at ?? null,
    });
    setLiveView(session);
  };

  const confirmLivePlacement = async () => {
    const eng = engineRef.current;
    if (!eng || !launch.live) return;
    const pos = eng.getPlacePos();
    try {
      const { session } = await api.confirmLivePlacement({
        profileId: profile.id,
        sessionId: launch.live.sessionId,
        x: pos.x,
        z: pos.z,
      });
      applyLiveSessionNow(session);
      applyAuthoritative(session, 160);
    } catch (e) {
      toast(e instanceof Error ? tr(e.message) : tr("Não deu para confirmar a posição."));
    }
  };

  // sair da partida ao vivo avisa o servidor (o relógio de abandono
  // começa a contar; voltar dentro do tempo retoma a partida)
  const exitMatch = () => {
    if (isLive && launch.live) {
      void api.leaveLiveSession({ profileId: profile.id, sessionId: launch.live.sessionId }).catch(() => undefined);
    }
    onExit();
  };

  // v3.0: seta voltar / botão Saída com partida em andamento pedem
  // confirmação — online, sair conta como abandono e pode custar a
  // aposta. Partida encerrada sai direto, sem perguntar.
  const requestExitMatch = () => {
    if (hudRef.current?.gameOver || finalWinner !== null) {
      exitMatch();
      return;
    }
    setConfirmExit(true);
  };

  // Versão 2.48 (revanche): pedir revanche dobra a aposta para o
  // próximo jogo da série (no máximo 3 jogos). Quem pede aguarda — o
  // poll detecta a sessão nova quando o adversário aceita. Saldo
  // insuficiente (ou qualquer recusa do servidor) chega como toast
  // com a mensagem dele.
  const requestRematch = async () => {
    if (!launch.live || !liveView?.wager || rematchBusy) return;
    setRematchBusy(true);
    try {
      const { session } = await api.requestRematch({ profileId: profile.id, sessionId: launch.live.sessionId });
      // v2.65: aplica o deadline e a UI na hora (mesmo motivo do
      // posicionamento — sem esperar o poll)
      applyLiveSessionNow(session);
    } catch (e) {
      toast(e instanceof Error ? tr(e.message) : tr("Não foi possível pedir a revanche."));
    } finally {
      setRematchBusy(false);
    }
  };
  const respondRematch = async (accept: boolean) => {
    if (!launch.live || !liveView?.wager || rematchBusy) return;
    setRematchBusy(true);
    try {
      const { session } = await api.respondRematch({ profileId: profile.id, sessionId: launch.live.sessionId, accept });
      if (!accept) {
        rematchRefusedRef.current = true;
        applyLiveSessionNow(session);
        toast(tr("Revanche recusada — a série terminou."));
        return;
      }
      if (session.sessionId !== launch.live.sessionId && !rematchSwitchingRef.current) {
        rematchSwitchingRef.current = true;
        onRematchAcceptedRef.current?.(session.sessionId);
      } else {
        applyLiveSessionNow(session);
      }
    } catch (e) {
      toast(e instanceof Error ? tr(e.message) : tr("Não foi possível responder à revanche."));
    } finally {
      setRematchBusy(false);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    recordedRef.current = false;
    tournamentResultSentRef.current = false;
    setRewards(null);
    setLiveView(null);
    setFinalWinner(null);
    setHud(null);
    setEngineReady(false);
    let eng: PoolGame | null = null;
    let ro: ResizeObserver | null = null;
    let cancelled = false;
    // v2.79 (velocidade): o motor 3D (Three.js) é um chunk separado,
    // pré-carregado em segundo plano no lobby — a abertura do jogo
    // não espera por ele e a partida abre com ele já no aparelho.
    void import("./game/engine").then(({ PoolGame: PoolGameCtor }) => {
      if (cancelled) return;
      try {
        eng = new PoolGameCtor(
        canvas,
        cfg,
        (h) => setHud(h),
        (winner, potted) => gameOverRef.current(winner, potted),
        (msg) => setEngineError(msg),
        () => setEngineReady(true),
        (shot) => liveShotRef.current?.(shot),
        () => liveRemoteRef.current?.(),
        (shot) => liveShotStartedRef.current?.(shot),
      );
        let muted = false;
        try {
          muted = localStorage.getItem("gg-muted") === "1";
        } catch {
          /* storage blocked (private mode): play with sound */
        }
        eng.setMuted(muted);
        try {
          eng.setMusicOn(localStorage.getItem("gg-music") === "1");
          eng.setVibrationOn(localStorage.getItem("gg-vibration") !== "0");
        } catch {
          /* storage blocked: defaults (music off, vibration on) */
        }
        engineRef.current = eng;
        ro = new ResizeObserver(() => eng?.resize());
        ro.observe(wrap);
      } catch (err) {
        if (!cancelled) setEngineError(err instanceof Error ? err.message : String(err));
      }
    }).catch((err) => {
      if (!cancelled) setEngineError(err instanceof Error ? err.message : String(err));
    });
    return () => {
      cancelled = true;
      ro?.disconnect();
      eng?.dispose();
      if (engineRef.current === eng) engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameKey]);

  // Versão 2.48 (ao vivo): long-poll da sessão — o servidor segura a
  // resposta até a versão mudar, a mira mudar ou uma tacada começar
  // (waitMs 4000), e o próximo tick dispara na hora, sem intervalo fixo
  // de 1 s. A mira e a tacada em voo NÃO mexem na versão, por isso o
  // estado é processado mesmo quando a versão não mudou (o retorno
  // precoce por versão igual da v2.45 perderia os dois).
  // Uma tacada nova do adversário (shotInFlight) é reproduzida no ato
  // (remoteStrike) e só então o estado autoritativo entra; qualquer
  // outro avanço (posicionamento, falta por tempo, abandono, fim)
  // entra direto via applyLiveState. Pulo de versão maior que 1
  // (posicionamento + tacada entre dois polls) não tem replay — entra
  // direto, sem animação, para nunca dessincronizar.
  useEffect(() => {
    if (!isLive || !engineReady) return;
    let stopped = false;
    // v2.81: o MESMO processamento de sessão serve ao WebSocket
    // (push) e ao long-poll HTTP (fallback) — replay, fantasma,
    // placar, revanche e cronômetro idênticos nos dois transportes.
    const processSession = (session: LiveSessionView, reqStartEpochMs: number) => {
      if (stopped) return;
      {
          noteLiveSession(session, reqStartEpochMs);
          // Versão 2.65 (travamento na vez do adversário): o poll
          // acorda a cada mira do adversário (~4×/s) e cada retorno
          // chamava setLiveView — um re-render completo da tela da
          // partida a cada mira. Agora o React só atualiza quando
          // algo VISÍVEL muda (versão, turno, bola na mão, fim,
          // aposta, tacada em voo, prazo); a mira segue direto para
          // o motor (fantasma), sem passar pelo React.
          const sig = liveUiSignature({
            version: session.version,
            status: session.status,
            turnSeat: session.turnSeat,
            ballInHandSeat: session.ballInHandSeat,
            winnerSeat: session.winnerSeat,
            turnProfileId: session.turnProfileId,
            turnDeadlineMs: session.turnDeadlineMs,
            offerBySeat: session.wager?.offerBySeat ?? null,
            shotInFlightAt: session.shotInFlight?.at ?? null,
            phraseAt: session.phrase?.at ?? null,
          });
          if (sig !== liveUiSigRef.current) {
            liveUiSigRef.current = sig;
            setLiveView(session);
          }
          // Frase rápida do adversário (v2.93): aparece na faixa de
          // aviso com o nome dele. A primeira visão só marca a base
          // (frase de antes de entrar não ressuscita na tela).
          if (lastPhraseAtRef.current === null) {
            lastPhraseAtRef.current = session.phrase?.at ?? 0;
          } else if (session.phrase && session.phrase.at > lastPhraseAtRef.current) {
            lastPhraseAtRef.current = session.phrase.at;
            if (session.phrase.seat !== session.mySeat) {
              const oppName = session.opponent?.name ?? cfg.opponentName;
              showPhrase(`${oppName}: ${tr(session.phrase.text)}`);
            }
          }
          // Versão 2.48 (revanche): quem pediu aguarda aqui — quando o
          // adversário aceita, o getLiveSession devolve a sessão NOVA
          // (playing) no lugar da antiga (finished); troca para ela.
          // O pedido expirado some sozinho no poll (o servidor limpa):
          // avisa uma vez que a série terminou.
          if (
            session.status !== "finished" &&
            launch.live &&
            session.sessionId !== launch.live.sessionId &&
            !rematchSwitchingRef.current
          ) {
            rematchSwitchingRef.current = true;
            onRematchAcceptedRef.current?.(session.sessionId);
          }
          const prevOffer = rematchOfferRef.current;
          const curOffer = session.wager?.offerBySeat ?? null;
          if (curOffer !== null) rematchRefusedRef.current = false;
          if (
            prevOffer !== null &&
            curOffer === null &&
            session.status === "finished" &&
            launch.live &&
            session.sessionId === launch.live.sessionId &&
            !rematchRefusedRef.current
          ) {
            toast(tr("O pedido de revanche expirou — a série terminou."));
          }
          rematchOfferRef.current = curOffer;
          if (session.status === "finished" && session.myRewards) setRewards(session.myRewards);
          const eng = engineRef.current;
          const inFlight = session.shotInFlight;
          const oppInFlight = inFlight !== null && inFlight.seat !== session.mySeat;
          if (oppInFlight && inFlight.at > liveShotAtRef.current && liveReplayingRef.current && eng) {
            // v2.68: a próxima tacada começou antes de o replay anterior
            // assentar — acelera o replay e guarda a tacada para
            // reproduzir logo em seguida (antes ela era perdida e o
            // resultado entrava por snap: a branca teletransportava)
            pendingRemoteShotRef.current = inFlight;
            eng.setRemoteReplaySpeed(2.5);
          } else if (oppInFlight && inFlight.at > liveShotAtRef.current && !liveReplayingRef.current && eng) {
            // Bug 2: a tacada do adversário já começou no aparelho dele —
            // reproduz no ato, sem esperar o resultado chegar (submit).
            // O replay via lastShot depois não duplica: o lastShot
            // guarda os MESMOS parâmetros (o `at` dele é o horário do
            // envio, posterior ao início) e o guarda abaixo o reconhece
            liveShotAtRef.current = inFlight.at;
            if (!startRemoteReplay(inFlight)) {
              // motor ocupado (minha tacada rolando): o resultado
              // autoritativo entra quando chegar; avisa em vez de travar
              toast(tr("Sincronizando a tacada do adversário…"));
            }
          } else {
            // Taco do adversário (v2.48; v2.77: o taco/skin DE VERDADE
            // que ele equipou — modelo, silhueta, arte e efeitos, não
            // só as cores num cilindro). O estilo completo vem do
            // opponentCueId resolvido no catálogo; o prepare monta o
            // visual já no poll (modelo carrega em segundo plano) e o
            // setOpponentAim só mostra na vez dele, com mira fresca
            // (< 2,5 s) e sem tacada dele em voo.
            const aim = session.aim;
            const oppItem = session.opponentCueId ? itemById(session.opponentCueId) : null;
            const oppResolved = !!oppItem && oppItem.id === session.opponentCueId;
            const oppStyle = oppResolved
              ? {
                  cueColors: oppItem.cueColors ?? { shaft: "#c89b62", wrap: "#5b3a1e", tip: "#3b82f6" },
                  cueGlow: oppItem.cueGlow,
                  cueShape: oppItem.cueShape,
                  cueDesign: oppItem.cueDesign,
                  cueItemId: oppItem.id,
                }
              : { cueColors: { shaft: "#c89b62", wrap: "#5b3a1e", tip: "#3b82f6" } };
            eng?.prepareOpponentCue(oppStyle);
            const freshAim =
              aim !== null &&
              aim.seat !== session.mySeat &&
              session.turnSeat === aim.seat &&
              session.serverNowMs - aim.at < 2500 &&
              !oppInFlight;
            if (freshAim && eng) {
              eng.setOpponentAim({
                angle: aim.angle,
                power: aim.power,
                cueX: aim.cueX,
                cueZ: aim.cueZ,
                cueStyle: oppStyle,
              });
            } else {
              eng?.setOpponentAim(null);
            }
            if (session.version !== liveVersionRef.current) {
              const jump = session.version - liveVersionRef.current;
              const lastShot = session.lastShot;
              // a tacada já reproduzida via shotInFlight chega aqui como
              // lastShot com os mesmos parâmetros e `at` posterior (o
              // envio) — não é uma tacada nova, não reproduz de novo
              const replayed = liveReplayedShotRef.current;
              const alreadyReplayed =
                !!replayed &&
                !!lastShot &&
                lastShot.angle === replayed.angle &&
                lastShot.power === replayed.power &&
                lastShot.spinX === replayed.spinX &&
                lastShot.spinY === replayed.spinY &&
                lastShot.speedFactor === replayed.speedFactor &&
                lastShot.at - replayed.at >= 0 &&
                lastShot.at - replayed.at < 15000;
              if (
                lastShot &&
                lastShot.seat !== session.mySeat &&
                lastShot.at > liveShotAtRef.current &&
                jump === 1 &&
                !liveReplayingRef.current &&
                !alreadyReplayed &&
                eng
              ) {
                liveShotAtRef.current = lastShot.at;
                liveVersionRef.current = session.version;
                if (startRemoteReplay(lastShot)) {
                  // o estado autoritativo desta tacada já é conhecido:
                  // fica na fila e entra suave quando o replay assentar
                  pendingLiveSessionRef.current = session;
                } else {
                  // replay recusado: autoritativo entra direto, com aviso
                  applyAuthoritative(session, 320);
                  toast(tr("Sincronizando a tacada do adversário…"));
                }
              } else if (
                liveStateApplyDecision({
                  replaying: liveReplayingRef.current,
                  incomingVersion: session.version,
                  appliedVersion: liveAppliedVersionRef.current,
                }) === "queue-until-replay-settles"
              ) {
                // v2.68: resultado chegou no meio do replay — NÃO
                // aplica agora (era o teletransporte + placar voltando
                // atrás). Fica na fila, o replay acelera para assentar
                // logo, e o estado entra suave no settled/watchdog.
                liveVersionRef.current = session.version;
                pendingLiveSessionRef.current = session;
                eng?.setRemoteReplaySpeed(2);
              } else {
                liveVersionRef.current = session.version;
                applyAuthoritative(session, liveAppliedVersionRef.current === 0 ? 0 : 320);
              }
            }
            // Watchdog do replay (v2.65, suavizado na v2.68): se o
            // replay passar de 8 s sem terminar (física lenta/travada),
            // encerra o replay e o estado autoritativo da fila entra
            // com transição suave — sem salto visível. Sem estado na
            // fila, a mesa fica como está até o poll trazer o novo.
            recoverStuckReplayRef.current();
          }
      }
    };
    // Mira empurrada pelo socket: direto para o motor (fantasma
    // interpolado da v2.79), sem React e sem sessão completa.
    const processAim = (aim: LiveAimMsg | null, serverNowMs: number) => {
      if (stopped) return;
      const session = liveSessionRef.current;
      const eng = engineRef.current;
      if (!session || !eng) return;
      const oppItem = session.opponentCueId ? itemById(session.opponentCueId) : null;
      const oppResolved = !!oppItem && oppItem.id === session.opponentCueId;
      const oppStyle = oppResolved
        ? {
            cueColors: oppItem.cueColors ?? { shaft: "#c89b62", wrap: "#5b3a1e", tip: "#3b82f6" },
            cueGlow: oppItem.cueGlow,
            cueShape: oppItem.cueShape,
            cueDesign: oppItem.cueDesign,
            cueItemId: oppItem.id,
          }
        : { cueColors: { shaft: "#c89b62", wrap: "#5b3a1e", tip: "#3b82f6" } };
      eng.prepareOpponentCue(oppStyle);
      const freshAim =
        aim !== null &&
        aim.seat !== session.mySeat &&
        session.turnSeat === aim.seat &&
        serverNowMs - aim.at < 2500 &&
        !session.shotInFlight;
      if (freshAim) {
        eng.setOpponentAim({
          angle: aim.angle,
          power: aim.power,
          cueX: aim.cueX,
          cueZ: aim.cueZ,
          cueStyle: oppStyle,
        });
      } else {
        eng.setOpponentAim(null);
      }
    };
    // Socket primeiro; sem token ou sem conexão, o long-poll abaixo
    // continua exatamente como antes.
    const token = getSessionToken();
    let socket: LiveSocket<LiveSessionView> | null = null;
    if (token && launch.live) {
      socket = new LiveSocket<LiveSessionView>({
        profileId: profile.id,
        sessionId: launch.live.sessionId,
        token,
        handlers: {
          onSession: (session) => processSession(session, Date.now()),
          onAim: processAim,
          onStatus: (connected) => {
            liveWsConnectedRef.current = connected;
          },
        },
      });
      liveSocketRef.current = socket;
      socket.start();
    }
    const tick = async () => {
      if (stopped) return;
      if (liveWsConnectedRef.current) {
        // socket cuidando da partida: o HTTP só vigia de longe e
        // reassume na hora se o socket cair
        await new Promise<void>((r) => setTimeout(r, 1000));
        if (!stopped) void tick();
        return;
      }
      const reqStartEpochMs = Date.now();
      try {
        const { session } = await api.getLiveSession({
          profileId: profile.id,
          sinceVersion: liveVersionRef.current,
          waitMs: 4000,
        });
        if (!stopped && session) processSession(session, reqStartEpochMs);
      } catch {
        // erro de rede: espera 500 ms antes da próxima batida
        await new Promise<void>((r) => setTimeout(r, 500));
      }
      if (!stopped) void tick();
    };
    tick();
    return () => {
      stopped = true;
      socket?.stop();
      if (liveSocketRef.current === socket) liveSocketRef.current = null;
      liveWsConnectedRef.current = false;
    };
  }, [isLive, engineReady, gameKey]);

  // Versão 2.48 (ao vivo): enquanto for minha vez e eu estiver mirando,
  // envia a mira para o adversário ver o taco fantasma — a cada ~250 ms
  // e só quando mudar (ângulo, força ou posição). Nada durante a tacada
  // nem quando não for minha vez; o servidor limita a 1 envio a cada
  // 200 ms e erros são silenciosos (a próxima batida tenta de novo)
  useEffect(() => {
    if (!isLive || !launch.live || !myTurn || !hud?.aiming || hud.gameOver || paused) return;
    const sessionId = launch.live.sessionId;
    const iv = setInterval(() => {
      const eng = engineRef.current;
      if (!eng || liveShotInFlightRef.current) return;
      const aim = eng.getAimState();
      const last = liveAimLastSentRef.current;
      const changed =
        Math.abs(aim.angle - last.angle) > 0.006 ||
        Math.abs(aim.power - last.power) > 0.01 ||
        Math.abs(aim.cueX - last.cueX) > 0.004 ||
        Math.abs(aim.cueZ - last.cueZ) > 0.004;
      if (!changed) return;
      liveAimLastSentRef.current = aim;
      // v2.81: mira pelo socket quando conectado; HTTP é o fallback
      if (liveSocketRef.current?.sendAim(aim)) return;
      void api
        .liveAim({
          profileId: profile.id,
          sessionId,
          angle: aim.angle,
          power: aim.power,
          cueX: aim.cueX,
          cueZ: aim.cueZ,
        })
        .catch(() => undefined);
    }, 180);
    return () => clearInterval(iv);
  }, [isLive, myTurn, hud?.aiming, hud?.gameOver, paused, gameKey]);

  // turn timer local/IA (Versão 2.25: 30s; v2.68: 45s a pedido do
  // dono). v2.82 (relato: "cronômetro sem funcionar" contra a IA): o
  // relógio antigo só contava mirando na vez do jogador — posicionando
  // a branca (bola na mão, inclusive a quebra), na vez da IA e com as
  // bolas rolando ele congelava no 0:45, e cada troca de fase resetava
  // para 45. Era o mesmo defeito que o online teve até a v2.77, nunca
  // corrigido no caminho local. Agora, igual ao online: um prazo
  // monotônico por turno (hud.turnSeq) cobrindo posicionar + mirar,
  // contando em todos os estados e dos dois lados; confirmar a
  // posição não renova; estourar posicionando ou mirando é falta por
  // tempo (engine.timeoutFoul). Pausar congela o prazo junto.
  // TURN_SECONDS vem de liveClock.ts (45), o mesmo número do servidor.
  useEffect(() => {
    if (isLive) return;
    localTurnSeqRef.current = -1;
    localPendingTurnSeqRef.current = -1;
    localDeadlinePerfRef.current = 0;
    localFoulSeqRef.current = -1;
    timeLeftRef.current = TURN_SECONDS;
    setTimeLeft(TURN_SECONDS);
  }, [gameKey, isLive]);
  useEffect(() => {
    if (isLive || !hud || hud.gameOver) return;
    // v4.9: tutorial aberto segura o prazo — o turno só ancora (45 s
    // cheios) quando ele fecha; ler o tutorial não come o relógio.
    if (tutorialOpen) return;
    if (hud.turnSeq === localTurnSeqRef.current) return;
    // v2.85 (vídeo do dono: cronômetro resetando p/ 0:45 com as bolas
    // ainda rolando na troca de vez): turno novo com bola rolando NÃO
    // ancora nem reseta o número — fica pendente e o prazo de 45 s
    // (posicionar + mirar) só começa quando as bolas param e a vez
    // realmente começa. O relógio antigo segue contando até lá e a
    // falta por tempo continua exigindo posicionar/mirar.
    if (hud.moving) {
      localPendingTurnSeqRef.current = hud.turnSeq;
      return;
    }
    localPendingTurnSeqRef.current = -1;
    localTurnSeqRef.current = hud.turnSeq;
    localDeadlinePerfRef.current = performance.now() + TURN_SECONDS * 1000;
    timeLeftRef.current = TURN_SECONDS;
    setTimeLeft(TURN_SECONDS);
  }, [hud?.turnSeq, hud?.moving, hud?.gameOver, isLive, gameKey, tutorialOpen]);
  useEffect(() => {
    if (isLive) return;
    let lastTickPerf = performance.now();
    const tick = () => {
      const now = performance.now();
      if (paused || tutorialOpen) {
        // pausa/tutorial congelam o prazo: empurra o deadline pelo
        // tempo parado (v4.9: tutorial aberto não gera falta)
        if (localDeadlinePerfRef.current > 0) {
          localDeadlinePerfRef.current += now - lastTickPerf;
        }
        lastTickPerf = now;
        return;
      }
      lastTickPerf = now;
      const hud = hudRef.current;
      if (!hud || hud.gameOver || localDeadlinePerfRef.current <= 0) return;
      const secs = localTurnSecondsLeft(localDeadlinePerfRef.current, now);
      if (secs !== timeLeftRef.current) {
        timeLeftRef.current = secs;
        setTimeLeft(secs);
      }
      // falta por tempo só com a jogada na mão de quem está na vez
      // (posicionando ou mirando); bolas rolando não geram falta — o
      // próximo turno ancora um prazo novo quando assentar.
      if (
        secs <= 0 &&
        (hud.aiming || hud.placing) &&
        localFoulSeqRef.current !== hud.turnSeq
      ) {
        localFoulSeqRef.current = hud.turnSeq;
        engineRef.current?.timeoutFoul();
      }
    };
    tick();
    const iv = setInterval(tick, 200);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", tick);
    window.addEventListener("pageshow", tick);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", tick);
      window.removeEventListener("pageshow", tick);
    };
    // hud entra por referência: o tick lê sempre o estado mais novo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, gameKey, paused, tutorialOpen]);

  // v2.68 (cronômetro travado num aparelho e certo no outro) +
  // v2.77 (amigo do dono: "o cronômetro não se mexe"): a contagem é
  // ancorada nos segundos que o SERVIDOR calculou e anda pelo
  // relógio monotônico (performance.now) — a hora do aparelho não
  // entra na conta. O tick NÃO depende de poll, re-render, vez de
  // quem é, tacada em voo ou status da sessão: enquanto a tela da
  // partida ao vivo existir, ele roda a cada 200 ms e também na
  // volta do app para a frente (visibilitychange/focus/pageshow),
  // para um intervalo estrangulado pelo Android nunca deixar o
  // número congelado. Bola na mão tem prazo correndo no servidor,
  // então o relógio anda também posicionando/esperando posicionar.
  useEffect(() => {
    if (!isLive) return;
    const tick = () => {
      // v2.85: bolas paradas = vez começou: aplica o prazo pendente.
      // Trava de segurança de 15 s p/ um replay travado nunca deixar
      // o número congelado no prazo antigo.
      const pending = livePendingClockAnchorRef.current;
      if (
        pending &&
        (!hudRef.current?.moving && !liveReplayingRef.current ||
          performance.now() - pending.receivedPerfMs > 15_000)
      ) {
        liveClockAnchorRef.current = pending;
        livePendingClockAnchorRef.current = null;
      }
      const secs = clockSecondsLeft(liveClockAnchorRef.current, performance.now());
      if (secs !== timeLeftRef.current) {
        timeLeftRef.current = secs;
        setTimeLeft(secs);
      }
    };
    tick();
    const iv = setInterval(tick, 200);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", tick);
    window.addEventListener("pageshow", tick);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", tick);
      window.removeEventListener("pageshow", tick);
    };
  }, [isLive, gameKey]);

  // Prazo zerado: avisa o servidor para aplicar a falta — vale nos
  // DOIS lados e em qualquer fase do turno (mirando, bola na mão ou
  // esperando o adversário), porque quem espera também via o
  // cronômetro parar no zero se o poll atrasasse. Não avisa com
  // tacada em voo/rolando (o servidor protege esse caso, mas a
  // resposta mexeria no replay). Se o aviso falhar (rede), tenta de
  // novo a cada 2 s até o estado novo chegar — nunca fica no zero
  // congelado.
  useEffect(() => {
    if (!isLive || !launch.live || paused || tutorialOpen || hud?.gameOver || finalWinner !== null) return;
    if (timeLeft > 0 || liveView?.status !== "playing") return;
    if (liveShotInFlightRef.current || liveView.shotInFlight || hud?.moving) return;
    const attempt = () => {
      if (liveTimeoutSentRef.current) return;
      liveTimeoutSentRef.current = true;
      void api
        .liveTimeout({ profileId: profile.id, sessionId: launch.live!.sessionId })
        .then(({ session }) => {
          applyLiveSessionNow(session);
          // só aplica no motor se não houver replay rolando; senão o
          // estado entra pela fila normal do poll/replay
          if (!liveReplayingRef.current) applyAuthoritative(session, 320);
        })
        .catch(() => undefined)
        .finally(() => {
          liveTimeoutSentRef.current = false;
        });
    };
    attempt();
    const iv = setInterval(attempt, 2000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, paused, tutorialOpen, hud?.gameOver, finalWinner, timeLeft, liveView?.status, liveView?.shotInFlight, hud?.moving]);

  // a fresh (re)match clears the quick-chat and camera zoom leftovers
  useEffect(() => {
    setChatPhrase(null);
    setChatOpen(false);
    setZoomed(false);
    setSpin({ x: 0, y: 0 }); // v4.9: efeito não herda da partida anterior
    resetPowerBar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameKey]);

  const showPhrase = (text: string) => {
    setChatPhrase(text);
    if (chatTimerRef.current) clearTimeout(chatTimerRef.current);
    chatTimerRef.current = setTimeout(() => setChatPhrase(null), 2600);
  };
  const pickPhrase = (phrase: { id: string; text: string }) => {
    setChatOpen(false);
    showPhrase(tr(phrase.text));
    // v2.93: a frase vai de verdade para o adversário — o servidor
    // valida que ela está equipada nesta conta antes de entregar.
    if (isLive && launch.live) {
      void api
        .sendLivePhrase({ profileId: profile.id, sessionId: launch.live.sessionId, phraseId: phrase.id })
        .then((r) => { lastPhraseAtRef.current = r.phrase.at; })
        .catch((e) => toast(e instanceof Error ? tr(e.message) : tr("Não deu para mandar a frase.")));
    }
  };
  useEffect(
    () => () => {
      if (chatTimerRef.current) clearTimeout(chatTimerRef.current);
    },
    [],
  );

  const placeFromEvent = (e: React.PointerEvent) => {
    const canvas = canvasRef.current;
    const eng = engineRef.current;
    if (!canvas || !eng) return;
    const r = canvas.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = -(((e.clientY - r.top) / r.height) * 2 - 1);
    const p = eng.pointerToTable(nx, ny);
    if (p) eng.placeAt(p.x, p.z);
  };

  const frameCss = itemById(profile.equippedFrame).frameCss ?? "transparent";
  const opponentAvatar = cfg.opponentAvatarKey ?? (cfg.opponent === "ai" ? "robot" : "fox");

  // Balls potted by each player — the score in the middle of the HUD.
  // Versão 2.24: the score ALWAYS counts the balls that player
  // actually potted (hud.potted, credited live to the shooter by the
  // engine). The old code switched basis mid-match: before the groups
  // it counted potted balls, after them it counted DOWNED balls of
  // the player's group — so the 2 balls the owner potted on the break
  // were silently re-credited to the opponent the moment the groups
  // were set (2-0 flipped to 1-2 on the third ball), and a player
  // scored for balls the OPPONENT had potted into their group. One
  // basis, from the first shot to the last: your score is the balls
  // YOU put down (the game ball itself never counts). Versão 2.25:
  // one refinement the owner demanded — with the groups set, putting
  // down the OPPONENT'S ball is not your point: the engine no longer
  // credits it to the shooter at all (it still drops and still
  // shrinks the owner's tray of remaining balls, but it enters
  // nobody's score).
  const scoreFor = (p: 0 | 1): number => {
    if (!hud) return 0;
    return hud.potted[p].filter((n) => n !== (cfg.mode === "9ball" ? 9 : 8)).length;
  };

  // The ball tray on each plate. Before any group exists it is a row of
  // COMPLETELY EMPTY circles — no balls, no numbers, no group claimed,
  // exactly like the reference game. While the table is open, every
  // ball a player pots FILLS a circle on their own tray the moment it
  // drops (Versão 2.24), so a potted ball is always visible up top.
  // The moment the groups are set, each plate SEPARATES the balls: it
  // shows ALL of that player's own balls (lisas on one plate,
  // listradas on the other), rendered with their numbers, so it is
  // always obvious which ball belongs to whom — and from then on every
  // ball LEAVES the plate as it is pocketed, so the row only ever
  // shows what that player still has on the table. Once the group is
  // cleared, the 8 appears as the target circle (showEight).
  //   · Open table (no group yet): seven circles that fill, one by
  //     one, with the balls this player has potted so far.
  //   · Groups set: `shown` is the player's group balls still in play,
  //     in number order; each one disappears from the plate when downed
  //     (whoever pocketed it — downing an opponent's ball removes it
  //     from the OPPONENT's plate).
  //   · 9 Ball: nine circles fill with the balls this player pocketed.
  const trayFor = (p: 0 | 1): { shown: number[]; slots: number; showEight: boolean; grouped: boolean } => {
    if (!hud) return { shown: [], slots: 7, showEight: false, grouped: false };
    if (cfg.mode === "9ball") {
      return { shown: hud.potted[p].filter((n) => n !== 9).slice(0, 9), slots: 9, showEight: false, grouped: false };
    }
    const g = hud.groups[p];
    if (!g) {
      // Open table (Versão 2.24): the tray fills with the balls THIS
      // player has potted so far, in the order they dropped — before
      // this, a break that potted 2 balls left both trays showing
      // blank circles (groups are only set by the first post-break
      // pot), so the owner could not see WHICH balls had fallen even
      // though the score already counted them. Once the groups are
      // set the tray switches to the remaining-balls display below.
      const mine = hud.potted[p].filter((n) => n !== 8);
      return { shown: mine, slots: Math.max(7, mine.length), showEight: false, grouped: false };
    }
    const group = g === "solids" ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
    const remaining = group.filter((n) => !hud.downed.includes(n));
    return {
      shown: remaining,
      slots: remaining.length,
      showEight: remaining.length === 0 && !hud.downed.includes(8),
      grouped: true,
    };
  };

  // Match HUD plates copied from the reference screen: a square avatar
  // with a gold frame OUTSIDE the plate, then the blue plate itself —
  // slanted toward the centre score — holding a gold star badge with the
  // level and the player's name on top, and the ball tray underneath.
  // The plates NEVER print a group label — no LISAS/LISTRADAS text and
  // no "mesa aberta": exactly like the reference, nothing claims a group
  // before a ball drops. Once the first ball drops and the groups are
  // set, the trays themselves tell the groups apart: each plate shows
  // all of its owner's balls still on the table, and they leave the
  // plate one by one as they are pocketed.
  const plate = (p: 0 | 1) => {
    const isP0 = p === 0;
    const name = isP0 ? profile.name : cfg.opponentName;
    const nameBadge: BadgeRole = isP0 ? badgeRoleOfProfile(profile) : (cfg.opponentBadgeRole ?? "player");
    const active = hud?.turn === p && !hud?.gameOver;
    const tray = trayFor(p);
    // Versão 2.24: the owner showed the two plates rendering at
    // DIFFERENT sizes — his plate taller than the AI's, the 7th tray
    // ball and both names cut by the centre score. Two causes: the
    // plate height used to follow its content (a 16px name row made
    // one plate taller than a 10.5px one), and the 2.19 tray balls
    // (15px × 7 + gaps ≈ 120px) simply did not fit the ~113px plate,
    // so the last ball slid under the score. Now the plate has a
    // FIXED height (both sides identical, content centred inside),
    // the tray balls are 12px (9 Ball 10px) — 7 × 12 + 6 × 2 = 96px,
    // inside the plate with room to spare — and the name steps start
    // a point lower so even the longest names fit on one line.
    const ballSize = cfg.mode === "9ball" ? 13 : 16;
    // v2.68 (nome cortado "ADMI..." no vídeo): num celular de 360px a
    // placa tinha ~100px úteis e "ADMIN GG" a 13,5px não cabia ao lado
    // da estrela de nível. A estrela saiu da linha do nome (foi para o
    // canto do avatar), o avatar encolheu para 38px e a fonte desce
    // mais degraus — o nome aparece COMPLETO, sem reticências.
    // com o selo ✓ ao lado, desce um degrau para o nome seguir completo
    const nameLen = name.length + (nameBadge !== "player" ? 2 : 0);
    // v2.83 (print do dono): no Android a fonte é mais larga que no
    // teste local e "ADMIN GG" + selo cortava com reticências. Degraus
    // um ponto menores, avatar de 32px e sem o ponto amarelo da vez
    // (a borda dourada já mostra quem joga) — nome COMPLETO sempre.
    const nameSize =
      nameLen >= 20 ? 6 : nameLen >= 18 ? 6.5 : nameLen >= 16 ? 7 : nameLen >= 14 ? 8 : nameLen >= 12 ? 9 : nameLen >= 10 ? 10 : nameLen >= 8 ? 11.5 : 13.5;
    // level on the gold star: the player's real profile level; an AI
    // opponent shows its difficulty persona's level and an online
    // opponent their own real level
    const persona = !isP0 && cfg.opponent === "ai" && !cfg.online ? AI_LEVELS[cfg.difficulty] : undefined;
    const level = isP0 ? profile.level : (cfg.opponentLevel ?? persona?.level);
    // Foto de perfil na partida (v2.65): a placa mostrava um ícone
    // genérico quando a foto do jogo estava equipada. O avatarKey
    // "foto-..." tem a imagem real em AVATAR_IMAGES, mas a placa só
    // olhava photoUrl — que só existe para foto enviada (a foto do
    // jogo nunca vai para lá, nem no matchmaking nem no getState).
    // Mesma resolução do AvatarBadge: foto do jogo vence, depois a
    // foto enviada, depois a imagem do avatar (ex.: Esfera do Dragão),
    // e só então o ícone.
    const avatarKey = isP0 ? profile.avatar : opponentAvatar;
    const rawPhoto = isP0 ? profile.photoUrl : cfg.opponentPhotoUrl || undefined;
    const plateImg =
      (avatarKey.startsWith("foto-") ? AVATAR_IMAGES[avatarKey] : undefined) ??
      rawPhoto ??
      AVATAR_IMAGES[avatarKey];
    const avatarDef = avatarByKey(avatarKey);
    const AvatarIcon = avatarDef.icon;
    const frameBorder = isP0 && frameCss && frameCss !== "transparent" ? frameCss : "#f5c542";
    // Cabeçalho redesenhado (pedido do Tiago, pente fino): placa
    // profissional na identidade GG — preto profundo, roxo neon, azul
    // elétrico e dourado metálico, cantos arredondados, brilho discreto
    // no topo e borda dourada acesa na vez do jogador. Avatar/foto
    // integrado dentro da placa, nome em fonte de jogo (stack do
    // sistema, peso 900 itálico, sem baixar fonte externa) completo e
    // centralizado, e as casinhas das bolas MAIORES (16px no 8 Ball,
    // 13px no 9 Ball) numa faixa própria embaixo do nome.
    return (
      <div
        className="relative min-w-0 flex-1"
        style={{
          borderRadius: 16,
          background: active
            ? "linear-gradient(155deg, rgba(124,58,237,0.55) 0%, rgba(21,11,38,0.97) 42%, rgba(8,20,48,0.97) 100%)"
            : "linear-gradient(155deg, rgba(88,28,175,0.38) 0%, rgba(13,6,32,0.97) 45%, rgba(5,15,38,0.97) 100%)",
          border: `1.5px solid ${active ? "rgba(245,197,66,0.95)" : "rgba(168,85,247,0.55)"}`,
          boxShadow: active
            ? "0 0 0 1px rgba(0,0,0,0.55), 0 0 16px rgba(245,197,66,0.45), 0 8px 20px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.22)"
            : "0 0 0 1px rgba(0,0,0,0.55), 0 8px 20px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.14)",
          padding: "6px 6px 7px",
        }}
      >
        {/* filete dourado/roxo no topo da placa */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-3 top-0 h-[2px] rounded-full"
          style={{ background: active ? "linear-gradient(90deg, transparent, #f5c542, transparent)" : "linear-gradient(90deg, transparent, rgba(168,85,247,0.8), transparent)" }}
        />
        <div className="flex min-w-0 items-center gap-1" style={{ flexDirection: isP0 ? "row" : "row-reverse" }}>
          {/* v5.5: foto encaixada na moldura — com VIP equipada a
              foto vira círculo do diâmetro do miolo do anel e a arte
              entra centrada a 108% (miolo = foto), com margem
              reservada para coroa/placa não serem cortadas pela
              placa nem invadirem o nome. Sem VIP, como era. */}
          <div
            className="relative shrink-0"
            style={{
              width: 32,
              height: 32,
              margin: isP0 && profile.equippedFrame === "frame-vip" ? "4px 6px" : undefined,
            }}
          >
            <div
              className="flex h-full w-full items-center justify-center overflow-hidden text-white"
              style={{
                borderRadius:
                  isP0 && profile.equippedFrame === "frame-vip"
                    ? "50%"
                    : avatarKey.startsWith("foto-")
                      ? 10
                      : 12,
                background: avatarDef.bg,
                border: `2px solid ${frameBorder}`,
                boxShadow: "0 0 0 1px rgba(0,0,0,0.6), 0 4px 10px rgba(0,0,0,0.55), inset 0 -8px 14px rgba(0,0,0,0.35)",
              }}
              role="img"
              aria-label={tr("Avatar de {name}", { name })}
            >
              {plateImg ? (
                <img src={plateImg} alt="" className="block h-full w-full object-cover object-center" />
              ) : (
                <AvatarIcon size={20} strokeWidth={2.2} aria-hidden />
              )}
            </div>
            {isP0 && profile.equippedFrame === "frame-vip" && (
              <span
                aria-hidden
                className="pointer-events-none absolute"
                style={{
                  left: "50%",
                  top: "50%",
                  width: 35,
                  height: 35,
                  transform: "translate(-50%, -50%)",
                }}
              >
                <FrameArt kind="vip" size={35} />
              </span>
            )}
          </div>
          {/* v2.85 (pedido do dono: "o nível está por cima da foto"):
              a pílula dourada saiu de cima da foto/avatar (era absolute
              sobre a borda inferior) e entrou no fluxo da placa, logo
              ABAIXO do nome — não cobre foto, nome, selo nem casinhas,
              não vaza da placa e vale dos dois lados (a coluna fica ao
              lado da foto; no adversário o row-reverse espelha tudo). */}
          <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-[2px]">
          <p
            className="w-full min-w-0 overflow-hidden text-center leading-tight whitespace-nowrap text-ellipsis text-white"
            style={{
              fontSize: nameSize,
              fontFamily: "'Avenir Next', 'Segoe UI', system-ui, -apple-system, Roboto, sans-serif",
              fontWeight: 900,
              fontStyle: "italic",
              letterSpacing: "-0.01em",
              textShadow: "0 2px 5px rgba(0,0,0,0.65), 0 0 12px rgba(168,85,247,0.35)",
            }}
            title={name}
          >
            <PlayerName name={name} badgeRole={nameBadge} badgeSize={Math.max(9, Math.round(nameSize) - 1)} vip={isP0 && profile.vipActive} />
          </p>
          {level !== undefined && (
            <span
              className="flex h-[18px] shrink-0 items-center gap-0.5 rounded-full px-1.5 whitespace-nowrap"
              style={{
                background: "linear-gradient(180deg, #ffe08a, #f5c542 55%, #d99a06)",
                border: "1.5px solid rgba(74,47,4,0.9)",
                boxShadow: "0 3px 8px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.65)",
                color: "#3a2402",
                fontSize: 10,
                fontWeight: 900,
                lineHeight: 1,
              }}
              role="img"
              aria-label={tr("Nível {level}", { level })}
            >
              <Star size={10} fill="#3a2402" strokeWidth={1.6} aria-hidden />
              {tr("Nv. {level}", { level: fmt(level) })}
            </span>
          )}
          </div>
        </div>
        {/* casinhas das bolas: vazias na mesa aberta; depois da definição
            mostram as bolas do grupo e saem ao encaçapar (regra intacta) */}
        <div
          className="mt-1.5 flex items-center justify-center gap-[2px] rounded-full px-1 py-[3px]" // v2.85: pílula no fluxo (abaixo do nome), respiro menor
          style={{
            background: "rgba(0,0,0,0.42)",
            border: "1px solid rgba(130,160,255,0.22)",
            boxShadow: "inset 0 2px 6px rgba(0,0,0,0.65), inset 0 -1px 0 rgba(255,255,255,0.06)",
          }}
          role="img"
          aria-label={
            tray.grouped
              ? tray.showEight
                ? tr("{name} limpou o grupo: falta a bola 8", { name })
                : tr("Bolas de {name} ainda na mesa: {balls}", { name, balls: tray.shown.join(", ") })
              : tray.shown.length === 0
                ? tr("{name} ainda não encaçapou nenhuma bola", { name })
                : tr("Bolas encaçapadas por {name}: {balls}", { name, balls: tray.shown.join(", ") })
          }
        >
          {Array.from({ length: tray.slots }, (_, i) => {
            const n = tray.shown[i];
            return n === undefined ? <EmptySlot key={i} size={ballSize} /> : <BallDot key={i} n={n} size={ballSize} colors={cfg.ballColors ?? BALL_COLORS} disc={cfg.ballDisc ?? "#f8f7f2"} />;
          })}
          {tray.showEight && (
            <span
              className="inline-flex shrink-0 items-center justify-center rounded-full"
              style={{ boxShadow: "0 0 0 2px var(--gold), 0 0 10px rgba(245,197,66,0.65)", borderRadius: "9999px" }}
            >
              <BallDot n={8} size={ballSize} colors={cfg.ballColors ?? BALL_COLORS} disc={cfg.ballDisc ?? "#f8f7f2"} />
            </span>
          )}
        </div>
      </div>
    );
  };

  const gameOver = hud?.gameOver || finalWinner !== null;
  const winner = finalWinner ?? hud?.winner ?? null;
  // Versão 2.48 (aposta): o líquido da aposta vem no myRewards ao
  // vivo (o recordMatch local não tem esse campo — por isso o cast).
  const liveWagerNet = (rewards as unknown as { wager?: number } | null)?.wager ?? 0;
  const liveFragment = (rewards as unknown as { fragment?: FragmentAward | null } | null)?.fragment ?? null;

  return (
    <div
      className="gg-match-root fixed inset-0 z-40 flex flex-col"
      style={{
        overflowX: "clip",
        background:
          "radial-gradient(130% 70% at 50% -10%, rgba(38,84,160,0.5) 0%, rgba(38,84,160,0) 55%), repeating-linear-gradient(45deg, rgba(255,255,255,0.012) 0 2px, transparent 2px 4px), linear-gradient(180deg, #0c1e3e 0%, #081630 55%, #050f22 100%)",
      }}
    >
      {tutorialOpen && !gameOver && (
        <FirstMatchTutorial hasAbility={!!cfg.cueAbility} onDone={closeTutorial} />
      )}
      {/* top bar copied from the reference screen: round blue back
          button on the left, the golden GG BILHAR logo centred on top,
          and the "…" and "✕" square buttons on the right */}
      <div className="gg-safe-top-sm grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-2">
        <button
          type="button"
          aria-label={tr("Voltar ao lobby")}
          className="flex h-10 w-10 items-center justify-center justify-self-start rounded-2xl text-white"
          style={{
            background: "linear-gradient(155deg, rgba(124,58,237,0.65), rgba(13,6,32,0.97) 55%, rgba(8,20,48,0.97))",
            border: "1.5px solid rgba(168,85,247,0.7)",
            boxShadow: "0 6px 16px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.22)",
          }}
          onClick={requestExitMatch}
        >
          <ArrowLeft size={22} strokeWidth={2.6} aria-hidden />
        </button>
        <img
          src={logoImg}
          alt="GG Bilhar"
          className="h-[52px] w-auto object-contain"
          style={{ filter: "drop-shadow(0 3px 8px rgba(0,0,0,0.6))" }}
        />
        {/* v3.1 (pedido do Tiago): sem os 3 pontinhos no topo — o
            botão de pausa da coluna lateral já abre o mesmo menu
            (openMenu), com tudo que estava aqui. Espaçador mantém o
            logo centrado. */}
        <span className="h-10 w-10 justify-self-end" aria-hidden />
      </div>

      {/* player plates with the 0-0 score between them, like the
          reference: avatar + name + level star + ball tray per side */}
      <div className="flex items-stretch gap-2 px-2 pt-1">
        {plate(0)}
        {/* the centre carries ONLY the score, exactly like the
            reference — the 45s turn clock (Versão 2.25, 45s na v2.68) lives in the
            side column, where the decorative match clock used to be */}
        <div className="flex w-[38px] shrink-0 items-center justify-center">
          <span
            className="gg-kit-score flex items-center justify-center rounded-2xl px-1 py-2 text-[15.5px] leading-none whitespace-nowrap text-white tabular-nums"
            style={{
              fontFamily: "'Avenir Next', 'Segoe UI', system-ui, -apple-system, Roboto, sans-serif",
              fontWeight: 900,
              fontStyle: "italic",
              background: "linear-gradient(160deg, rgba(245,197,66,0.32), rgba(21,11,38,0.97) 48%, rgba(8,20,48,0.97))",
              border: "1.5px solid rgba(245,197,66,0.8)",
              boxShadow: "0 0 14px rgba(245,197,66,0.28), 0 8px 18px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.25)",
              textShadow: "0 2px 6px rgba(0,0,0,0.65)",
            }}
            aria-label={tr("Placar: você {a}, adversário {b}. Tempo da vez: {t} segundos.", { a: scoreFor(0), b: scoreFor(1), t: timeLeft })}
          >
            {scoreFor(0)}<span className="mx-0.5 text-[var(--gold)]">–</span>{scoreFor(1)}
          </span>
        </div>
        {plate(1)}
      </div>

      {/* Versão 2.48 (aposta + torneio): o valor da aposta vale para os
          dois antes e durante a partida — "Jogo X de 3" é a série da
          revanche (aposta dobra a cada jogo). Partida de torneio não
          tem aposta: mostra o torneio e a fase. */}
      {isLive && liveView && (liveView.wager || liveView.tournament) && (
        <div className="flex shrink-0 items-start justify-center px-2 pt-1" style={{ height: 34 }} aria-hidden={gameOver}>
          <span className="flex items-center gap-1.5 rounded-full border border-[rgba(245,197,66,0.75)] px-3 py-1.5 text-[11px] leading-none font-black whitespace-nowrap text-[var(--gold)]" style={{ visibility: gameOver ? "hidden" : "visible", background: "linear-gradient(155deg, rgba(245,197,66,0.22), rgba(13,6,32,0.96) 55%)", boxShadow: "0 6px 16px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.18)" }}><Coins size={13} aria-hidden />
            {liveView.wager
              ? tr("Aposta: {n} moedas • Jogo {g} de 3", { n: fmt(liveView.wager.amount), g: liveView.wager.game })
              : tr("Torneio • {stage}", { stage: tr(STAGE_LABELS[liveView.tournament!.stage] ?? "Fase do torneio") })}
          </span>
        </div>
      )}

      {/* live match notices — Versão 2.20: a slim strip of its own
          BETWEEN the plates and the table, OUTSIDE the table: smaller
          type (11px), one line, hugging the left edge above the felt.
          The owner asked twice for the letters off the table; the
          message text itself is unchanged (engine message + short turn
          hint, or the picked quick-chat phrase) */}
      {hud && (
        // v2.85 (vídeo do dono: avisos sobrepostos + mesa fantasma nas
        // trocas de vez): a faixa do aviso tinha altura variável (1 ou
        // 2 linhas conforme o texto) e o botão "Confirmar posição"
        // aparecia/sumia embaixo — cada troca de vez empurrava e
        // redimensionava a mesa, e o frame da transição mostrava o
        // texto/mesa anterior misturado com o novo. Agora a faixa tem
        // ALTURA FIXA de 2 linhas (aviso inteiro, sem corte, como na
        // v2.83) e fica reservada mesmo no fim da partida: a mesa não
        // muda mais de tamanho nem de lugar entre uma vez e outra.
        <div className="flex shrink-0 px-2 pt-1" style={{ height: 50 }}>
          {!gameOver && (
          <div
            className="gg-kit-turn flex h-full w-full min-w-0 items-center justify-center overflow-hidden rounded-2xl px-2.5 py-1"
            style={{
              background: "linear-gradient(155deg, rgba(37,99,235,0.55), rgba(13,6,32,0.96) 58%)",
              border: "1px solid rgba(96,165,250,0.65)",
              boxShadow: "0 6px 16px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.2)",
            }}
            role="status"
          >
            <p
              // v2.85: key pelo texto — aviso novo monta limpo, sem
              // fantasma do anterior (um aviso por vez, PT/EN)
              key={`${chatPhrase ?? ""}|${hud.message}|${hud.subMessage}|${hud.turn}`}
              className="gg-match-notice-text min-w-0 text-center text-[12px] leading-snug font-bold break-words text-white"
              style={{ textShadow: "0 1px 2px rgba(0,0,0,0.35)" }}
            >
              {chatPhrase ??
                (tr(hud.message) ||
                  // v2.65: numa partida ONLINE o adversário é uma pessoa
                  // real — o texto reserva não pode dizer "A IA está
                  // pensando…" quando é a vez dele. Mostra o nome dele.
                  (hud.turn === 0 || cfg.opponent === "local"
                    ? tr("Sua vez de jogar")
                    : isLive
                      ? tr("Vez de {name}", { name: cfg.opponentName })
                      : tr("A IA está pensando…"))) +
                  (!chatPhrase && hud.subMessage && tr(hud.message).length + tr(hud.subMessage).length <= 46 ? ` · ${tr(hud.subMessage)}` : "")}
            </p>
          </div>
          )}
        </div>
      )}

      {/* 3D table + side column: the table stays fixed and vertical;
          the column beside it carries the turn clock, pause, the
          ability/zoom button, chat, the spin disc (Efeito) and the
          power bar with its percentage — the reference layout */}
      <div className="flex min-h-0 flex-1 pt-1">
        <div
          ref={wrapRef}
          className="relative min-h-0 min-w-0 flex-1 touch-none"
          onPointerDown={(e) => {
            // only touches that land on the canvas itself drive the game:
            // the shot controls live in the side column beside the table
            if (e.target !== canvasRef.current) return;
            if (dragRef.current) return; // v4.9: já há um dedo mirando
            dragRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
            // v4.0: ancora o estabilizador da mira no toque (sem salto)
            engineRef.current?.beginAimDrag(e.clientX, e.clientY, e.timeStamp);
            if (hud?.placing && myTurn) placeFromEvent(e);
          }}
          onPointerMove={(e) => {
            if (e.target !== canvasRef.current) return;
            if (!dragRef.current || e.pointerId !== dragRef.current.pointerId) return;
            if (hud?.placing && myTurn) {
              placeFromEvent(e);
              return;
            }
            const eng = engineRef.current;
            if (!eng) return;
            // Arrastar só mira: o taco pivota na ponta junto à branca,
            // com a mesa fixa vertical, e o CORPO do taco acompanha o
            // dedo (aimDrag.ts). v4.0: o movimento passa pelo
            // estabilizador (AimDragFilter) — sem tremida/oscilação,
            // sem salto ao tocar/soltar — e a escala nova é Baixa
            // ≈0,07°/px (bem baixa, ajuste fino), Normal ≈0,34°/px,
            // Alta ≈0,76°/px. Eventos coalescidos entram um a um com
            // o timestamp de cada um; o filtro é independente da taxa.
            const sens = AIM_SENSITIVITY_FACTORS[aimSens];
            const native = e.nativeEvent as PointerEvent & {
              getCoalescedEvents?: () => PointerEvent[];
            };
            const points = native.getCoalescedEvents?.() ?? [];
            const moves = points.length > 0 ? points : [e];
            for (const m of moves) {
              dragRef.current.lastX = m.clientX;
              dragRef.current.lastY = m.clientY;
              eng.aimDragMove(m.clientX, m.clientY, m.timeStamp, sens);
            }
          }}
          onPointerUp={(e) => {
            if (!dragRef.current || e.pointerId !== dragRef.current.pointerId) return;
            dragRef.current = null;
            engineRef.current?.endAimDrag();
          }}
          onPointerCancel={(e) => {
            if (!dragRef.current || e.pointerId !== dragRef.current.pointerId) return;
            dragRef.current = null;
            engineRef.current?.endAimDrag();
          }}
        >
          <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" aria-label={tr("Mesa de sinuca 3D do GG Bilhar")} />
          {/* Versão 2.20: NOTHING is written over the table any more —
              the live match notices moved out into the slim strip above
              the table (between the plates and the table row), smaller
              and off the felt, as the owner asked twice */}
          {engineError && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/80 p-6">
              <div className="gg-panel max-w-sm p-5 text-center">
                <p className="font-black text-red-400">{tr("Erro no motor 3D")}</p>
                <p className="mt-2 text-sm text-[var(--dim)]">{engineError}</p>
                <button type="button" className="gg-btn-primary mt-4 px-4 py-2" onClick={exitMatch}>{tr("Voltar ao lobby")}</button>
              </div>
            </div>
          )}
          {!engineReady && !engineError && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#081630]">
              <p className="gg-panel px-4 py-2 text-sm font-bold">{tr("Preparando a mesa…")}</p>
            </div>
          )}
        </div>

        {/* side column, top to bottom like the reference: turn clock,
            pause, ability (or camera zoom), chat, spin disc, power bar */}
        <div className="flex min-h-0 w-[68px] shrink-0 flex-col items-center gap-2 pr-2 pl-1">
          {/* the TURN clock pill (Versão 2.25; 45s na v2.68): the 45
              seconds of the current play, counting down live — at zero
              the turn passes with a foul. It must fit INSIDE the
              column: icon + "0:45" at these sizes total ~44px, so the pill never
              spills past the right edge of the screen. In the last 5
              seconds the pill turns red so the player sees the time
              running out. */}
          <div
            className="flex w-full shrink-0 items-center justify-center gap-1 rounded-full px-1 py-1.5"
            style={{
              background: "linear-gradient(155deg, rgba(124,58,237,0.45), rgba(13,6,32,0.97) 55%, rgba(8,20,48,0.97))",
              border: `1.5px solid ${timeLeft <= 5 && (hud?.aiming || hud?.placing) && !gameOver ? "rgba(248,113,113,0.95)" : "rgba(245,197,66,0.85)"}`,
              boxShadow: "0 6px 16px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.2)",
            }}
            role="timer"
            aria-label={tr("Tempo da jogada: {t} segundos restantes", { t: timeLeft })}
          >
            <Clock size={11} className={`shrink-0 ${timeLeft <= 5 && (hud?.aiming || hud?.placing) && !gameOver ? "text-red-400" : "text-white"}`} aria-hidden />
            <span className={`text-[12px] leading-none font-black whitespace-nowrap tabular-nums ${timeLeft <= 5 && (hud?.aiming || hud?.placing) && !gameOver ? "text-red-400" : "text-white"}`}>
              0:{String(timeLeft).padStart(2, "0")}
            </span>
          </div>
          <button
            type="button"
            aria-label={tr("Pausar partida")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white"
            style={{
              background: "linear-gradient(155deg, rgba(124,58,237,0.55), rgba(13,6,32,0.97) 55%, rgba(8,20,48,0.97))",
              border: "1.5px solid rgba(168,85,247,0.65)",
              boxShadow: "0 4px 10px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.3)",
            }}
            onClick={openMenu}
          >
            <Pause size={20} fill="currentColor" aria-hidden />
          </button>
          {cfg.cueAbility ? (
            <button
              type="button"
              aria-label={tr("Habilidade ativa: {name}. {desc} Usos restantes: {a} de {b}.", { name: abilityName(cfg.cueAbility), desc: abilityDesc(cfg.cueAbility), a: abilityUi?.usesLeft ?? cfg.cueAbility.uses, b: cfg.cueAbility.uses })}
              className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-2xl text-white disabled:opacity-40"
              style={{
                background:
                  abilityUi?.armed || (abilityUi?.activeLeft ?? 0) > 0
                    ? `${cfg.cueAbility.color}55`
                    : "linear-gradient(180deg, #2b6cd4, #144a94)",
                border: `1.5px solid ${cfg.cueAbility.color}`,
                boxShadow:
                  abilityUi?.armed || (abilityUi?.activeLeft ?? 0) > 0
                    ? `0 0 14px ${cfg.cueAbility.color}88`
                    : "0 4px 10px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.3)",
              }}
              disabled={
                // v4.9: Sorte do Aipo não se aplica ao vivo (servidor)
                (isLive && cfg.cueAbility.kind === "sorte-aipo") ||
                !hud?.aiming ||
                !myTurn ||
                !abilityUi ||
                abilityUi.usesLeft <= 0 ||
                abilityUi.cooldownLeft > 0 ||
                abilityUi.armed ||
                abilityUi.activeLeft > 0
              }
              onClick={() => {
                const eng = engineRef.current;
                if (eng?.activateAbility()) {
                  setAbilityUi(eng.getAbilityState());
                  // v2.85: sem toast sobre a mesa — o próprio botão já
                  // mostra "Armada!"/contagem; o aviso flutuante cobria
                  // a parte de baixo do feltro na hora de mirar.
                }
              }}
            >
              <Zap size={17} fill={cfg.cueAbility.color} style={{ color: cfg.cueAbility.color }} aria-hidden />
              <span className="text-[10px] leading-none font-black tabular-nums">
                {abilityUi?.armed
                  ? tr("Armada!")
                  : (abilityUi?.activeLeft ?? 0) > 0
                    ? `${Math.ceil(abilityUi!.activeLeft)}s`
                    : (abilityUi?.cooldownLeft ?? 0) > 0
                      ? `${Math.ceil(abilityUi!.cooldownLeft)}s`
                      : `×${abilityUi?.usesLeft ?? cfg.cueAbility.uses}`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              aria-label={tr("Alternar zoom da câmera")}
              aria-pressed={zoomed}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white"
              style={{
                background: "linear-gradient(155deg, rgba(124,58,237,0.55), rgba(13,6,32,0.97) 55%, rgba(8,20,48,0.97))",
                border: "1.5px solid rgba(168,85,247,0.65)",
                boxShadow: "0 4px 10px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.3)",
              }}
              onClick={() => {
                engineRef.current?.zoom(zoomed ? 0.35 : -0.35);
                setZoomed(!zoomed);
              }}
            >
              <ZoomIn size={20} aria-hidden />
            </button>
          )}
          {/* quick chat — v2.85: SÓ no online, onde a frase chega ao
              adversário de verdade. Contra a IA/local o botão não tinha
              função nenhuma e saiu da coluna; continua respeitando o
              "Abrir chat" das Configurações. */}
          {isLive && chatOn && (
          <div className="relative shrink-0">
            <button
              type="button"
              aria-label={tr("Mensagens rápidas")}
              aria-expanded={chatOpen}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white"
              style={{
                background: "linear-gradient(155deg, rgba(124,58,237,0.55), rgba(13,6,32,0.97) 55%, rgba(8,20,48,0.97))",
                border: "1.5px solid rgba(168,85,247,0.65)",
                boxShadow: "0 4px 10px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.3)",
              }}
              onClick={() => setChatOpen((o) => !o)}
            >
              <MessageCircle size={20} fill="currentColor" aria-hidden />
            </button>
            {chatOpen && (
              <div className="gg-panel gg-pop absolute top-0 right-full z-20 mr-1.5 w-48 p-1.5" role="menu" aria-label={tr("Frases rápidas")}>
                <p className="px-3 pt-1.5 pb-1 text-[10px] font-black tracking-wide text-[var(--dim)] uppercase">{tr("Frases rápidas")}</p>
                {equippedPhrases.map((phrase) => (
                  <button
                    key={phrase.id}
                    type="button"
                    role="menuitem"
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-bold text-white hover:bg-white/10"
                    onClick={() => pickPhrase(phrase)}
                  >
                    <MessageCircle size={14} className="shrink-0 text-[var(--gold)]" aria-hidden />
                    <span className="min-w-0 break-words">{tr(phrase.text)}</span>
                  </button>
                ))}
                <p className="px-3 pt-1 pb-1.5 text-[10px] leading-snug font-semibold text-[var(--dim)]">
                  {tr("Troque suas frases em Loja → Frases (até 5 equipadas).")}
                </p>
              </div>
            )}
          </div>
          )}
          {/* the spin disc (Efeito) sits HIGHER in the column and a
              touch smaller (Versão 2.19: owner asked for the white
              ball with the red dot smaller and raised), right under
              the chat button instead of down by the power bar */}
          <SpinPad
            size={46}
            spin={spin}
            disabled={!hud?.aiming || !myTurn}
            onChange={(s) => {
              setSpin(s);
              engineRef.current?.setSpin(s.x, s.y);
            }}
          />
          <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-end gap-2 pb-0.5">
            <PowerBar
              bare
              height={240}
              value={power}
              disabled={!hud?.aiming || !myTurn}
              onChange={(v) => {
                setPower(v);
                const eng = engineRef.current;
                eng?.setPower(v);
                eng?.setCharging(true);
              }}
              onShoot={() => {
                const eng = engineRef.current;
                eng?.setCharging(false);
                eng?.shoot();
                // a tacada saiu com a força puxada; a barra volta ao
                // zero na hora, pronta para a próxima mira
                resetPowerBar();
              }}
              onCancel={(afterPull) => {
                // v3.0: cancelou (voltou ao topo / toque sem puxar /
                // gesto do sistema) — barra zera, tacada NÃO sai
                engineRef.current?.setCharging(false);
                resetPowerBar();
                toast(
                  afterPull
                    ? tr("Tacada cancelada")
                    : tr("Puxe a barra para baixo e solte para tacar"),
                );
              }}
            />
          </div>
        </div>
      </div>

      {/* ball-in-hand confirmation: a bar under the table, never a
          button floating on the felt */}
      {/* v2.85: espaço do botão SEMPRE reservado (altura fixa) — ele
          aparecer/sumir na bola na mão redimensionava a mesa e gerava
          o frame fantasma na troca de vez. Fora da bola na mão o
          espaço fica vazio e a mesa mantém o mesmo tamanho sempre. */}
      <div className="shrink-0 px-2 pb-1.5" style={{ height: 46 }}>
        {hud?.placing && myTurn && (
          <button
            type="button"
            className="gg-btn-gold gg-pop h-full w-full px-5 text-sm disabled:opacity-45"
            disabled={!hud.placeValid}
            onClick={() => {
              if (isLive) {
                void confirmLivePlacement();
                return;
              }
              engineRef.current?.confirmPlacement();
            }}
          >
            <Hand size={16} className="mr-1 inline" />
            {hud.placeValid
              ? tr("Confirmar posição")
              : hud.breakPlacement
                ? tr("Posição ocupada — mova a branca na cozinha")
                : tr("Posição ocupada — mova a branca")}
          </button>
        )}
      </div>

      {/* Versão 2.19: the fine-aim ruler under the table is GONE (the
          owner asked to remove it) — fine aim is the drag on the table
          itself, and there is still no TACAR button: pulling the power
          bar in the side column from top to bottom and releasing it
          shoots. The safe-area padding lives on the table row now. */}
      <div className="pb-safe" aria-hidden />

      {/* Configurações — the in-match menu, rebuilt in Versão 2.20 to
          match the owner's reference panel: bright-blue card with the
          Música / SXF / Vibração pill switches, Abrir chat, the Língua
          and Controle buttons, the big red Saída and the Regras link.
          Every control is wired: SXF is the engine's SFX mute, Música
          starts/stops the engine's synthesized music loop, Vibração
          gates the engine's haptics, Abrir chat shows/hides the
          quick-chat button, Controle holds the aim sensitivity and the
          restart, Saída leaves the match (no result recorded) */}
      {/* v3.0 confirmação de saída: toque acidental na seta/Saída não
          custa a partida nem a aposta */}
      {confirmExit && !gameOver && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/70 p-5">
          <div
            className="gg-panel-solid gg-pop w-full max-w-[340px] p-5 text-center"
            role="alertdialog"
            aria-modal="true"
            aria-label={tr("Sair da partida?")}
          >
            <h2 className="text-lg font-black">{tr("Sair da partida?")}</h2>
            <p className="mt-2 text-sm leading-relaxed font-semibold text-[var(--dim)]">
              {isLive && liveView?.wager
                ? tr("Sair agora conta como abandono: você pode perder a partida e a aposta de {n} moedas.", {
                    n: fmt(liveView.wager.amount),
                  })
                : isLive && liveView?.tournament
                  ? tr("Sair agora conta como abandono e você pode perder a partida do torneio.")
                  : isLive
                    ? tr("Sair agora conta como abandono e você pode perder a partida.")
                    : tr("Sair da partida? O resultado não será salvo.")}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                className="gg-btn-gold px-4 py-3 text-sm"
                onClick={() => setConfirmExit(false)}
              >
                {tr("Continuar jogando")}
              </button>
              <button
                type="button"
                className="gg-btn-ghost px-4 py-3 text-sm text-red-300"
                onClick={() => {
                  setConfirmExit(false);
                  exitMatch();
                }}
              >
                {tr("Sair mesmo assim")}
              </button>
            </div>
          </div>
        </div>
      )}

      {paused && !gameOver && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60 p-5">
          <div
            className="gg-pop w-full max-w-[340px] overflow-hidden"
            style={{
              background: "linear-gradient(180deg, #0e72e8 0%, #0a53c4 48%, #073e8f 100%)",
              border: "2px solid #4cc3ff",
              borderRadius: 18,
              boxShadow: "0 0 0 2px rgba(14,116,233,0.5), 0 18px 44px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.35)",
            }}
            role="dialog"
            aria-modal="true"
            aria-label={tr("Configurações da partida")}
          >
            <div className="relative flex items-center justify-center px-4 pt-3 pb-1">
              {menuView !== "main" && (
                <button
                  type="button"
                  aria-label={tr("Voltar às configurações")}
                  onClick={() => setMenuView("main")}
                  className="absolute left-3 flex h-8 w-8 items-center justify-center rounded-lg text-white"
                  style={{
                    background: "linear-gradient(180deg, #38bdf8, #0284c7)",
                    border: "1.5px solid rgba(186,230,253,0.9)",
                    boxShadow: "0 3px 8px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.5)",
                  }}
                >
                  <ChevronLeft size={19} strokeWidth={3} aria-hidden />
                </button>
              )}
              <h2
                className="text-[22px] font-black text-white italic"
                style={{ textShadow: "0 2px 0 rgba(3,44,99,0.9), 0 3px 8px rgba(0,0,0,0.45)" }}
              >
                {menuView === "main" ? tr("Configurações") : menuView === "lingua" ? tr("Idioma") : menuView === "controle" ? tr("Controle") : tr("Regras")}
              </h2>
              <button
                type="button"
                aria-label={tr("Fechar configurações e continuar a partida")}
                onClick={() => setPaused(false)}
                className="absolute right-3 flex h-8 w-8 items-center justify-center rounded-lg text-white"
                style={{
                  background: "linear-gradient(180deg, #38bdf8, #0284c7)",
                  border: "1.5px solid rgba(186,230,253,0.9)",
                  boxShadow: "0 3px 8px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.5)",
                }}
              >
                <X size={18} strokeWidth={3} aria-hidden />
              </button>
            </div>

            {menuView === "main" && (
              <div className="px-4 pt-2 pb-4">
                <div className="grid grid-cols-3 gap-2">
                  <CfgToggle label={tr("Música")} icon={<Music size={20} />} on={musicOn} onToggle={toggleMusic} />
                  <CfgToggle label={tr("Efeitos")} icon={<Volume2 size={20} />} on={!muted} onToggle={toggleSfx} />
                  <CfgToggle label={tr("Vibração")} icon={<Vibrate size={20} />} on={vibOn} onToggle={toggleVib} />
                </div>
                {isLive && (
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <CfgToggle label={tr("Abrir chat")} icon={<MessageCircle size={20} />} on={chatOn} onToggle={toggleChat} />
                  </div>
                )}
                <div className="my-3.5 border-t border-white/25" aria-hidden />
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMenuView("lingua")}
                    className="flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-[15px] font-black text-white"
                    style={{
                      background: "linear-gradient(180deg, #2ea3f2, #0b6bcb)",
                      border: "1.5px solid rgba(147,197,253,0.85)",
                      boxShadow: "0 4px 10px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.4)",
                      textShadow: "0 1px 2px rgba(3,44,99,0.6)",
                    }}
                  >
                    <Languages size={19} aria-hidden />{tr("Idioma")}</button>
                  <button
                    type="button"
                    onClick={() => setMenuView("controle")}
                    className="flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-[15px] font-black text-white"
                    style={{
                      background: "linear-gradient(180deg, #2ea3f2, #0b6bcb)",
                      border: "1.5px solid rgba(147,197,253,0.85)",
                      boxShadow: "0 4px 10px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.4)",
                      textShadow: "0 1px 2px rgba(3,44,99,0.6)",
                    }}
                  >
                    <Gamepad2 size={19} aria-hidden />{tr("Controle")}</button>
                </div>
                <div className="my-3.5 border-t border-white/25" aria-hidden />
                <div className="flex flex-col items-center">
                  <button
                    type="button"
                    onClick={requestExitMatch}
                    className="w-[68%] rounded-xl px-4 py-3 text-[20px] font-black text-white italic"
                    style={{
                      background: "linear-gradient(180deg, #fb4d6d, #e11d48 55%, #be123c)",
                      border: "1.5px solid rgba(254,205,211,0.85)",
                      boxShadow: "0 6px 16px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.45)",
                      textShadow: "0 2px 0 rgba(80,7,25,0.55)",
                    }}
                  >{tr("Saída")}</button>
                  <button
                    type="button"
                    onClick={() => setMenuView("regras")}
                    className="mt-2.5 flex items-center gap-1.5 px-2 py-1 text-[15px] leading-tight font-bold text-sky-100 underline underline-offset-4"
                  >
                    <ScrollText size={15} aria-hidden />{tr("Regras")}</button>
                </div>
              </div>
            )}

            {menuView === "lingua" && (
              <div className="px-4 pt-2 pb-4">
                {/* Versão 2.63: antes era só um aviso dizendo que o jogo
                    estava em português — agora é o seletor de verdade:
                    troca o idioma do app inteiro na hora e grava a
                    escolha para a próxima abertura. */}
                <div className="grid grid-cols-2 gap-2" role="group" aria-label={tr("Idioma / Language")}>
                  {(["pt", "en"] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={lang === l}
                      onClick={() => setLang(l)}
                      className="flex items-center justify-between rounded-xl px-3.5 py-3 text-[15px] font-black text-white"
                      style={{
                        background:
                          lang === l
                            ? "linear-gradient(180deg, #38bdf8, #0284c7)"
                            : "linear-gradient(180deg, rgba(3,44,99,0.55), rgba(3,44,99,0.55))",
                        border: "1.5px solid rgba(147,197,253,0.85)",
                        boxShadow: "0 3px 8px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.35)",
                      }}
                    >
                      {l === "pt" ? "Português" : "English"}
                      {lang === l && <Check size={18} className="text-sky-200" aria-hidden />}
                    </button>
                  ))}
                </div>
                <p className="mt-2.5 text-center text-xs font-semibold text-sky-200/90">
                  {lang === "pt"
                    ? "O idioma vale para o jogo inteiro — telas, partida, loja e recarga."
                    : "The language applies to the whole game — screens, matches, shop and top-up."}
                </p>
              </div>
            )}

            {menuView === "controle" && (
              <div className="px-4 pt-2 pb-4">
                <p className="text-[13px] font-bold text-sky-100">{tr("Sensibilidade da mira")}</p>
                <div className="mt-1.5 grid grid-cols-3 gap-2" role="group" aria-label={tr("Sensibilidade da mira")}>
                  {(
                    [
                      { id: "baixa", label: tr("Baixa") },
                      { id: "normal", label: tr("Normal") },
                      { id: "alta", label: tr("Alta") },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      aria-pressed={aimSens === opt.id}
                      onClick={() => {
                        setAimSens(opt.id);
                        saveAimSensitivity(opt.id);
                      }}
                      className="rounded-lg px-3 py-2.5 text-sm font-black text-white"
                      style={{
                        background:
                          aimSens === opt.id
                            ? "linear-gradient(180deg, #38bdf8, #0284c7)"
                            : "linear-gradient(180deg, rgba(3,44,99,0.55), rgba(3,44,99,0.55))",
                        border: "1.5px solid rgba(147,197,253,0.85)",
                        boxShadow: "0 3px 8px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.35)",
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="mt-2.5 text-xs leading-relaxed font-semibold text-sky-200/90">{tr("Arraste o dedo na mesa para girar a mira em volta da bola branca. Na barra de Força, puxe de cima para baixo e solte para tacar — a mira Baixa gira o taco mais devagar, para ajustar o ângulo nos detalhes.")}</p>
                <div className="my-3.5 border-t border-white/25" aria-hidden />
                {!isLive && (
                  <button
                    type="button"
                    className="flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-[15px] font-black text-white"
                    style={{
                      background: "linear-gradient(180deg, #2ea3f2, #0b6bcb)",
                      border: "1.5px solid rgba(147,197,253,0.85)",
                      boxShadow: "0 4px 10px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.4)",
                      textShadow: "0 1px 2px rgba(3,44,99,0.6)",
                    }}
                    onClick={() => {
                      setPaused(false);
                      setGameKey((k) => k + 1);
                    }}
                  >
                    <RotateCcw size={17} aria-hidden />{tr("Reiniciar partida")}</button>
                )}
                {equippedCueItem.stats && (
                  <div className="mt-3 rounded-xl p-3 text-left" style={{ background: "rgba(3,44,99,0.45)" }}>
                    <p className="text-xs font-black text-[var(--gold)]">{itemName(equippedCueItem)}</p>
                    <div className="mt-2">
                      <StatBars stats={equippedCueItem.stats} />
                    </div>
                    {equippedCueItem.ability && (
                      <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug font-semibold text-sky-100/85">
                        <Zap size={12} className="mt-0.5 shrink-0" style={{ color: equippedCueItem.ability.color }} aria-hidden />
                        <span>
                          <strong className="text-white">{abilityName(equippedCueItem.ability)}</strong> — {abilityDesc(equippedCueItem.ability)}
                        </span>
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {menuView === "regras" && (
              <div className="max-h-[46vh] overflow-y-auto px-4 pt-1 pb-4 text-[13px] leading-relaxed font-semibold text-sky-50">
                <p className="font-black text-white">8 Ball</p>
                <p className="mt-1">{tr("Na saída, a bola branca fica atrás da linha dourada (cozinha). A mesa continua aberta depois da quebra: a primeira bola encaçapada fora da saída, sem falta, define os grupos — Lisas (1 a 7) e Listradas (9 a 15). Bola 8 na saída não vence: ela volta para a mesa. Encaçape todas as bolas do seu grupo e só então a bola 8 para vencer — a 8 antes da hora encerra a partida contra você.")}</p>
                <p className="mt-3 font-black text-white">9 Ball</p>
                <p className="mt-1">{tr("A bola branca precisa tocar primeiro na menor bola da mesa. Vence quem encaçapar a bola 9 — vale combinação, desde que o primeiro toque seja na menor bola.")}</p>
                <p className="mt-3 font-black text-white">{tr("Faltas")}</p>
                <p className="mt-1">{tr("É falta, com bola na mão para o adversário: encaçapar a bola branca, não tocar em nenhuma bola, acertar primeiro a bola errada, estourar os 45 segundos da vez ou — depois do toque — nenhuma bola encaçapar nem tocar a tabela. Moedas e diamantes são virtuais, valem só dentro do jogo e não podem ser sacados; a aposta online é só em moedas do jogo.")}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* game over overlay */}
      {gameOver && winner !== null && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 p-5">
          <div className="gg-panel gg-pop w-full max-w-sm p-6 text-center">
            <img src={TROPHY_ART} alt="" aria-hidden draggable={false} className="mx-auto h-[76px] w-[76px] rounded-2xl object-cover select-none" style={winner === 0 ? { boxShadow: "0 0 22px rgba(245,197,66,0.55)" } : { filter: "grayscale(1) brightness(0.6)", opacity: 0.6 }} />
            <h2 className="gg-gold-text mt-2 text-3xl font-black italic">
              {winner === 0 ? tr("VITÓRIA!") : cfg.opponent === "local" ? tr("JOGADOR 2 VENCEU!") : tr("DERROTA")}
            </h2>
            <p className="mt-1 text-sm font-semibold text-[var(--dim)]">{hud?.winReason ? tr(hud.winReason) : tr("Fim de partida.")}</p>
            {rewards ? (
              <div className="mt-4 space-y-1 text-sm font-bold">
                <p className="flex items-center justify-center gap-1.5 text-[var(--gold)]">
                  <Coins size={16} /> +{fmt(rewards.coinsEarned)} {tr("moedas")}
                </p>
                {rewards.gemsEarned > 0 && (
                  <p className="flex items-center justify-center gap-1.5 text-sky-300">
                    <Gem size={16} /> +{fmt(rewards.gemsEarned)} {tr("diamantes")} — {tr("bônus de nível!")}
                  </p>
                )}
                <p className="flex items-center justify-center gap-1.5 text-[var(--accent)]">
                  <Zap size={16} /> +{rewards.xpEarned} XP
                  {rewards.leveledUp ? tr(" — subiu para o nível {n}!", { n: rewards.newLevel }) : ""}
                </p>
                {/* Versão 2.48 (aposta): o líquido da aposta desta
                    partida — positivo para quem ganhou, negativo para
                    quem perdeu; 0 quando não houve aposta. */}
                {isLive && liveWagerNet !== 0 && (
                  <p className="flex items-center justify-center gap-1.5 text-[var(--gold)]">
                    <Coins size={16} /> {tr("Aposta:")} {liveWagerNet > 0 ? "+" : ""}
                    {fmt(liveWagerNet)} {tr("moedas")}
                  </p>
                )}
                {liveFragment && <FragmentAwardCard award={liveFragment} />}
                {rewards.unlocked.map((id) => {
                  const def = ACHIEVEMENTS.find((a) => a.id === id);
                  return def ? (
                    <p key={id} className="flex items-center justify-center gap-1.5 text-green-400">
                      <Award size={16} /> {tr("Conquista: {title}", { title: tr(def.title) })}
                    </p>
                  ) : null;
                })}
              </div>
            ) : (
              <p className="mt-4 text-sm font-semibold text-[var(--dim)]">{tr("Salvando resultado…")}</p>
            )}
            {/* Versão 2.48 (revanche): ao fim da partida com aposta e
                com jogo sobrando na série (Jogo 1 ou 2 de 3), um dos
                dois pede a revanche e a aposta DOBRA. Quem pediu
                aguarda; o outro aceita ou recusa em 30 s. Partida de
                torneio não tem aposta — nem revanche. */}
            {isLive && liveView?.status === "finished" && liveView.wager && liveView.wager.game < 3 && (
              <div className="mt-4 rounded-xl border border-[rgba(245,197,66,0.5)] bg-black/40 p-3">
                {liveView.wager.offerBySeat === null && (
                  <>
                    <p className="text-sm font-black text-[var(--gold)]">{tr("Revanche — aposta dobra!")}</p>
                    <p className="mt-0.5 text-xs font-semibold text-[var(--dim)]">
                      {tr("O próximo jogo vale {n} moedas (Jogo {g} de 3).", { n: fmt(liveView.wager.amount * 2), g: liveView.wager.game + 1 })}
                    </p>
                    <button
                      type="button"
                      className="gg-btn-gold mt-2 w-full px-4 py-2.5 text-sm disabled:opacity-45"
                      onClick={() => void requestRematch()}
                      disabled={rematchBusy}
                    >
                      {rematchBusy ? tr("Pedindo…") : tr("Pedir revanche — {n} moedas", { n: fmt(liveView.wager.amount * 2) })}
                    </button>
                  </>
                )}
                {liveView.wager.offerBySeat !== null && liveView.wager.offerBySeat === liveView.mySeat && (
                  <>
                    <p className="text-sm font-black text-[var(--gold)]">{tr("Revanche pedida — aguardando o adversário…")}</p>
                    <p className="mt-0.5 text-xs font-semibold text-[var(--dim)] tabular-nums">
                      {tr("Aposta do próximo jogo: {n} moedas • expira em {s}s", { n: fmt(liveView.wager.amount * 2), s: Math.max(0, Math.ceil((liveView.wager.offerExpiresAt - nowMs) / 1000)) })}
                    </p>
                  </>
                )}
                {liveView.wager.offerBySeat !== null && liveView.wager.offerBySeat !== liveView.mySeat && (
                  <>
                    <p className="text-sm font-black text-[var(--gold)]">
                      {tr("Adversário pediu revanche (aposta {n} moedas)", { n: fmt(liveView.wager.amount * 2) })}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-[var(--dim)] tabular-nums">
                      {tr("Responda em {s}s — se expirar, a série termina.", { s: Math.max(0, Math.ceil((liveView.wager.offerExpiresAt - nowMs) / 1000)) })}
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        className="gg-btn-gold px-4 py-2.5 text-sm disabled:opacity-45"
                        onClick={() => void respondRematch(true)}
                        disabled={rematchBusy}
                      >
                        {rematchBusy ? tr("Aceitando…") : tr("Aceitar")}
                      </button>
                      <button
                        type="button"
                        className="gg-btn-ghost px-4 py-2.5 text-sm disabled:opacity-45"
                        onClick={() => void respondRematch(false)}
                        disabled={rematchBusy}
                      >
                        {tr("Recusar")}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            {isLive && liveView?.status === "finished" && liveView.wager && liveView.wager.game >= 3 && (
              <p className="mt-4 text-xs font-bold text-[var(--dim)]">{tr("Fim da série — foram 3 jogos.")}</p>
            )}
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" className="gg-btn-ghost px-4 py-3" onClick={exitMatch}>
                {launch.tournament ? tr("Ver torneio") : tr("Voltar ao lobby")}
              </button>
              {!launch.tournament && !isLive && (
                <button
                  type="button"
                  className="gg-btn-primary px-4 py-3"
                  onClick={() => setGameKey((k) => k + 1)}
                >{tr("Jogar de novo")}</button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Builds the engine config for a match from the player's equipped table,
 * cue/skin and effect. Shared by the lobby's match sheet and by the
 * online matchmaking screen (which overrides the opponent identity with
 * the matched player's real one). */
function buildMatchConfig(
  profile: GameState["profile"],
  mode: GameMode,
  opponent: "ai" | "local",
  difficulty: Difficulty,
): MatchConfig {
  const table = itemById(profile.equippedTable);
  // An active golden-cue trial (Assistir e Ganhar, tier 10) only fills in
  // while the player has not picked a cue of their own: any cue or skin
  // they equip in the shop always wins. (Before, the trial silently
  // overrode the equipped cue for a full hour, so changing skins in the
  // shop never changed the cue seen in a match.)
  const cue =
    profile.trialCueUntil > Date.now() && profile.equippedCue === "cue-classic"
      ? itemById("cue-gold")
      : itemById(profile.equippedCue);
  const fx = itemById(profile.equippedEffect);
  return {
    mode,
    opponent,
    difficulty,
    playerName: profile.name,
    opponentName: opponent === "ai" ? tr(AI_NAMES[difficulty] ?? tr("IA")) : tr("Jogador 2"),
    feltColor: table.felt ?? "#1577d2",
    railColor: table.rail ?? "#3a2a1c",
    feltPattern: feltPatternOf(table),
    ballColors: ballSetColors(profile.equippedBalls),
    ballDisc: ballSetDisc(profile.equippedBalls),
    ballGlow: ballSetGlow(profile.equippedBalls),
    cueColors: cue.cueColors ?? { shaft: "#c89b62", wrap: "#5b3a1e", tip: "#3b82f6" },
    cueGlow: cue.cueGlow,
    cueShape: cue.cueShape,
    cueDesign: cue.cueDesign,
    cueItemId: cue.id,
    fxColor: fx.fxColor ?? "",
    fxKind: fxKindOf(fx),
    cueStats: cue.stats,
    cueAbility: cue.ability,
  };
}

/** Partida online: o conjunto de bolas é UM só para os dois (o servidor
 * decide em `matchBallsId` — se qualquer um equipou as Bolas Neon, os
 * dois veem o efeito neon; senão vale o conjunto do seat 0). Sem isto
 * cada celular desenhava o próprio conjunto e o adversário nunca via
 * o item equipado do outro. */
function applyMatchBalls(config: MatchConfig, matchBallsId: string | null | undefined) {
  if (!matchBallsId) return;
  config.ballColors = ballSetColors(matchBallsId);
  config.ballDisc = ballSetDisc(matchBallsId);
  config.ballGlow = ballSetGlow(matchBallsId);
}

// ------------------------------------------- sequência de login ----
// Versão 2.64 — Sequência de Login Diária: o modal da trilha de 7 dias
// da recompensa diária. Os valores vêm do servidor (getState.dailyStreak
// .track, ciclo 1..7); o dia da próxima coleta é `nextDay` — dias antes
// dele estão coletados, ele é o dia de hoje/amanhã, os depois são o que
// vem pela frente. Chama desenhada (ícone Flame), sem emoji.
function DailyStreakModal({
  info,
  onClaim,
  claiming,
  onClose,
}: {
  info: GameState["dailyStreak"];
  onClaim: () => void;
  claiming: boolean;
  onClose: () => void;
}) {
  const done = (day: number) => day < info.nextDay || (info.nextDay === 1 && !info.canClaim);
  const isToday = (day: number) => day === info.nextDay;
  return (
    <Modal title={tr("Trilha de 7 dias")} onClose={onClose}>
      <div className="px-1 pb-1">
        <p className="flex items-center justify-center gap-1.5 text-center text-base font-black">
          <Flame size={20} className="text-orange-400" fill="currentColor" aria-hidden />
          {info.streak > 0
            ? info.streak === 1
              ? tr("1 dia seguido")
              : tr("{n} dias seguidos", { n: info.streak })
            : tr("Sequência de login")}
        </p>
        <p className="mt-1 text-center text-xs font-bold text-[var(--dim)]">
          {info.canClaim
            ? info.nextGems > 0
              ? tr("Próximo: dia {n} — +{c} moedas e +{g} diamantes", { n: info.nextDay, c: fmt(info.nextCoins), g: info.nextGems })
              : tr("Próximo: dia {n} — +{c} moedas", { n: info.nextDay, c: fmt(info.nextCoins) })
            : tr("Volte amanhã para o dia {n}", { n: info.nextDay })}
        </p>
        <div className="mt-3 grid grid-cols-7 gap-1.5" role="list" aria-label={tr("Trilha de 7 dias")}>
          {info.track.map((d) => (
            <div
              key={d.day}
              role="listitem"
              className={`flex flex-col items-center gap-0.5 rounded-lg border px-0.5 py-2 text-center ${
                isToday(d.day)
                  ? "border-[var(--gold)] bg-[rgba(245,197,66,0.16)]"
                  : done(d.day)
                    ? "border-green-400/50 bg-green-400/10"
                    : "border-[var(--border)] bg-black/25"
              }`}
            >
              <span className="text-[10px] font-black tracking-wide text-[var(--dim)] uppercase">{tr("Dia {n}", { n: d.day })}</span>
              {done(d.day) ? (
                <Check size={15} className="text-green-400" aria-hidden />
              ) : isToday(d.day) ? (
                <Flame size={15} className="text-orange-400" fill="currentColor" aria-hidden />
              ) : (
                <span className="h-[15px] text-[11px] leading-none font-black text-[var(--dim)]" aria-hidden>·</span>
              )}
              <span className="text-[11px] leading-none font-black tabular-nums">+{fmt(d.coins)}</span>
              {d.gems > 0 && (
                <span className="flex items-center gap-0.5 text-[10px] leading-none font-black text-sky-300">
                  <Gem size={10} aria-hidden />+{fmt(d.gems)}
                </span>
              )}
            </div>
          ))}
        </div>
        {info.canClaim ? (
          <button type="button" className="gg-btn-gold mt-4 w-full px-3 py-2.5 text-sm" onClick={onClaim} disabled={claiming}>
            {tr("Coletar recompensa")}
          </button>
        ) : (
          <p className="mt-4 text-center text-sm font-bold text-[var(--dim)]">{tr("Coletada hoje")}</p>
        )}
      </div>
    </Modal>
  );
}

// --------------------------------------------------------------------- lobby --
// ------------------------------------------------- Evento de Natal GG --
// Versão 2.72: neve leve caindo, fio de luzinhas sobre o logo e a
// contagem regressiva do evento. Tudo CSS puro (sem canvas/WebGL):
// 36 flocos animados por transform/opacity — barato no celular — e
// desligado para quem prefere menos movimento (theme.css).

const SNOW_FLAKES = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37.7 + 4) % 100,
  size: 2.5 + ((i * 13) % 4),
  duration: 9 + ((i * 7) % 8),
  delay: -((i * 11) % 14),
  drift: ((i * 17) % 41) - 20,
  opacity: 0.35 + ((i * 19) % 50) / 100,
}));

function Snowfall() {
  return (
    <div className="gg-snow" aria-hidden>
      {SNOW_FLAKES.map((f, i) => (
        <span
          key={i}
          className="gg-snow-flake"
          style={
            {
              left: `${f.left}%`,
              width: f.size,
              height: f.size,
              opacity: f.opacity,
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay}s`,
              "--gg-snow-drift": `${f.drift}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Fio de luzinhas coloridas pendurado sobre o logo (SVG + CSS). */
function GarlandLights() {
  const colors = ["#ef4444", "#f5c542", "#22c55e", "#38bdf8"];
  const bulbs = Array.from({ length: 13 }, (_, i) => {
    const x = 14 + i * 26;
    const y = 6 + Math.sin((i / 12) * Math.PI) * 15;
    return { x, y, color: colors[i % colors.length]!, delay: `${(i % 4) * 0.35}s` };
  });
  return (
    <svg viewBox="0 0 340 30" className="pointer-events-none -mb-1 w-[min(340px,86vw)]" aria-hidden>
      <path d="M4 4 Q 170 34 336 4" fill="none" stroke="rgba(21,101,52,0.9)" strokeWidth="2.4" />
      {bulbs.map((b, i) => (
        <g key={i}>
          <line x1={b.x} y1={b.y - 3} x2={b.x} y2={b.y + 2} stroke="rgba(21,101,52,0.9)" strokeWidth="1.6" />
          <circle cx={b.x} cy={b.y + 6} r="4" fill={b.color} className="gg-bulb" style={{ animationDelay: b.delay, filter: `drop-shadow(0 0 4px ${b.color})` }} />
        </g>
      ))}
    </svg>
  );
}

/** Contagem regressiva do evento ancorada no relógio do servidor
 * (o aparelho pode estar com a hora errada — a Liga já sofreu com
 * isso): devolve "12d 4h" / "4h 20min" / "20min". */
function useEventCountdown(endsAt: number, serverNow: number): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const offset = serverNow - Date.now();
  const left = Math.max(0, endsAt - (now + offset));
  const mins = Math.floor(left / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  if (days > 0) return tr("{d}d {h}h", { d: days, h: hours });
  if (hours > 0) return tr("{h}h {m}min", { h: hours, m: mins % 60 });
  return tr("{m}min", { m: Math.max(1, mins) });
}


// ================================================================
// v5.0 — sistemas novos reais (liberdade do dono): Coleção/Álbum,
// Primeiros Passos, Vitrine do Dia, Vitrine do Perfil e sons de
// interface. Tudo lê o estado real do servidor (inventário,
// partidas, missões) — nada decorativo, economia intacta.
// ================================================================
let uiAudioCtx: AudioContext | null = null;
function playUiClick() {
  try {
    if (localStorage.getItem("gg-muted") === "1") return;
    uiAudioCtx ??= new AudioContext();
    if (uiAudioCtx.state === "suspended") void uiAudioCtx.resume();
    const t = uiAudioCtx.currentTime;
    const osc = uiAudioCtx.createOscillator();
    const gain = uiAudioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.07);
    gain.gain.setValueAtTime(0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(gain).connect(uiAudioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  } catch {
    // som é enfeite: nunca quebra o toque
  }
}

const COLLECTION_CATS: Array<{ id: ShopItem["category"]; label: string }> = [
  { id: "tacos", label: "Tacos" },
  { id: "peles", label: "Skins" },
  { id: "mesas", label: "Mesas" },
  { id: "molduras", label: "Molduras" },
  { id: "efeitos", label: "Efeitos" },
  { id: "bolas", label: "Bolas" },
];

function collectionItems() {
  return getShopItems().filter((i) => COLLECTION_CATS.some((c) => c.id === i.category));
}

function CollectionScreen({ state, back, go }: { state: GameState; back: () => void; go: (s: Screen) => void }) {
  const [cat, setCat] = useState<ShopItem["category"]>("tacos");
  const owned = new Set(state.ownedItems);
  const all = collectionItems();
  const ownedCount = all.filter((i) => owned.has(i.id)).length;
  const pct = all.length ? Math.round((ownedCount / all.length) * 100) : 0;
  const items = all
    .filter((i) => i.category === cat)
    .sort((a, b) => Number(owned.has(b.id)) - Number(owned.has(a.id)) || a.price - b.price);
  const catOwned = items.filter((i) => owned.has(i.id)).length;
  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <ScreenHeader title={tr("Coleção")} onBack={back} />
      <div className="gg-panel mt-3 p-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-3xl leading-none font-black">
              <span className="gg-gold-text">{pct}%</span>
            </p>
            <p className="mt-1 text-xs font-black tracking-wide text-[var(--dim)] uppercase">
              {tr("{a} de {b} itens colecionados", { a: ownedCount, b: all.length })}
            </p>
          </div>
          <Layers size={40} className="text-[var(--gold)]" aria-hidden />
        </div>
        <div className="gg-progress-track mt-3" role="progressbar" aria-valuenow={pct} aria-label={tr("Progresso da coleção")}>
          <div className="gg-progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1.5 text-center">
          {(Object.keys(RARITY_LABELS) as Rarity[]).map((r) => {
            const total = all.filter((i) => i.rarity === r).length;
            const have = all.filter((i) => i.rarity === r && owned.has(i.id)).length;
            return (
              <div key={r} className="rounded-xl bg-black/35 px-1 py-2">
                <p className="text-sm font-black tabular-nums" style={{ color: RARITY_COLORS[r] }}>
                  {have}/{total}
                </p>
                <p className="text-[10px] font-black tracking-wide uppercase" style={{ color: RARITY_COLORS[r] }}>
                  {tr(RARITY_LABELS[r])}
                </p>
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2" role="tablist" aria-label={tr("Categorias da coleção")}>
        {COLLECTION_CATS.map((c) => {
          const total = all.filter((i) => i.category === c.id).length;
          const have = all.filter((i) => i.category === c.id && owned.has(i.id)).length;
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={cat === c.id}
              className={(cat === c.id ? "gg-btn-primary" : "gg-btn-ghost") + " flex min-h-11 min-w-0 flex-col items-center justify-center px-0.5 py-2 leading-tight"}
              onClick={() => setCat(c.id)}
            >
              <span className="max-w-full text-[10.5px] leading-tight font-black tracking-tight whitespace-nowrap">{tr(c.label)}</span>
              <span className="text-[10px] font-black opacity-80 tabular-nums">
                {have}/{total}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-xs font-black tracking-wide text-[var(--dim)] uppercase">
        {tr("{a} de {b} nesta categoria", { a: catOwned, b: items.length })}
      </p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {items.map((item) => {
          const has = owned.has(item.id);
          const img = ITEM_IMAGES[item.id];
          return (
            <button
              key={item.id}
              type="button"
              className={`gg-panel gg-shop-card gg-rarity-${item.rarity} gg-collection-cell relative overflow-hidden p-1.5 text-left ${has ? "" : "gg-collection-locked"}`}
              onClick={() => go("shop")}
              aria-label={has ? itemName(item) : tr("{name} — ainda não colecionado", { name: itemName(item) })}
            >
              <span className="gg-preview-stage flex h-[92px] items-center justify-center overflow-hidden rounded-xl">
                {img ? (
                  <img src={img} alt="" aria-hidden className="h-full w-full object-contain" loading="lazy" />
                ) : item.category === "tacos" || item.category === "mesas" ? (
                  <ItemPreviewLazy item={item} height={92} spin={false} />
                ) : (
                  <Sparkle size={30} className="text-[var(--gold)]" aria-hidden />
                )}
              </span>
              {!has && (
                <span className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white">
                  <Lock size={13} aria-hidden />
                </span>
              )}
              <span className="mt-1.5 block text-[11px] leading-tight font-black break-words">{has ? itemName(item) : "???"}</span>
              <span className="block text-[10px] font-black tracking-wide uppercase" style={{ color: RARITY_COLORS[item.rarity] }}>
                {tr(RARITY_LABELS[item.rarity])} · Rank {rankOf(item)}
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" className="gg-btn-gold mt-4 w-full px-4 py-3 text-sm" onClick={() => go("shop")}>
        {tr("Completar a coleção na Loja")}
      </button>
    </div>
  );
}

function FirstStepsCard({ state, go, onPlay }: { state: GameState; go: (s: Screen) => void; onPlay: () => void }) {
  const { profile } = state;
  const hideKey = `gg-first-steps-hide-${profile.id}`;
  const [hidden, setHidden] = useState(() => localStorage.getItem(hideKey) === "1");
  const steps = [
    { label: tr("Jogar a primeira partida"), done: profile.matches > 0, run: onPlay },
    { label: tr("Vencer uma partida"), done: profile.wins > 0, run: onPlay },
    { label: tr("Coletar uma missão"), done: state.missions.some((m) => m.claimed), run: () => go("missions") },
    { label: tr("Ter 5 itens na coleção"), done: state.ownedItems.length >= 5, run: () => go("colecao") },
    { label: tr("Pontuar na Liga GG (online)"), done: state.league.points > 0, run: () => go("online") },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (hidden || doneCount >= steps.length) return null;
  return (
    <section className="gg-panel mt-3 p-4" aria-label={tr("Primeiros passos")}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-black tracking-wide uppercase">
          <Sparkles size={17} className="text-[var(--gold)]" aria-hidden /> {tr("Primeiros passos")}
        </p>
        <span className="text-xs font-black text-[var(--gold)] tabular-nums">
          {doneCount}/{steps.length}
        </span>
      </div>
      <div className="gg-progress-track mt-2.5" role="progressbar" aria-valuenow={Math.round((doneCount / steps.length) * 100)} aria-label={tr("Progresso dos primeiros passos")}>
        <div className="gg-progress-fill" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ul className="mt-2.5 space-y-1.5">
        {steps.map((s) => (
          <li key={s.label}>
            <button
              type="button"
              className="flex w-full items-center gap-2.5 rounded-xl bg-black/30 px-3 py-2 text-left"
              onClick={s.run}
              disabled={s.done}
            >
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${s.done ? "bg-green-500 text-white" : "border border-[var(--border)] text-[var(--dim)]"}`}>
                {s.done ? <Check size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
              </span>
              <span className={`min-w-0 flex-1 text-sm font-bold ${s.done ? "text-[var(--dim)] line-through" : ""}`}>{s.label}</span>
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="mt-2 min-h-11 px-2 text-xs font-black text-[var(--dim)] underline underline-offset-2"
        onClick={() => {
          localStorage.setItem(hideKey, "1");
          setHidden(true);
        }}
      >
        {tr("Esconder primeiros passos")}
      </button>
    </section>
  );
}

function dailyShowcaseItem(): ShopItem | null {
  const pool = getShopItems().filter(
    (i) => (i.category === "tacos" || i.category === "peles") && (i.rarity === "lendario" || i.rarity === "epico") && !i.fragmentOnly && !i.passOnly && !i.eventOnly && !i.rewardOnly,
  );
  if (!pool.length) return null;
  const day = Math.floor(Date.now() / 86_400_000);
  return pool[day % pool.length] ?? null;
}

function DailyShowcase({ state, onPick }: { state: GameState; onPick: (item: ShopItem) => void }) {
  const item = dailyShowcaseItem();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const iv = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(iv);
  }, []);
  if (!item) return null;
  const owned = state.ownedItems.includes(item.id);
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const leftMs = Math.max(0, midnight.getTime() - now);
  const leftH = Math.floor(leftMs / 3_600_000);
  const leftM = Math.floor((leftMs % 3_600_000) / 60_000);
  const img = ITEM_IMAGES[item.id];
  return (
    <button
      type="button"
      className={`gg-panel gg-shop-card gg-rarity-${item.rarity} relative mt-3 block w-full overflow-hidden text-left`}
      onClick={() => onPick(item)}
      aria-label={tr("Vitrine do dia: {name}", { name: itemName(item) })}
    >
      <span className="flex items-stretch">
        <span className="gg-preview-stage flex w-[42%] shrink-0 items-center justify-center overflow-hidden">
          {img ? (
            <img src={img} alt="" aria-hidden className="h-[128px] w-full object-contain" loading="lazy" />
          ) : (
            <ItemPreviewLazy item={item} height={128} spin={false} />
          )}
        </span>
        <span className="min-w-0 flex-1 p-3.5">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md bg-[var(--gold)] px-1.5 py-0.5 text-[10px] font-black tracking-wide text-black uppercase">
              {tr("Vitrine do dia")}
            </span>
            <span className="text-[11px] font-black text-[var(--dim)] tabular-nums">
              {tr("Troca em {h}h {m}min", { h: leftH, m: leftM })}
            </span>
          </span>
          <span className="mt-1.5 block text-lg leading-tight font-black break-words">{itemName(item)}</span>
          <span className="mt-0.5 block text-[11px] font-black tracking-wide uppercase" style={{ color: RARITY_COLORS[item.rarity] }}>
            {tr(RARITY_LABELS[item.rarity])} · Rank {rankOf(item)}
          </span>
          <span className="mt-2 inline-flex items-center gap-1.5 text-sm font-black text-[var(--gold)]">
            {owned ? (
              tr("Você já tem este item")
            ) : (
              <>
                {item.currency === "gems" ? <Gem size={15} aria-hidden /> : <Coins size={15} aria-hidden />}
                {fmt(item.price)} · {tr("Ver na loja")}
              </>
            )}
          </span>
        </span>
      </span>
    </button>
  );
}

function ProfileShowcase({ state, go }: { state: GameState; go: (s: Screen) => void }) {
  const { profile } = state;
  const all = collectionItems();
  const ownedCount = all.filter((i) => state.ownedItems.includes(i.id)).length;
  const pct = all.length ? Math.round((ownedCount / all.length) * 100) : 0;
  const slots = [
    { label: tr("Taco"), item: itemById(profile.equippedCue) },
    { label: tr("Mesa"), item: itemById(profile.equippedTable) },
    { label: tr("Moldura"), item: itemById(profile.equippedFrame) },
    { label: tr("Bolas"), item: itemById(profile.equippedBalls) },
  ];
  return (
    <section aria-label={tr("Vitrine do perfil")}>
      <ProfileSectionTitle icon={<Sparkle size={16} aria-hidden />}>{tr("Vitrine")}</ProfileSectionTitle>
      <div className="grid grid-cols-4 gap-2">
        {slots.map(({ label, item }) => {
          const img = ITEM_IMAGES[item.id];
          return (
            <button
              key={label}
              type="button"
              className="gg-showcase-item overflow-hidden p-1.5 text-center"
              onClick={() => go("shop")}
              aria-label={`${label}: ${itemName(item)}`}
            >
              <span className="flex h-[64px] items-center justify-center overflow-hidden rounded-lg">
                {img ? (
                  <img src={img} alt="" aria-hidden className="h-full w-full object-contain" loading="lazy" />
                ) : (
                  <ItemPreviewLazy item={item} height={64} spin={false} />
                )}
              </span>
              <span className="mt-1 block text-[10px] font-black tracking-wide text-[var(--dim)] uppercase">{label}</span>
              <span className="block text-[10px] leading-tight font-black break-words">{itemName(item)}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="gg-panel mt-2 flex w-full items-center gap-3 p-3.5 text-left" onClick={() => go("colecao")}>
        <Layers size={24} className="shrink-0 text-[var(--gold)]" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-black">
            {tr("Coleção {pct}% completa", { pct })} · {ownedCount}/{all.length}
          </span>
          <span className="gg-progress-track mt-1.5 block" role="progressbar" aria-valuenow={pct} aria-label={tr("Progresso da coleção")}>
            <span className="gg-progress-fill block" style={{ width: `${pct}%` }} />
          </span>
        </span>
        <ChevronRight size={20} className="shrink-0" aria-hidden />
      </button>
    </section>
  );
}


function Lobby({
  state,
  go,
  startMatch,
  toast,
  switchProfile,
}: {
  state: GameState;
  go: (s: Screen) => void;
  startMatch: (l: LaunchInfo) => void;
  toast: (m: string) => void;
  switchProfile: () => void;
}) {
  const { profile } = state;
  const queryClient = useQueryClient();
  // Presença de amigos (v2.76): selo verde no botão Amigos com quantos
  // estão online agora. A mesma consulta alimenta a tela de Amigos
  // (cache compartilhado) e renova a cada 30s enquanto a home está
  // aberta — sem tráfego novo além desse poll leve.
  const friendsPresenceQ = useQuery({
    queryKey: ["friends", profile.id],
    queryFn: () => api.getFriends({ profileId: profile.id }),
    refetchInterval: 30_000,
  });
  const friendsOnline = friendsPresenceQ.data?.onlineCount ?? 0;
  // Chat com amigos (v2.77): selo vermelho de mensagens não lidas no
  // botão Amigos (junto do verde de online) — poll leve de 20s.
  const chatOverviewQ = useQuery({
    queryKey: ["chat-overview", profile.id],
    queryFn: () => api.getChatOverview({ profileId: profile.id }),
    refetchInterval: 20_000,
  });
  const chatUnread = chatOverviewQ.data?.totalUnread ?? 0;
  // Versão 2.63: idioma do seletor nas Configurações.
  const { lang, setLang } = useLang();
  const [sheet, setSheet] = useState<GameMode | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  // Versão 2.65: sensibilidade do taco nas Configurações (mesma
  // escolha do menu da partida, salva no aparelho).
  const [aimSens, setAimSens] = useState<AimSensitivity>(() => readAimSensitivity());
  const [showStreak, setShowStreak] = useState(false);
  // Download do app (Versão 2.44): botão discreto no fim da tela
  // inicial — só aparece quando o APK existe no servidor (o probe HEAD
  // confere o content-type de /gg-bilhar.apk; na prévia do Space, sem
  // o arquivo, a rota cai no fallback SPA e o botão fica escondido) e
  // nunca dentro do próprio aplicativo.
  const [apkAvailable, setApkAvailable] = useState(false);
  useEffect(() => {
    if (isNativeApp()) return;
    let cancelled = false;
    void fetch("/gg-bilhar.apk", { method: "HEAD" })
      .then((r) => {
        if (
          !cancelled &&
          r.ok &&
          (r.headers.get("content-type") ?? "").includes("android.package-archive")
        ) {
          setApkAvailable(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem("gg-muted") !== "1");
  // Roleta de Prêmios (Versão 2.35): the home card shows the live spin
  // balance as its badge, straight from the server state
  const rouletteQ = useQuery({
    queryKey: ["roulette", profile.id],
    queryFn: () => api.getRoulette({ profileId: profile.id }),
  });
  // Painel Admin: só o dono vê o botão — a verificação é no servidor.
  const adminAccessQ = useQuery({
    queryKey: ["admin-access", profile.id],
    queryFn: () => api.checkAdminAccess({ profileId: profile.id }),
  });
  const isAdmin = adminAccessQ.data?.isAdmin === true;
  const rouletteSpins = rouletteQ.data?.spins ?? 0;

  const daily = useMutation({
    mutationFn: async () => api.claimDaily({ profileId: profile.id }),
    onSuccess: (r) => {
      toast(
        r.gems > 0
          ? tr("Recompensa diária: +{n} moedas e +{g} diamantes!", { n: r.reward, g: r.gems })
          : tr("Recompensa diária: +{n} moedas!", { n: r.reward }),
      );
      void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });
    },
    // Versão 2.64: a mensagem de erro vem do servidor em PT — `tr()`
    // traduz quando há equivalente e devolve o PT quando não há.
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao coletar.")),
  });

  const buildConfig = (mode: GameMode, opponent: "ai" | "local", difficulty: Difficulty): MatchConfig =>
    buildMatchConfig(profile, mode, opponent, difficulty);

  const xpPct = Math.min(100, Math.round((profile.xp / Math.max(1, profile.xpNext)) * 100));
  const frameCss = itemById(profile.equippedFrame).frameCss ?? "transparent";
  const frameArt = itemById(profile.equippedFrame).frameArt;
  const frameCrown = itemById(profile.equippedFrame).crown ?? false;
  const frameChristmas = itemById(profile.equippedFrame).christmas ?? false;
  const pendingMissions = state.missions.filter((m) => m.progress >= m.target && !m.claimed).length;
  // v3.0 (auditoria M1/M2): novato = nenhuma partida ainda. A home dele
  // destaca UM botão de jogar e esconde duplicações; nada some para
  // quem já jogou. O sino vira caixa de entrada de verdade (avisos
  // derivados do estado que o servidor já manda — ver retention.ts).
  const isNewPlayer = profile.matches <= 0;
  const [showInbox, setShowInbox] = useState(false);
  const [inboxSeen, setInboxSeen] = useState<string[]>(() => readInboxSeen(profile.id));
  const inboxItems: InboxItem[] = deriveInboxItems({
    canClaimDaily: state.canClaimDaily,
    pendingMissions,
    rouletteSpins,
    chatUnread,
    eventGiftAvailable: state.christmas.active && !state.christmas.giftClaimed,
    achievementsUnlocked: state.achievements.length,
    todayKey: new Date().toLocaleDateString("en-CA"),
  });
  const inboxUnread = unreadInboxCount(inboxItems, inboxSeen);
  const openInbox = () => {
    setShowInbox(true);
    const ids = inboxItems.map((i) => i.id);
    setInboxSeen(ids);
    saveInboxSeen(profile.id, ids);
  };
  const inboxText = (item: InboxItem): { title: string; body: string; action: string; run: () => void } => {
    switch (item.kind) {
      case "daily":
        return { title: tr("Recompensa diária disponível"), body: tr("Colete suas moedas de hoje e mantenha a sequência."), action: tr("Coletar"), run: () => { daily.mutate(); setShowInbox(false); } };
      case "event":
        return { title: tr("Presente do evento disponível"), body: tr("O presente de hoje do evento está esperando você."), action: tr("Abrir evento"), run: () => { setShowInbox(false); go("natal"); } };
      case "missions":
        return { title: item.count === 1 ? tr("1 missão pronta para coletar") : tr("{n} missões prontas para coletar", { n: item.count }), body: tr("Suas moedas de missão estão esperando."), action: tr("Ver missões"), run: () => { setShowInbox(false); go("missions"); } };
      case "chat":
        return { title: item.count === 1 ? tr("1 mensagem nova") : tr("{n} mensagens novas", { n: item.count }), body: tr("Um amigo mandou mensagem para você."), action: tr("Abrir amigos"), run: () => { setShowInbox(false); go("friends"); } };
      case "roulette":
        return { title: item.count === 1 ? tr("1 rodada da roleta disponível") : tr("{n} rodadas da roleta disponíveis", { n: item.count }), body: tr("Gire a Roleta de Prêmios e tente a sorte."), action: tr("Girar"), run: () => { setShowInbox(false); go("roleta"); } };
      case "achievements":
        return { title: tr("Conquistas: {a} de {b}", { a: state.achievements.length, b: ACHIEVEMENTS.length }), body: tr("Veja seu progresso e o que falta para a próxima."), action: tr("Ver conquistas"), run: () => { setShowInbox(false); go("achievements"); } };
    }
  };
  // Evento de Natal GG (Versão 2.72): tema + banner só com o evento
  // ativo no servidor; fora da janela a home volta ao normal sozinha.
  const christmas = state.christmas;
  const christmasCountdown = useEventCountdown(christmas.endsAt, christmas.serverNow);
  // v2.79: pré-carrega o motor 3D em segundo plano enquanto o jogador
  // está no lobby — entrar na partida não espera download nenhum.
  useEffect(() => {
    const idle = window.setTimeout(() => { void import("./game/engine"); }, 600);
    return () => window.clearTimeout(idle);
  }, []);
  // v2.79 central de eventos: neve/luzes são do tema Natal; outro
  // evento ativo usa o visual GG padrão (roxo/dourado), nome do dono.
  const eventIsNatal = christmas.theme === "natal";
  const eventIsCarnaval = christmas.theme === "carnaval";
  const eventName = getLang() === "en" ? christmas.nameEn : christmas.name;

  // Big rendered ball used by the play cards: glossy sphere, white number
  // disc, soft floor shadow — the same ball language as the match plates.
  // Colours come from the equipped ball set (gold set → gold ball).
  const lobbyBallColors = ballSetColors(profile.equippedBalls);
  const lobbyBallDisc = ballSetDisc(profile.equippedBalls);
  const bigBall = (ballN: number, size: number) => (
    <span
      className="flex shrink-0 items-center justify-center rounded-full font-black"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.34,
        color: "#141419",
        background:
          ballN === 8
            ? "radial-gradient(circle at 32% 26%, #5a5a66, #101014 62%)"
            : `radial-gradient(circle at 32% 26%, rgba(255,255,255,0.75), rgba(255,255,255,0) 52%), ${lobbyBallColors[ballN]}`,
        border: "2px solid rgba(255,255,255,0.4)",
        boxShadow: "0 10px 22px rgba(0,0,0,0.55), inset -6px -10px 16px rgba(0,0,0,0.4), inset 4px 6px 10px rgba(255,255,255,0.25)",
      }}
      aria-hidden
    >
      <span
        className="flex items-center justify-center rounded-full"
        style={{ width: size * 0.52, height: size * 0.52, background: lobbyBallDisc }}
      >
        {ballN}
      </span>
    </span>
  );

  const menuBtn = (
    label: string,
    icon: React.ReactNode,
    onClick: () => void,
    badge?: number,
    badgeTone: "red" | "green" = "red",
    badge2?: number,
  ) => (
    <button type="button" className="gg-panel gg-menu-tile relative flex min-w-0 flex-col items-center gap-1.5 px-1 py-3" onClick={onClick}>
      <span className="gg-menu-icon">{icon}</span>
      <span className="max-w-full text-center text-[11px] leading-tight font-bold tracking-tight">{label}</span>
      {badge !== undefined && badge > 0 && (
        <span className={`absolute top-1.5 right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-black text-white ${badgeTone === "green" ? "bg-green-500" : "bg-red-500"}`}>
          {badge}
        </span>
      )}
      {badge2 !== undefined && badge2 > 0 && (
        <span className="absolute top-1.5 left-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-black text-white">
          {badge2}
        </span>
      )}
    </button>
  );

  return (
    <div className="relative mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10" style={{ overflowX: "clip" }}>
      {christmas.active && eventIsNatal && <Snowfall />}
      {/* header: player identity on one row, the wallet on its own full
          row below — the old single row (avatar + name + two chips + two
          round buttons) was wider than a phone screen and pushed the
          whole lobby sideways */}
      <header className="gg-safe-top">
        {/* the official GG Bilhar logo at the very top of the home
            screen (Versão 2.15): the owner's artwork — golden GG with
            crown, crossed cues and the 8 ball */}
        <div className="mb-3 flex flex-col items-center pt-3">
          {christmas.active && eventIsNatal && <GarlandLights />}
          <Logo inline />
        </div>
        <div className="flex items-center gap-3">
          <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => go("profile")} aria-label={tr("Abrir meu perfil")}>
            <AvatarBadge avatarKey={profile.avatar} size={52} frame={frameCss} frameArt={frameArt} crown={frameCrown} christmas={frameChristmas} photoUrl={profile.photoUrl} />
            <span className="min-w-0 flex-1 leading-tight font-black" style={{ fontSize: profile.name.length > 14 ? 12 : profile.name.length > 11 ? 14 : 16 }}><PlayerName name={profile.name} badgeRole={badgeRoleOfProfile(profile)} badgeSize={17} vip={profile.vipActive} /></span>
          </button>
          {/* notifications + settings tucked into ONE small pill cluster
              at the end of the name row (Versão 2.14): two compact 36px
              round buttons with 16px icons inside a single fitted capsule
              with a hairline divider — instead of two loose 44px squares
              floating side by side */}
          <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-[rgba(168,85,247,0.4)] bg-[rgba(30,16,56,0.85)] p-1 shadow-[0_4px_12px_rgba(0,0,0,0.4)]">
            <button
              type="button"
              aria-label={inboxUnread > 0 ? tr("Avisos: {n} novos", { n: inboxUnread }) : tr("Avisos")}
              className="relative flex h-11 w-11 items-center justify-center rounded-full"
              onClick={openInbox}
            >
              <Bell size={19} />
              {inboxUnread > 0 && (
                <span className="absolute top-0.5 right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-black text-white">
                  {inboxUnread}
                </span>
              )}
            </button>
            <span className="h-5 w-px bg-[rgba(168,85,247,0.35)]" aria-hidden />
            <button
              type="button"
              aria-label={tr("Configurações")}
              className="flex h-11 w-11 items-center justify-center rounded-full"
              onClick={() => setShowSettings(true)}
            >
              <Settings size={19} />
            </button>
          </div>
        </div>
        {/* XP on its own full-width row: badge + bar + numbers. It used to
            share the name row with the two round buttons, which squeezed
            the bar to nothing and ran the numbers under the bell button. */}
        <div className="mt-2.5 flex items-center gap-2">
          <span className="flex shrink-0 items-center gap-1 rounded-md bg-[var(--accent)] px-1.5 py-0.5 text-[11px] font-black">
            <Medal size={11} /> {tr("Nv. {level}", { level: fmt(profile.level) })}
          </span>
          <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-black/50" role="progressbar" aria-valuenow={xpPct} aria-label={tr("Experiência")}>
            <div className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] to-[#2563eb]" style={{ width: `${xpPct}%` }} />
          </div>
          <span className="shrink-0 text-[11px] font-bold whitespace-nowrap text-[var(--dim)] tabular-nums">
            {fmtK(profile.xp)} / {fmtK(profile.xpNext)} XP
          </span>
        </div>
        {/* wallet bar: both balances side by side, each one a wide tap
            target into the Recarga. Kept deliberately subtle —
            small icon disc, compact number (81,5K) — so the header stays
            light and leaves room for the game cards below. */}
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            className="gg-panel gg-wallet-pill flex min-h-11 items-center gap-1.5 px-2.5 py-2"
            onClick={() => go("recarga")}
            aria-label={tr("Saldo: {n} moedas. Abrir a Recarga.", { n: fmtExact(profile.coins, getLocale()) })}
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: "radial-gradient(circle at 34% 30%, #ffe9a8, #f5c542 55%, #b97f10)", boxShadow: "inset 0 -3px 6px rgba(0,0,0,0.35)" }}>
              <Coins size={13} className="text-[#5c3d05]" />
            </span>
            <span className="flex-1 text-left text-[13px] font-bold whitespace-nowrap text-[var(--gold)] tabular-nums">{fmtK(profile.coins)}</span>
            <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded bg-green-500/80 text-xs leading-none font-black text-white">+</span>
          </button>
          <button
            type="button"
            className="gg-panel gg-wallet-pill flex min-h-11 items-center gap-1.5 px-2.5 py-2"
            onClick={() => go("recarga")}
            aria-label={tr("Saldo: {n} diamantes. Abrir a Recarga.", { n: fmtExact(profile.gems, getLocale()) })}
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: "radial-gradient(circle at 34% 30%, #bae6fd, #38bdf8 55%, #0369a1)", boxShadow: "inset 0 -3px 6px rgba(0,0,0,0.35)" }}>
              <Gem size={13} className="text-[#082f49]" />
            </span>
            <span className="flex-1 text-left text-[13px] font-bold whitespace-nowrap text-sky-200 tabular-nums">{fmtK(profile.gems)}</span>
            <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded bg-green-500/80 text-xs leading-none font-black text-white">+</span>
          </button>
        </div>
        {profile.trialCueUntil > Date.now() && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-black text-[var(--gold)]">
            <Sparkles size={13} aria-hidden />
            {tr("Teste do Taco Dourado ativo — {n} min restantes", { n: Math.max(1, Math.ceil((profile.trialCueUntil - Date.now()) / 60000)) })}
          </p>
        )}
      </header>

      {/* hero: the 8 Ball arena card — real table artwork under a deep
          gradient, the rendered 8 ball, and the JOGAR call to action.
          This is the face of the home screen, game-style. */}
      <button
        type="button"
        className="gg-hero relative mt-4 block w-full overflow-hidden rounded-3xl text-left"
        style={{
          border: "1px solid rgba(245,197,66,0.45)",
          boxShadow: "0 14px 34px rgba(0,0,0,0.55), 0 0 26px rgba(124,58,237,0.35)",
        }}
        onClick={() => setSheet("8ball")}
        aria-label={tr("Jogar 8 Ball")}
      >
        <img
          src={mesaHero}
          alt=""
          aria-hidden
          className="absolute inset-0 h-full w-full object-cover"
          draggable={false}
        />
        <span
          className="absolute inset-0"
          style={{ background: "linear-gradient(96deg, rgba(7,3,13,0.92) 8%, rgba(7,3,13,0.55) 52%, rgba(7,3,13,0.08) 100%)" }}
          aria-hidden
        />
        <span className="relative flex items-center gap-3 px-4 py-5">
          {bigBall(8, 72)}
          <span className="min-w-0 flex-1">
            <span className="block text-[30px] leading-none font-black tracking-wide text-white" style={{ textShadow: "0 2px 10px rgba(0,0,0,0.8)" }}>
              8 BALL
            </span>
            <span className="mt-1 block text-xs font-bold text-[#d9d2f5]">{tr("Lisas e listradas · contra a IA ou 2 jogadores")}</span>
            <span className={`gg-btn-gold gg-play-cta mt-3 inline-flex items-center gap-1.5 ${isNewPlayer ? "px-7 py-3 text-lg" : "px-5 py-2 text-base"}`}>
              <Play size={isNewPlayer ? 20 : 14} fill="currentColor" aria-hidden />{tr("JOGAR")}</span>
          </span>
        </span>
      </button>

      {isNewPlayer && (
        <p className="mt-2 text-center text-sm font-bold text-[var(--gold)]">
          {tr("Primeira vez? Toque em JOGAR: a primeira partida ensina os controles.")}
        </p>
      )}

      <FirstStepsCard state={state} go={go} onPlay={() => setSheet("8ball")} />

      {/* Evento de Natal GG (Versão 2.72): banner do evento com a
          contagem regressiva e o presente do dia; abre a tela do
          evento. Some sozinho quando o evento acaba no servidor. */}
      {christmas.active && (
        <button
          type="button"
          className="relative mt-3 block w-full overflow-hidden rounded-2xl text-left"
          style={{
            background: eventIsNatal
              ? "linear-gradient(96deg, rgba(69,10,10,0.95) 0%, rgba(127,29,29,0.9) 42%, rgba(20,83,45,0.92) 100%)"
              : eventIsCarnaval
                ? "linear-gradient(96deg, rgba(20,83,45,0.95) 0%, rgba(21,128,61,0.9) 40%, rgba(190,24,93,0.92) 100%)"
                : "linear-gradient(96deg, rgba(46,16,101,0.97) 0%, rgba(109,40,217,0.9) 48%, rgba(30,58,138,0.94) 100%)",
            border: "1px solid rgba(245,197,66,0.55)",
            boxShadow: "0 10px 28px rgba(0,0,0,0.5), 0 0 22px rgba(220,38,38,0.28)",
          }}
          onClick={() => go("natal")}
          aria-label={eventName}
        >
          <span className="relative flex items-center gap-3 px-4 py-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full" style={{ background: "rgba(245,197,66,0.16)", border: "1px solid rgba(245,197,66,0.6)" }}>
              {eventIsNatal ? <TreePine size={26} className="text-[#4ade80]" aria-hidden /> : eventIsCarnaval ? <PartyPopper size={26} className="text-[#f9a8d4]" aria-hidden /> : <Gift size={26} className="text-[#f5c542]" aria-hidden />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] leading-tight font-black tracking-wide text-white" style={{ textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}>
                {eventName}
              </span>
              <span className="mt-0.5 block text-xs font-bold text-[#fde68a]">
                {tr("Presente todo dia + missões e itens exclusivos")}
              </span>
              <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-black text-white/85">
                <span className="whitespace-nowrap">{tr("Acaba em {t}", { t: christmasCountdown })}</span>
                {!christmas.giftClaimed && (
                  <span className="rounded-md bg-[#f5c542] px-1.5 py-0.5 text-[10px] font-black whitespace-nowrap text-[#5c3d05]">
                    {tr("Presente de hoje disponível")}
                  </span>
                )}
              </span>
            </span>
            <ChevronRight size={22} className="shrink-0 text-[#fde68a]" aria-hidden />
          </span>
        </button>
      )}

      {/* Versão 2.64 — Sequência de Login Diária na tela inicial:
          chama + dias seguidos + próxima recompensa; abre o modal com
          a trilha de 7 dias. */}
      {(!isNewPlayer || state.dailyStreak.streak > 0) && (
      <button
        type="button"
        className="gg-panel mt-3 flex w-full items-center gap-3 px-4 py-3 text-left"
        onClick={() => setShowStreak(true)}
        aria-label={tr("Ver trilha de 7 dias")}
      >
        <Flame size={24} className="shrink-0 text-orange-400" fill="currentColor" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-black">
            {state.dailyStreak.streak > 0
              ? state.dailyStreak.streak === 1
                ? tr("1 dia seguido")
                : tr("{n} dias seguidos", { n: state.dailyStreak.streak })
              : tr("Sequência de login")}
          </span>
          <span className="block text-xs leading-snug font-bold text-[var(--dim)]">
            {state.dailyStreak.nextGems > 0
              ? tr("Próximo: dia {n} — +{c} moedas e +{g} diamantes", { n: state.dailyStreak.nextDay, c: fmt(state.dailyStreak.nextCoins), g: state.dailyStreak.nextGems })
              : tr("Próximo: dia {n} — +{c} moedas", { n: state.dailyStreak.nextDay, c: fmt(state.dailyStreak.nextCoins) })}
          </span>
        </span>
        <ChevronRight size={20} className="shrink-0" aria-hidden />
      </button>
      )}
      {showStreak && (
        <DailyStreakModal
          info={state.dailyStreak}
          claiming={daily.isPending}
          onClaim={() => {
            daily.mutate();
            setShowStreak(false);
          }}
          onClose={() => setShowStreak(false)}
        />
      )}

      {state.canClaimDaily && (
        <button
          type="button"
          className="gg-btn-gold mt-3 flex w-full items-center gap-3 px-4 py-3 text-left"
          onClick={() => daily.mutate()}
          disabled={daily.isPending}
        >
          <Gift size={24} className="shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-black">{tr("Recompensa diária disponível")}</span>
            <span className="block text-xs font-bold opacity-80">{tr("Toque para coletar suas moedas de hoje")}</span>
          </span>
          <ChevronRight size={20} className="shrink-0" aria-hidden />
        </button>
      )}

      {pendingMissions > 0 && (
        <button
          type="button"
          className="gg-panel mt-3 flex w-full items-center gap-3 px-4 py-3 text-left"
          style={{ borderColor: "rgba(168,85,247,0.55)" }}
          onClick={() => go("missions")}
        >
          <Target size={24} className="shrink-0 text-[var(--accent)]" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-black">
              {pendingMissions} {pendingMissions === 1 ? tr("missão pronta") : tr("missões prontas")} {tr("para coletar")}
            </span>
            <span className="block text-xs font-bold text-[var(--dim)]">{tr("Toque para receber suas moedas de missão")}</span>
          </span>
          <ChevronRight size={20} className="shrink-0 text-[var(--dim)]" aria-hidden />
        </button>
      )}

      <p className="gg-section-label mt-5">{tr("Modos de jogo")}</p>
      {/* second row: 9 Ball beside the weekly tournament */}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <button
          type="button"
          className="gg-panel gg-mode-card relative overflow-hidden p-3.5 text-left"
          style={{ background: "linear-gradient(150deg, rgba(245,197,66,0.30), rgba(21,11,38,0.95) 68%)" }}
          onClick={() => setSheet("9ball")}
          aria-label={tr("Jogar 9 Ball")}
        >
          <span className="flex flex-col gap-2">
            <span className="flex items-center gap-2">
              {bigBall(9, 32)}
              <span className="block text-[13px] leading-tight font-black tracking-normal whitespace-nowrap">9 BALL</span>
            </span>
            <span className="block text-[11px] leading-tight font-bold text-[var(--dim)]">{tr("Corrida até a 9, na ordem")}</span>
          </span>
          <span className="gg-btn-gold mt-3 inline-flex items-center gap-1 px-3 py-1 text-[12px]">
            <Play size={12} fill="currentColor" aria-hidden />{tr("JOGAR")}</span>
        </button>
        <button
          type="button"
          className="gg-panel gg-mode-card relative overflow-hidden p-3.5 text-left"
          style={{ background: "linear-gradient(150deg, rgba(124,58,237,0.5), rgba(21,11,38,0.95) 68%)" }}
          onClick={() => go("tournaments")}
          aria-label={tr("Abrir o Torneio Semanal")}
        >
          {/* stacked like the 9 Ball card: title beside the icon, the
              caption on its own full-width line below — side by side the
              caption squeezed the title and "TORNEIO" was clipped to
              "TORNEIC" by the card edge */}
          <span className="flex flex-col gap-2">
            <span className="flex items-center gap-2">
              <span
                className="flex shrink-0 items-center justify-center rounded-full"
                style={{
                  width: 32,
                  height: 32,
                  background: "radial-gradient(circle at 34% 30%, #ffe9a8, #f5c542 55%, #b97f10)",
                  boxShadow: "0 8px 18px rgba(0,0,0,0.5), inset 0 -4px 8px rgba(0,0,0,0.3)",
                }}
              >
                <Trophy size={17} className="text-[#5c3d05]" fill="#f5c542" aria-hidden />
              </span>
              <span className="gg-gold-text block min-w-0 text-[12px] leading-tight font-black tracking-normal whitespace-nowrap">{tr("TORNEIO")}</span>
            </span>
            <span className="block text-[11px] leading-tight font-bold text-[var(--dim)]">{tr("Semanal · prêmio de 5K moedas")}</span>
          </span>
          <span className="gg-btn-primary mt-3 inline-flex items-center gap-1 px-3 py-1 text-[12px]">
            <Swords size={12} aria-hidden />{tr("DISPUTAR")}</span>
        </button>
      </div>

      {/* online: matchmaking against real players near your level —
          stacked like the 9 Ball / Torneio cards and more compact: the
          old single row squeezed the title between the icon and the
          BUSCAR button until "ACHAR PARTIDA" was clipped at the card's
          right edge, and the row made the whole card look oversized */}
      <button
        type="button"
        className="gg-panel relative mt-3 block w-full overflow-hidden p-3 text-left"
        style={{ background: "linear-gradient(150deg, rgba(37,99,235,0.45), rgba(21,11,38,0.95) 68%)" }}
        onClick={() => go("online")}
        aria-label={tr("Jogar online: achar partida contra jogadores de nível próximo")}
      >
        <span className="flex flex-col gap-2">
          <span className="flex items-center gap-2">
            <span
              className="flex shrink-0 items-center justify-center rounded-full"
              style={{
                width: 36,
                height: 36,
                background: "radial-gradient(circle at 34% 30%, #bae6fd, #2563eb 58%, #1e3a8a)",
                boxShadow: "0 8px 18px rgba(0,0,0,0.5), inset 0 -4px 8px rgba(0,0,0,0.3)",
              }}
            >
              <Globe size={19} className="text-white" aria-hidden />
            </span>
            <span className="block min-w-0 text-[15px] leading-tight font-black tracking-wide">
              ONLINE <span className="gg-gold-text">{tr("· ACHAR PARTIDA")}</span>
            </span>
          </span>
          <span className="block text-[11px] leading-tight font-bold text-[var(--dim)]">{tr("Jogadores reais com no máximo 10 níveis de diferença do seu")}</span>
        </span>
        <span className="gg-btn-primary mt-3 inline-flex items-center gap-1 px-3 py-1 text-[12px]">
          <Play size={12} fill="currentColor" aria-hidden />{tr("BUSCAR")}</span>
      </button>

      {/* prize wheel (Versão 2.35; v2.89 layout em duas linhas): a
          linha única ícone+texto+selo+GIRAR espremia o texto numa
          coluna estreita no Android com fonte maior ("diamante/s").
          Agora ícone+título+descrição usam a largura toda e o selo de
          rodadas + GIRAR ficam numa segunda linha alinhada. */}
      <button
        type="button"
        className="gg-panel relative mt-3 block w-full overflow-hidden p-3.5 text-left"
        style={{ background: "linear-gradient(150deg, rgba(245,197,66,0.30), rgba(21,11,38,0.95) 68%)" }}
        onClick={() => go("roleta")}
        aria-label={tr("Abrir a Roleta de Prêmios{extra}", { extra: rouletteSpins > 0 ? tr(" ({n} rodadas disponíveis)", { n: rouletteSpins }) : "" })}
      >
        <span className="flex items-center gap-3">
          <RouletteIcon size={52} />
          <span className="min-w-0 flex-1">
            <span className="block text-base leading-tight font-black tracking-wide">
              {tr("ROLETA")} <span className="gg-gold-text">{tr("DE PRÊMIOS")}</span>
            </span>
            <span className="mt-1 block text-xs leading-snug font-bold text-[var(--dim)]">{tr("Até 5K moedas e 90 diamantes por giro — grátis do dia, 1h de jogo e anúncios.")}</span>
          </span>
        </span>
        <span className="mt-3 flex items-center justify-between gap-2">
          <span className={`inline-flex shrink-0 items-center justify-center rounded-full px-2.5 py-1 text-[11px] font-black whitespace-nowrap tabular-nums ${rouletteSpins > 0 ? "bg-red-500 text-white" : "bg-black/40 text-[var(--dim)]"}`}>
            {rouletteSpins} {rouletteSpins === 1 ? tr("rodada") : tr("rodadas")}
          </span>
          <span className="gg-btn-gold shrink-0 px-5 py-2 text-[13px]">{tr("GIRAR")}</span>
        </span>
      </button>

      {/* equipped cue showcase (Versão 2.23; v2.89 duas linhas): a
          linha única imagem+nome+selos+Trocar quebrava o nome no meio
          das palavras ("Blac/k Ani/me"). Agora imagem decente + nome
          inteiro + selos embaixo dele, e stats + Trocar na segunda
          linha usando a largura toda. */}
      {!isNewPlayer && (() => {
        const cue = itemById(profile.equippedCue);
        const img = ITEM_IMAGES[cue.id];
        return (
          <button
            type="button"
            className="gg-panel mt-3 block w-full overflow-hidden p-3.5 text-left"
            onClick={() => go("shop")}
            aria-label={tr("Taco equipado: {name}. Abrir a loja para trocar.", { name: itemName(cue) })}
          >
            <span className="flex items-center gap-3">
              {img ? (
                <img src={img} alt="" aria-hidden className="h-16 w-24 shrink-0 rounded-xl object-contain p-1" style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }} />
              ) : (
                <span
                  className="flex h-16 w-24 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    background: `linear-gradient(150deg, ${cue.cueColors?.shaft ?? "#7c3aed"}, ${cue.cueColors?.wrap ?? "#2e1065"})`,
                    boxShadow: cue.cueGlow ? `0 0 14px ${cue.cueGlow}` : undefined,
                  }}
                  aria-hidden
                >
                  <Zap size={22} className="text-white" fill="currentColor" />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-base leading-tight font-black">{itemName(cue)}</span>
                <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span
                    className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black whitespace-nowrap uppercase"
                    style={{ color: RARITY_COLORS[cue.rarity], border: `1px solid ${RARITY_COLORS[cue.rarity]}` }}
                  >
                    {tr(RARITY_LABELS[cue.rarity])}
                  </span>
                  <span className="shrink-0 text-[11px] font-black whitespace-nowrap italic" style={{ color: RANK_COLORS[rankOf(cue)] }}>
                    Rank {rankOf(cue)}
                  </span>
                </span>
              </span>
            </span>
            <span className="mt-2.5 flex items-center justify-between gap-2">
              <span className="min-w-0 flex-1 text-xs leading-snug font-bold text-[var(--dim)]">
                {cue.stats
                  ? tr("Precisão {p} · Força {f} · Efeito {e} · Controle {c}", { p: cue.stats.precisao, f: cue.stats.forca, e: cue.stats.efeito, c: cue.stats.controle })
                  : itemBlurb(cue)}
                {cue.ability ? ` · ${abilityName(cue.ability)}` : ""}
              </span>
              <span className="gg-btn-ghost shrink-0 px-3 py-1.5 text-[11px]">{tr("Trocar")}</span>
            </span>
          </button>
        );
      })()}

      <p className="gg-section-label mt-5">{tr("Explorar")}</p>
      {/* icon dock: every other area is one tap away, icon-first */}
      <div className="mt-3 grid grid-cols-4 gap-2">
        {menuBtn(tr("Torneios"), <Swords size={24} />, () => go("tournaments"))}
        {menuBtn(tr("Ranking"), <Trophy size={24} />, () => go("ranking"))}
        {menuBtn(tr("Liga"), <Crown size={24} />, () => go("liga"))}
        {menuBtn(tr("Conquistas"), <Award size={24} />, () => go("achievements"), state.achievements.length, "green")}
        {menuBtn(tr("Fragmentos"), <Puzzle size={24} />, () => go("fragmentos"))}
        {menuBtn(tr("Coleção"), <Layers size={24} />, () => go("colecao"))}
        {menuBtn(tr("Anúncios"), <Clapperboard size={24} />, () => go("ads"))}
        {menuBtn(tr("Amigos"), <Users size={24} />, () => go("friends"), friendsOnline, "green", chatUnread)}
        {menuBtn(tr("Perfil"), <User size={24} />, () => go("profile"))}
        {isAdmin && menuBtn("Admin", <Shield size={24} />, () => go("admin"))}
      </div>

      {/* download do app (Versão 2.44): link pequeno e discreto, sem
          cor de destaque e sem ocupar um cartão — quem joga no site e
          baixa o aplicativo ganha 30 diamantes na primeira vez que
          abre o app (o bônus é creditado pelo servidor). */}
      {apkAvailable && (
        <a
          href="/gg-bilhar.apk"
          download="gg-bilhar.apk"
          className="mx-auto mt-4 flex min-h-11 max-w-[320px] items-center justify-center gap-1.5 px-2 py-2 text-center text-[11px] font-bold text-[var(--dim)] opacity-70"
          aria-label={tr("Baixar o aplicativo GG Bilhar para Android. Jogando no app você ganha 30 diamantes.")}
        >
          <Download size={12} className="shrink-0" aria-hidden /><span className="leading-tight">{tr("Baixar o app para Android · jogue no app e ganhe 30 diamantes")}</span></a>
      )}

      {showInbox && (
        <Modal title={tr("Avisos")} onClose={() => setShowInbox(false)}>
          {inboxItems.length === 0 ? (
            <div className="py-4 text-center">
              <Bell size={36} className="mx-auto text-[var(--dim)]" aria-hidden />
              <p className="mt-2 font-black">{tr("Nenhum aviso agora")}</p>
              <p className="mt-1 text-sm font-semibold text-[var(--dim)]">{tr("Recompensas, missões prontas, mensagens e rodadas aparecem aqui.")}</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {inboxItems.map((item) => {
                const t = inboxText(item);
                return (
                  <li key={item.id} className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-black/25 p-3">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm leading-snug font-black">{t.title}</span>
                      <span className="mt-0.5 block text-xs leading-snug font-semibold text-[var(--dim)]">{t.body}</span>
                    </span>
                    <button type="button" className="gg-btn-gold shrink-0 px-3 py-2.5 text-sm" onClick={t.run}>
                      {t.action}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Modal>
      )}
      {/* match setup sheet */}
      {sheet && (
        <Modal title={sheet === "8ball" ? tr("Jogar 8 Ball") : tr("Jogar 9 Ball")} onClose={() => setSheet(null)}>
          <div className="space-y-2">
            <p className="text-sm font-semibold text-[var(--dim)]">{tr("Contra quem você quer jogar?")}</p>
            {(["facil", "medio", "dificil"] as Difficulty[]).map((d) => (
              <button
                key={d}
                type="button"
                className="gg-btn-ghost flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 text-left"
                onClick={() => {
                  setSheet(null);
                  startMatch({ config: buildConfig(sheet, "ai", d) });
                }}
              >
                <Bot size={22} className="text-[var(--accent)]" aria-hidden />
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block font-black">{tr(AI_NAMES[d] ?? tr("IA"))}</span>
                  <span className="block text-xs font-semibold text-[var(--dim)]">
                    {d === "facil" ? tr("Para aquecer: a IA erra bastante.") : d === "medio" ? tr("Calcula ângulos e procura a caçapa.") : tr("Planeja sequências e joga posicional.")}
                  </span>
                </span>
                <span className="ml-auto flex max-w-full shrink-0 items-center gap-1 text-xs font-black text-[var(--gold)]">
                  <Coins size={13} /> {tr("Prêmio: {n}", { n: d === "facil" ? 150 : d === "medio" ? 210 : 270 })}
                </span>
              </button>
            ))}
            <button
              type="button"
              className="gg-btn-ghost flex w-full items-center gap-3 px-4 py-3 text-left"
              onClick={() => {
                setSheet(null);
                startMatch({ config: buildConfig(sheet, "local", "medio") });
              }}
            >
              <Users size={22} className="text-[var(--accent)]" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-black">{tr("2 jogadores (local)")}</span>
                <span className="block text-xs font-semibold text-[var(--dim)]">{tr("Revezem no mesmo aparelho, sem moedas.")}</span>
              </span>
            </button>
          </div>
        </Modal>
      )}

      {showSettings && (
        <Modal title={tr("Configurações")} onClose={() => setShowSettings(false)}>
          {/* Versão 2.74: Configurações redesenhadas a pedido do dono
              ("arrume esse menu feio, deixa mais compacto e bonito").
              Um cartão único com divisórias, linhas baixas com disco de
              ícone, interruptor de verdade para o som e controles
              segmentados em largura total para idioma e sensibilidade
              — nada sobrepõe o rótulo (o "Idioma / Language" ficava
              atrás dos botões) e tudo cabe sem rolar em 360px. Com o
              evento de Natal ativo, uma fileira de luzinhas no topo. */}
          <div className="overflow-hidden rounded-2xl border border-[rgba(168,85,247,0.4)] bg-[linear-gradient(160deg,rgba(88,28,175,0.30),rgba(13,6,32,0.92)_58%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]">
            {christmas.active && eventIsNatal && (
              <div className="flex items-center justify-between px-4 pt-2" aria-hidden>
                {["#ef4444", "#f5c542", "#22c55e", "#38bdf8", "#ef4444", "#f5c542", "#22c55e", "#38bdf8", "#ef4444"].map((c, i) => (
                  <span
                    key={i}
                    className="gg-bulb h-1.5 w-1.5 rounded-full"
                    style={{ background: c, boxShadow: `0 0 6px ${c}`, animationDelay: `${(i % 4) * 0.35}s` }}
                  />
                ))}
              </div>
            )}
            <div className="divide-y divide-[rgba(168,85,247,0.18)]">
              <button
                type="button"
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2.5 text-left"
                onClick={() => {
                  const next = !soundOn;
                  setSoundOn(next);
                  localStorage.setItem("gg-muted", next ? "0" : "1");
                }}
                aria-pressed={soundOn}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[rgba(168,85,247,0.2)] text-[var(--accent)]">
                  {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
                </span>
                <span className="min-w-28 flex-1 text-[15px] font-bold">{tr("Som do jogo")}</span>
                <span className="ml-auto flex shrink-0 items-center gap-3">
                  <span className={`text-[11px] font-black tracking-wide ${soundOn ? "text-[var(--accent)]" : "text-[var(--dim)]"}`}>
                    {soundOn ? tr("LIGADO") : tr("DESLIGADO")}
                  </span>
                  <span
                    aria-hidden
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${soundOn ? "bg-[var(--accent)] shadow-[0_0_10px_rgba(168,85,247,0.55)]" : "bg-black/50"}`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${soundOn ? "left-[22px]" : "left-0.5"}`}
                    />
                  </span>
                </span>
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left"
                onClick={() => {
                  setShowSettings(false);
                  if (state.canClaimDaily) daily.mutate();
                  else toast(tr("Recompensa diária já coletada. Volte amanhã!"));
                }}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[rgba(245,197,66,0.16)] text-[var(--gold)]">
                  <CalendarCheck size={16} />
                </span>
                {/* v2.90: duas linhas — o selo longo espremia o rótulo
                    até a palavra vazar por trás do selo (print do dono). */}
                <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                  <span className={`text-[15px] leading-tight font-bold ${state.canClaimDaily ? "" : "opacity-55"}`}>{tr("Recompensa diária")}</span>
                  <span className={`max-w-full rounded-full border px-2.5 py-1 text-xs leading-tight font-black ${state.canClaimDaily ? "border-[rgba(245,197,66,0.55)] bg-[rgba(245,197,66,0.14)] text-[var(--gold)]" : "border-[var(--border)] bg-black/30 text-[var(--dim)] opacity-70"}`}>
                    {state.canClaimDaily
                      ? `+${fmt(state.dailyStreak.nextCoins)} ${tr("moedas")}${state.dailyStreak.nextGems > 0 ? ` +${state.dailyStreak.nextGems} ${tr("diamantes")}` : ""}`
                      : tr("Coletada hoje · amanhã +{n}", { n: fmt(state.dailyStreak.nextCoins) })}
                  </span>
                </span>
              </button>
              <div className="px-3.5 py-2.5">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[rgba(56,189,248,0.16)] text-[#38bdf8]">
                    <Languages size={16} />
                  </span>
                  <span className="min-w-0 flex-1 text-[15px] font-bold">{tr("Idioma / Language")}</span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-black/40 p-1" role="group" aria-label={tr("Idioma / Language")}>
                  {(["pt", "en"] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={lang === l}
                      onClick={() => setLang(l)}
                      className={`min-w-0 rounded-lg px-3 py-1.5 text-[13px] leading-tight font-black ${
                        lang === l
                          ? "bg-[var(--accent)] text-white shadow-[0_2px_8px_rgba(168,85,247,0.5)]"
                          : "text-[var(--dim)]"
                      }`}
                    >
                      {l === "pt" ? "Português" : "English"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[rgba(168,85,247,0.2)] text-[var(--accent)]">
                    <Target size={16} />
                  </span>
                  <span className="min-w-0 flex-1 text-[15px] font-bold">{tr("Sensibilidade da mira")}</span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-black/40 p-1" role="group" aria-label={tr("Sensibilidade da mira")}>
                  {(
                    [
                      { id: "baixa", label: tr("Baixa") },
                      { id: "normal", label: tr("Normal") },
                      { id: "alta", label: tr("Alta") },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={aimSens === opt.id}
                      onClick={() => {
                        setAimSens(opt.id);
                        saveAimSensitivity(opt.id);
                      }}
                      className={`min-w-0 rounded-lg px-2 py-1.5 text-[13px] leading-tight font-black ${
                        aimSens === opt.id
                          ? "bg-[var(--accent)] text-white shadow-[0_2px_8px_rgba(168,85,247,0.5)]"
                          : "text-[var(--dim)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] leading-snug font-semibold text-[var(--dim)]">{tr("A mira fica mais pesada ou mais leve ao arrastar o dedo na mesa.")}</p>
              </div>
              <button
                type="button"
                className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left"
                onClick={switchProfile}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[rgba(56,189,248,0.16)] text-[#38bdf8]">
                  <LogIn size={16} />
                </span>
                <span className="min-w-0 flex-1 text-[15px] font-bold">{tr("Trocar de perfil")}</span>
                <span aria-hidden className="shrink-0 text-lg leading-none font-black text-[var(--dim)]">›</span>
              </button>
            </div>
          </div>
          <p className="pt-2.5 text-center text-[11px] font-bold tracking-wide text-[var(--dim)]">GG Bilhar v6.1</p>
        </Modal>
      )}
    </div>
  );
}

// ------------------------------------------------------ matchmaking online --
// Jogar Online: the player picks a mode and enters the server queue; the
// server pairs two waiting players of the same mode whose levels differ
// by AT MOST 10 — the band never widens, the search just keeps waiting.
// While searching, this screen polls the queue every 2.5s; when a pair
// forms (v2.65), the match opens BY ITSELF — no confirm button: the
// opponent's real identity (name, avatar/photo, level) shows briefly
// while the table loads. The friend-invite flow is separate and keeps
// its own "Jogar partida" button.

// v5.0 — tela de versus: o adversário aparece ANTES de entrar na
// mesa (foto, nome, nível, liga, taco equipado, aposta), com
// contagem suave. Usada na fila online, no convite e no torneio.
type VersusPlayer = {
  name: string;
  avatar: string;
  photoUrl?: string;
  level: number;
  badgeRole: BadgeRole;
  equippedCue?: string;
  leagueDivision?: number;
  leaguePoints?: number;
  wins?: number;
  matches?: number;
};

const LEAGUE_NAMES_VS = ["Iniciante", "Amador I", "Amador II", "Profissional I", "Profissional II", "Mestre I", "Mestre II", "Lenda GG"];

function VersusSide({ player, side, label }: { player: VersusPlayer; side: "left" | "right"; label: string }) {
  const cue = player.equippedCue ? itemById(player.equippedCue) : null;
  const cueImg = cue ? ITEM_IMAGES[cue.id] : undefined;
  const winRate = player.matches && player.matches > 0 ? Math.round(((player.wins ?? 0) / player.matches) * 100) : null;
  return (
    <div className={`${side === "left" ? "gg-vs-left" : "gg-vs-right"} min-w-0 flex-1 text-center`}>
      <p className={`text-[10px] font-black tracking-[0.22em] uppercase ${side === "left" ? "text-sky-300" : "text-red-300"}`}>{label}</p>
      <div className="mt-2 flex justify-center">
        <AvatarBadge avatarKey={player.avatar} size={86} frame="transparent" photoUrl={player.photoUrl || undefined} />
      </div>
      <p className="mt-2 text-base leading-tight font-black break-words">
        <PlayerName name={player.name} badgeRole={player.badgeRole} badgeSize={16} />
      </p>
      <p className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-1.5 py-0.5 text-[11px] font-black">
          <Medal size={11} aria-hidden /> {tr("Nv. {level}", { level: fmt(player.level) })}
        </span>
        {player.leagueDivision !== undefined && (
          <span className="inline-flex items-center gap-1 rounded-md border border-[rgba(245,197,66,0.6)] bg-black/40 px-1.5 py-0.5 text-[11px] font-black text-[var(--gold)]">
            <Crown size={11} aria-hidden /> {tr(LEAGUE_NAMES_VS[player.leagueDivision] ?? "Iniciante")}
          </span>
        )}
      </p>
      {winRate !== null && (
        <p className="mt-1.5 text-[11px] font-bold text-[var(--dim)] tabular-nums">
          {fmt(player.wins ?? 0)} {tr("vitórias")} · {winRate}%
        </p>
      )}
      {cue && (
        <div className="gg-showcase-item mx-auto mt-3 max-w-[150px] overflow-hidden p-1.5">
          <span className="flex h-[62px] items-center justify-center overflow-hidden rounded-lg">
            {cueImg ? (
              <img src={cueImg} alt="" aria-hidden className="h-full w-full object-contain" />
            ) : (
              <ItemPreviewLazy item={cue} height={62} spin={false} wide />
            )}
          </span>
          <span className="mt-1 block text-[10px] leading-tight font-black break-words">{itemName(cue)}</span>
          <span className="block text-[9px] font-black tracking-wide uppercase" style={{ color: RARITY_COLORS[cue.rarity] }}>
            {tr(RARITY_LABELS[cue.rarity])} · Rank {rankOf(cue)}
          </span>
        </div>
      )}
    </div>
  );
}

function VersusOverlay({
  me,
  opponent,
  modeLabel,
  wager,
  seconds,
  onEnterNow,
  onLeave,
}: {
  me: VersusPlayer;
  opponent: VersusPlayer;
  modeLabel: string;
  wager?: number | null;
  seconds: number;
  onEnterNow: () => void;
  onLeave: () => void;
}) {
  return (
    <div className="gg-versus fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-label={tr("Adversário encontrado")}>
      <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-4 pt-10 pb-8">
        <p className="flex items-center justify-center gap-2 text-center text-sm font-black tracking-[0.28em] text-green-400 uppercase">
          <Check size={18} aria-hidden /> {tr("Adversário encontrado")}
        </p>
        <p className="mt-1 text-center text-xs font-black tracking-widest text-[var(--dim)] uppercase">{modeLabel}</p>
        <div className="relative mt-8 flex items-start gap-2">
          <VersusSide player={me} side="left" label={tr("Você")} />
          <div className="gg-vs-badge z-10 -mx-3 mt-14 flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-[#fff3c4] bg-gradient-to-b from-[#fff7d6] via-[#f5c542] to-[#9a6a06] text-xl font-black text-[#3a2703] shadow-[0_0_34px_rgba(245,197,66,0.75)]">
            VS
          </div>
          <VersusSide player={opponent} side="right" label={tr("Adversário")} />
        </div>
        {wager ? (
          <p className="mx-auto mt-7 inline-flex items-center gap-1.5 rounded-full border border-[rgba(245,197,66,0.65)] bg-black/50 px-4 py-2 text-sm font-black text-[var(--gold)]">
            <Coins size={16} aria-hidden /> {tr("Aposta: {n} moedas — o vencedor leva", { n: fmt(wager) })}
          </p>
        ) : null}
        <div className="mt-auto pt-10 text-center">
          <p className="text-sm font-black text-[var(--dim)]" role="status">
            {tr("Entrando na mesa em {n}…", { n: Math.max(1, seconds) })}
          </p>
          <div className="gg-progress-track mx-auto mt-2.5 max-w-xs">
            <div className="gg-progress-fill" style={{ width: `${Math.min(100, ((4 - seconds) / 4) * 100)}%` }} />
          </div>
          <div className="mt-5 flex justify-center gap-2">
            <button type="button" className="gg-btn-gold inline-flex items-center gap-2 px-7 py-3 text-base" onClick={onEnterNow}>
              <Play size={18} fill="currentColor" aria-hidden /> {tr("Entrar agora")}
            </button>
            <button type="button" className="gg-btn-ghost px-5 py-3 text-sm" onClick={onLeave}>
              {tr("Sair")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


type OnlineOpponent = {
  profileId: number;
  name: string;
  avatar: string;
  level: number;
  photoUrl: string;
  badgeRole: BadgeRole;
  equippedCue?: string;
  leagueDivision?: number;
  leaguePoints?: number;
  wins?: number;
  matches?: number;
};

function OnlineScreen({
  state,
  back,
  toast,
  startMatch,
  challengeName,
  onChallengeConsumed,
}: {
  state: GameState;
  back: () => void;
  toast: (m: string) => void;
  startMatch: (l: LaunchInfo) => void;
  /** Desafio direto da tela de Amigos (v2.76): ao abrir, cria o código
   * de convite sozinho para o jogador só copiar e mandar. */
  challengeName?: string | null;
  onChallengeConsumed?: () => void;
}) {
  const { profile } = state;
  const [mode, setMode] = useState<GameMode>("8ball");
  const [phase, setPhase] = useState<"idle" | "searching" | "matched">("idle");
  const [opponent, setOpponent] = useState<OnlineOpponent | null>(null);
  const [band, setBand] = useState({ min: Math.max(1, profile.level - 10), max: profile.level + 10 });
  const [elapsed, setElapsed] = useState(0);
  // v3.0: fila vazia — depois de 20 s oferece jogar contra a IA;
  // recusar mantém a busca (a oferta não volta nesta busca)
  const [aiOfferDismissed, setAiOfferDismissed] = useState(false);
  const inQueueRef = useRef(false);
  // Versão 2.65: achou oponente na fila, entra na mesa direto — sem
  // botão de confirmar. A trava impede o auto-start de disparar duas
  // vezes (o efeito roda de novo quando o estado muda).
  const autoStartRef = useRef(false);
  const searching = phase === "searching";
  // v5.0 (versus): adversário na tela por ~4s antes da mesa, com
  // contagem e botão de entrar agora. Se ele sair, volta pra busca.
  const [versus, setVersus] = useState<{ opp: OnlineOpponent; mode: GameMode; fromQueue: boolean } | null>(null);
  const [versusSeconds, setVersusSeconds] = useState(4);
  const versusStartedRef = useRef(false);

  const pollQ = useQuery({
    queryKey: ["matchmaking", profile.id],
    queryFn: () => api.pollMatchmaking({ profileId: profile.id }),
    enabled: searching,
    refetchInterval: searching ? 1500 : false,
  });

  useEffect(() => {
    if (!searching) return;
    setElapsed(0);
    setAiOfferDismissed(false);
    const iv = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(iv);
  }, [searching]);

  useEffect(() => {
    const d = pollQ.data;
    if (!d) return;
    setBand({ min: d.minLevel, max: d.maxLevel });
    if (d.status === "matched" && d.opponent) {
      setOpponent(d.opponent);
      setPhase("matched");
    } else if (d.status === "idle") {
      setPhase("idle");
    }
  }, [pollQ.data]);

  // Versão 2.45 (ao vivo): com o par formado a sessão já existe — o
  // heartbeat mantém a presença fresca enquanto o jogador decide
  // entrar na partida (sem ele, 75s parado marcaria abandono).
  // Versão 2.48 (aposta): a sessão já traz a aposta do par — mostra
  // o valor aqui, antes da partida começar.
  const liveHeartbeatQ = useQuery({
    queryKey: ["live-heartbeat", profile.id],
    queryFn: () => api.getLiveSession({ profileId: profile.id }),
    enabled: phase === "matched",
    refetchInterval: phase === "matched" ? 2000 : false,
  });
  const matchedWager = liveHeartbeatQ.data?.session?.wager ?? null;
  // Aposta online (pente fino A3): fórmula do servidor — nível² + 40×nível
  // arredondada à centena, mínimo 100, pelo MENOR nível dos dois. Aqui é a
  // estimativa pelo nível do jogador; o valor final aparece ao parear.
  const wagerEstimate = Math.max(100, Math.round((profile.level * profile.level + 40 * profile.level) / 100) * 100);

  // leaving the screen while in the queue cancels the search for real —
  // the server frees the partner (if any) back to waiting
  useEffect(() => {
    return () => {
      if (inQueueRef.current) {
        inQueueRef.current = false;
        void api.leaveMatchmaking({ profileId: profile.id }).catch(() => undefined);
      }
    };
  }, [profile.id]);

  const join = useMutation({
    mutationFn: async (m: GameMode) => api.joinMatchmaking({ profileId: profile.id, mode: m }),
    onSuccess: (r) => {
      inQueueRef.current = true;
      setBand({ min: r.minLevel, max: r.maxLevel });
      if (r.status === "matched" && r.opponent) {
        setOpponent(r.opponent);
        setPhase("matched");
      } else {
        setPhase("searching");
      }
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao entrar na fila de partidas.")),
  });

  const cancelSearch = () => {
    inQueueRef.current = false;
    setPhase("idle");
    setOpponent(null);
    void api.leaveMatchmaking({ profileId: profile.id }).catch(() => undefined);
  };

  // v3.0: aceitou a oferta da fila vazia — sai da fila e joga contra
  // a IA no mesmo modo (8/9 Ball), sem fingir que é gente
  const playAgainstAiFromQueue = () => {
    cancelSearch();
    const config = buildMatchConfig(profile, mode, "ai", "medio");
    startMatch({ config });
  };

  const [liveStarting, setLiveStarting] = useState(false);
  const startAgainst = async (opp: OnlineOpponent, m: GameMode) => {
    inQueueRef.current = false;
    // Versão 2.45 (ao vivo): a partida é contra o jogador de verdade —
    // garante a sessão ao vivo do par (cria se o emparelhamento não
    // criou) e entra nela. NÃO sai da fila aqui: leaveMatchmaking
    // marcaria a saída na sessão e liberaria o parceiro.
    setLiveStarting(true);
    try {
      const { session } = await api.ensureLiveSession({
        profileId: profile.id,
        opponentProfileId: opp.profileId,
        mode: m,
      });
      const config = buildMatchConfig(profile, m, "ai", "medio");
      config.opponentName = opp.name;
      config.online = true;
      config.opponentProfileId = opp.profileId;
      config.opponentAvatarKey = opp.avatar;
      config.opponentPhotoUrl = opp.photoUrl || undefined;
      config.opponentLevel = opp.level;
      config.opponentBadgeRole = opp.badgeRole;
      config.opponentLeagueDivision = opp.leagueDivision;
      config.live = true;
      applyMatchBalls(config, session.matchBallsId);
      startMatch({ config, live: { sessionId: session.sessionId } });
    } catch (e) {
      toast(e instanceof Error ? tr(e.message) : tr("Não foi possível abrir a partida ao vivo."));
      // auto-start da fila (v2.65): se abrir a partida falhar, volta
      // para a busca em vez de ficar preso na tela de encontrada
      autoStartRef.current = false;
      setPhase("idle");
      setOpponent(null);
    } finally {
      setLiveStarting(false);
    }
  };

  // Versão 2.65: o par formou na fila pública — entra na mesa direto,
  // sem botão de confirmar. O convite por código NÃO passa por aqui:
  // ele tem o próprio botão na tela de convite.
  useEffect(() => {
    if (phase === "matched" && opponent && !autoStartRef.current) {
      autoStartRef.current = true;
      versusStartedRef.current = false;
      setVersusSeconds(4);
      setVersus({ opp: opponent, mode, fromQueue: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, opponent, mode]);

  const enterVersusNow = () => {
    if (!versus || versusStartedRef.current) return;
    versusStartedRef.current = true;
    const { opp, mode: m } = versus;
    setVersus(null);
    void startAgainst(opp, m);
  };
  const leaveVersus = () => {
    versusStartedRef.current = true;
    setVersus(null);
    autoStartRef.current = false;
    cancelSearch();
    toast(tr("Você saiu antes da partida começar."));
  };
  useEffect(() => {
    if (!versus) return;
    if (versusSeconds <= 0) {
      enterVersusNow();
      return;
    }
    const t = window.setTimeout(() => setVersusSeconds((x) => x - 1), 1000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versus, versusSeconds]);
  // adversário saiu durante o versus: sessão abandonada -> volta pra busca limpo
  useEffect(() => {
    if (!versus?.fromQueue) return;
    const status = liveHeartbeatQ.data?.session?.status;
    if (status === "abandoned" || status === "finished") {
      versusStartedRef.current = true;
      setVersus(null);
      autoStartRef.current = false;
      setOpponent(null);
      setPhase("searching");
      toast(tr("O adversário saiu. Voltando para a busca…"));
      join.mutate(mode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveHeartbeatQ.data?.session?.status, versus]);

  // ---------------------------------------------------- convite de amigo --
  // Versão 2.15: "Convidar amigo" creates a short code on the server; the
  // friend opens this same screen, types the code and accepts — the pair
  // forms directly, with no level window. While the invite waits, this
  // screen polls it every 2.5s so the guest appears the moment they join.
  type InviteData = ApiResponse<typeof api, "createInvite">;
  const [invite, setInvite] = useState<InviteData | null>(null);
  const [inviteMode, setInviteMode] = useState<GameMode>("8ball");
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState("");
  const inviteLive = invite !== null && invite.status === "waiting";
  const inviteRef = useRef<InviteData | null>(null);
  inviteRef.current = invite;

  const invitePollQ = useQuery({
    queryKey: ["invite", invite?.code ?? ""],
    queryFn: () => api.getInvite({ code: invite?.code ?? "" }),
    enabled: inviteLive,
    refetchInterval: inviteLive ? 1500 : false,
  });

  useEffect(() => {
    if (invitePollQ.data) setInvite(invitePollQ.data);
  }, [invitePollQ.data]);

  // leaving the screen with a live invite cancels it for real
  useEffect(() => {
    return () => {
      const inv = inviteRef.current;
      if (inv && inv.status === "waiting") {
        void api.cancelInvite({ profileId: profile.id, code: inv.code }).catch(() => undefined);
      }
    };
  }, [profile.id]);

  const createInvite = useMutation({
    mutationFn: async (m: GameMode) => api.createInvite({ profileId: profile.id, mode: m }),
    onSuccess: (r) => setInvite(r),
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao criar o convite.")),
  });

  // Desafio direto (v2.76): veio da tela de Amigos tocando em
  // "Desafiar" num amigo online — o código nasce sozinho (8 Ball) e
  // o nome fica guardado localmente para o painel mostrar para quem
  // é o desafio, mesmo depois de o pai limpar o pedido.
  const [challengeFor] = useState<string | null>(challengeName ?? null);
  const challengeFiredRef = useRef(false);
  useEffect(() => {
    if (!challengeFor || challengeFiredRef.current) return;
    challengeFiredRef.current = true;
    onChallengeConsumed?.();
    createInvite.mutate("8ball");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challengeFor]);

  const cancelInvite = () => {
    if (invite) {
      void api.cancelInvite({ profileId: profile.id, code: invite.code }).catch(() => undefined);
    }
    setInvite(null);
  };

  const acceptInvite = useMutation({
    mutationFn: async (code: string) => {
      const info = await api.getInvite({ code });
      if (info.status === "not_found") throw new Error(tr("Convite não encontrado. Confira o código e tente de novo."));
      if (info.status === "expired") throw new Error(tr("Esse convite expirou. Peça um código novo para o seu amigo."));
      if (info.status === "cancelled") throw new Error(tr("Esse convite foi cancelado por quem convidou."));
      if (info.status === "accepted") throw new Error(tr("Esse convite já foi aceito por outro jogador."));
      if (!info.inviter || !info.mode) throw new Error(tr("Convite inválido. Confira o código e tente de novo."));
      if (info.inviter.profileId === profile.id) throw new Error(tr("Esse convite é seu — mande o código para um amigo entrar."));
      const res = await api.acceptInvite({ code, profileId: profile.id });
      return { res, mode: info.mode };
    },
    onSuccess: ({ res, mode: m }) => {
      setJoinError("");
      if (res.opponent) { versusStartedRef.current = false; setVersusSeconds(4); setVersus({ opp: res.opponent, mode: m, fromQueue: false }); }
      else toast(tr("Convite aceito!"));
    },
    onError: (e) => setJoinError(e instanceof Error ? tr(e.message) : tr("Erro ao aceitar o convite.")),
  });

  const inviteText = invite
    ? tr("Bora jogar GG Bilhar comigo? Abre o jogo, toca em Jogar Online e usa meu código de convite: {code} (partida de {mode}). O código vale por 30 minutos!", { code: invite.code, mode: invite.mode === "9ball" ? "9 Ball" : "8 Ball" })
    : "";

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteText);
      toast(tr("Convite copiado! Agora é só colar e mandar para o seu amigo."));
    } catch {
      toast(tr("Não foi possível copiar sozinho — segure o texto do convite e copie manualmente."));
    }
  };

  const handleBack = () => {
    if (inQueueRef.current) cancelSearch();
    back();
  };

  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10" style={{ overflowX: "clip" }}>
      <ScreenHeader title={tr("Jogar Online")} onBack={handleBack} />

      <div className="gg-panel gg-glow mt-4 p-4 text-center">
        <p className="flex items-center justify-center gap-2 text-sm font-black tracking-wide text-[var(--dim)] uppercase">
          <Globe size={17} className="text-sky-300" aria-hidden />{tr("Matchmaking por nível")}</p>
        <p className="mt-2 text-sm leading-relaxed font-semibold text-[var(--dim)]">
          {tr("Você é")} <strong className="text-white">{tr("Nv. {level}", { level: fmt(profile.level) })}</strong>.{" "}
          {tr("A busca só aceita jogadores do")} <strong className="text-white">{tr("nível {min} ao {max}", { min: band.min, max: band.max })}</strong>{" "}
          {tr("— no máximo 10 níveis de diferença, sempre.")}
        </p>
        <p className="mx-auto mt-2 flex max-w-md items-center justify-center gap-1.5 rounded-full border border-[rgba(245,197,66,0.55)] bg-black/40 px-3 py-1.5 text-xs font-black text-[var(--gold)]">
          <Coins size={14} aria-hidden /> {tr("Aposta da partida: {n} moedas — o vencedor leva, a revanche dobra.", { n: fmt(wagerEstimate) })}
        </p>
        <p className="mx-auto mt-1.5 max-w-md text-[11px] leading-relaxed font-semibold text-[var(--dim)]">{tr("A aposta vale pelo menor nível dos dois jogadores. Partida ao vivo, cada um no seu celular.")}</p>

        {/* mode picker — locked while a search or a pair is in progress */}
        <div className="mx-auto mt-4 grid max-w-xs grid-cols-2 gap-2" role="group" aria-label={tr("Modo de jogo")}>
          {(
            [
              ["8ball", "8 BALL"],
              ["9ball", "9 BALL"],
            ] as Array<[GameMode, string]>
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              disabled={phase !== "idle"}
              aria-pressed={mode === m}
              className={`${mode === m ? "gg-btn-gold" : "gg-btn-ghost"} px-3 py-2 text-sm disabled:opacity-45`}
              onClick={() => setMode(m)}
            >
              {label}
            </button>
          ))}
        </div>

        {phase === "idle" && (
          <>
            <button
              type="button"
              className="gg-btn-primary mt-4 inline-flex items-center gap-2 px-6 py-3 text-base disabled:opacity-45"
              onClick={() => join.mutate(mode)}
              disabled={join.isPending}
            >
              <Globe size={19} aria-hidden /> {join.isPending ? tr("Entrando na fila…") : tr("Buscar partida")}
            </button>
            <p className="mt-2 text-[11px] font-semibold text-[var(--dim)]">{tr("A partida começa quando outro jogador do seu nível estiver buscando.")}</p>
          </>
        )}

        {phase === "searching" && (
          <div className="mt-4" role="status" aria-label={tr("Procurando oponente")}>
            <Loader2 size={40} className="mx-auto animate-spin text-sky-300" aria-hidden />
            <p className="mt-2 font-black">{tr("Procurando oponente…")}</p>
            <p className="mt-1 text-xs font-bold text-[var(--dim)] tabular-nums">
              {tr("Buscando há {n}s · níveis {a}–{b}", { n: elapsed, a: band.min, b: band.max })} · {mode === "8ball" ? "8 Ball" : "9 Ball"}
            </p>
            {elapsed >= 20 && !aiOfferDismissed ? (
              <div className="mx-auto mt-4 max-w-sm rounded-2xl border border-[rgba(245,197,66,0.55)] bg-black/40 p-3">
                <p className="text-sm font-black">{tr("Ninguém apareceu ainda…")}</p>
                <p className="mt-1 text-xs leading-relaxed font-semibold text-[var(--dim)]">
                  {tr("Quer jogar contra a IA enquanto a fila está vazia? Se preferir, continue buscando um jogador de verdade.")}
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <button type="button" className="gg-btn-gold px-4 py-2 text-sm" onClick={playAgainstAiFromQueue}>
                    {tr("Jogar contra a IA")}
                  </button>
                  <button
                    type="button"
                    className="gg-btn-ghost px-4 py-2 text-sm"
                    onClick={() => setAiOfferDismissed(true)}
                  >
                    {tr("Continuar buscando")}
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="gg-btn-ghost mt-3 px-4 py-2 text-sm" onClick={cancelSearch}>
                {tr("Cancelar busca")}
              </button>
            )}
          </div>
        )}

        {phase === "matched" && opponent && (
          <div className="mt-4">
            <p className="flex items-center justify-center gap-1.5 font-black text-green-400">
              <Check size={18} aria-hidden /> {tr("Partida encontrada!")}
            </p>
            <div className="mx-auto mt-3 flex max-w-xs items-center gap-3 rounded-xl border border-[var(--border)] bg-black/30 p-3 text-left">
              <AvatarBadge avatarKey={opponent.avatar} size={52} frame="transparent" photoUrl={opponent.photoUrl || undefined} />
              <div className="min-w-0 flex-1">
                <p className="leading-tight font-black"><PlayerName name={opponent.name} badgeRole={opponent.badgeRole} /></p>
                <p className="text-xs font-bold text-[var(--dim)]">
                  {tr("Nv. {level}", { level: fmt(opponent.level) })} · {mode === "8ball" ? "8 Ball" : "9 Ball"}
                </p>
              </div>
              <span className="flex shrink-0 items-center gap-1 rounded-md bg-[var(--accent)] px-1.5 py-0.5 text-[11px] font-black">
                <Medal size={11} aria-hidden /> {tr("Nv. {level}", { level: fmt(opponent.level) })}
              </span>
            </div>
            {/* Versão 2.65: sem botão de confirmar — achou oponente, a
                partida abre sozinha (o efeito do auto-start dispara
                startAgainst assim que o par forma). Enquanto abre,
                mostra o adversário e o carregando. */}
            <div className="mt-3 flex justify-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-black/40 px-4 py-2 text-sm font-black text-white">
                <Loader2 size={15} className="animate-spin text-[var(--gold)]" aria-hidden /> {tr("Abrindo partida…")}
              </span>
            </div>
            {matchedWager && (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[rgba(245,197,66,0.55)] bg-black/40 px-3 py-1 text-xs font-black text-[var(--gold)]">
                <Coins size={13} aria-hidden /> {tr("Aposta: {n} moedas • Jogo {g} de 3", { n: fmt(matchedWager.amount), g: matchedWager.game })}
              </p>
            )}
          </div>
        )}
      </div>

      {/* convidar amigo: direct friend invite by code (Versão 2.15) */}
      <div className="gg-panel mt-4 p-4 text-center">
        <p className="flex items-center justify-center gap-2 text-sm font-black tracking-wide text-[var(--dim)] uppercase">
          <UserPlus size={17} className="text-[var(--gold)]" aria-hidden />{challengeFor ? tr("Desafiar {name}", { name: challengeFor }) : tr("Jogar com amigo")}</p>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed font-semibold text-[var(--dim)]">
          {tr("Crie um código de convite e mande para o seu amigo: ele abre o jogo, entra em")}{" "}
          <strong className="text-white">{tr("Jogar Online")}</strong> {tr("e digita o código para jogar contra você.")}{" "}
          <strong className="text-white">{tr("Convite de amigo não tem limite de nível.")}</strong>
        </p>
        <p className="mx-auto mt-2 flex max-w-md items-center justify-center gap-1.5 text-xs font-black text-[var(--gold)]">
          <Coins size={14} aria-hidden /> {tr("Vale aposta em moedas — o vencedor leva, a revanche dobra.")}
        </p>

        {!invite && (
          <>
            <div className="mx-auto mt-4 grid max-w-xs grid-cols-2 gap-2" role="group" aria-label={tr("Modo do convite")}>
              {(
                [
                  ["8ball", "8 BALL"],
                  ["9ball", "9 BALL"],
                ] as Array<[GameMode, string]>
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={inviteMode === m}
                  className={`${inviteMode === m ? "gg-btn-gold" : "gg-btn-ghost"} px-3 py-2 text-sm`}
                  onClick={() => setInviteMode(m)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="gg-btn-gold mt-3 inline-flex items-center gap-2 px-6 py-3 text-base disabled:opacity-45"
              onClick={() => createInvite.mutate(inviteMode)}
              disabled={createInvite.isPending}
            >
              <UserPlus size={19} aria-hidden /> {createInvite.isPending ? tr("Criando convite…") : tr("Convidar amigo")}
            </button>
          </>
        )}

        {invite && invite.status === "waiting" && (
          <div className="mt-4">
            <p className="text-xs font-black tracking-widest text-[var(--dim)] uppercase">{tr("Seu código de convite")}</p>
            {/* one tile per character: the old single line of giant gold
                letters (text-5xl with wide tracking) was wider than the
                panel, so the last letter was clipped at the right edge —
                fixed-size tiles always fit the panel width */}
            <div
              className="mt-2 flex items-stretch justify-center gap-1.5"
              role="img"
              aria-label={tr("Seu código de convite é {code}", { code: invite.code.split("").join(" ") })}
            >
              {invite.code.split("").map((ch, i) => (
                <span
                  key={i}
                  aria-hidden
                  className="flex h-11 w-9 items-center justify-center rounded-lg border text-[22px] font-black tabular-nums"
                  style={{
                    borderColor: "rgba(245,197,66,0.5)",
                    background: "rgba(0,0,0,0.4)",
                    color: "var(--gold)",
                    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.08)",
                  }}
                >
                  {ch}
                </span>
              ))}
            </div>
            <p className="mt-1 flex items-center justify-center gap-1.5 text-xs font-bold text-[var(--dim)]">
              <Loader2 size={13} className="animate-spin" aria-hidden /> {tr("Aguardando seu amigo aceitar…")} ·{" "}
              {invite.mode === "9ball" ? "9 Ball" : "8 Ball"} · {tr("expira em")}{" "}
              {new Date(invite.expiresAt).toLocaleTimeString(getLocale(), { hour: "2-digit", minute: "2-digit" })}
            </p>
            <p className="mx-auto mt-3 max-w-md rounded-xl border border-[var(--border)] bg-black/30 p-3 text-left text-[13px] leading-relaxed font-semibold select-text">
              {inviteText}
            </p>
            <div className="mt-3 flex justify-center gap-2">
              <button type="button" className="gg-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 text-sm" onClick={copyInvite}>
                <Copy size={15} aria-hidden /> {tr("Copiar convite")}
              </button>
              <button type="button" className="gg-btn-ghost px-4 py-2.5 text-sm" onClick={cancelInvite}>
                {tr("Cancelar convite")}
              </button>
            </div>
          </div>
        )}

        {invite && invite.status === "accepted" && invite.guest && (
          <div className="mt-4">
            <p className="flex items-center justify-center gap-1.5 font-black text-green-400">
              <Check size={18} aria-hidden />{tr("Seu amigo entrou!")}</p>
            <div className="mx-auto mt-3 flex max-w-xs items-center gap-3 rounded-xl border border-[var(--border)] bg-black/30 p-3 text-left">
              <AvatarBadge avatarKey={invite.guest.avatar} size={52} frame="transparent" photoUrl={invite.guest.photoUrl || undefined} />
              <div className="min-w-0 flex-1">
                <p className="leading-tight font-black"><PlayerName name={invite.guest.name} badgeRole={invite.guest.badgeRole} /></p>
                <p className="text-xs font-bold text-[var(--dim)]">
                  {tr("Nv. {level}", { level: invite.guest.level })} · {invite.mode === "9ball" ? "9 Ball" : "8 Ball"}
                </p>
              </div>
              <span className="flex shrink-0 items-center gap-1 rounded-md bg-[var(--accent)] px-1.5 py-0.5 text-[11px] font-black">
                <Medal size={11} aria-hidden /> {tr("Nv. {level}", { level: invite.guest.level })}
              </span>
            </div>
            <div className="mt-3 flex justify-center gap-2">
              <button
                type="button"
                className="gg-btn-gold inline-flex items-center gap-1.5 px-5 py-2.5 text-sm"
                onClick={() => { if (invite.guest) { versusStartedRef.current = false; setVersusSeconds(4); setVersus({ opp: invite.guest, mode: invite.mode ?? "8ball", fromQueue: false }); } }}
                disabled={liveStarting}
              >
                <Play size={15} fill="currentColor" aria-hidden /> {liveStarting ? tr("Abrindo partida…") : tr("Jogar partida")}
              </button>
              <button type="button" className="gg-btn-ghost px-4 py-2.5 text-sm" onClick={() => setInvite(null)}>{tr("Fechar")}</button>
            </div>
          </div>
        )}

        {invite && invite.status === "expired" && (
          <div className="mt-4">
            <p className="font-black text-amber-300">{tr("O convite expirou sem ninguém entrar.")}</p>
            <button type="button" className="gg-btn-gold mt-3 px-5 py-2.5 text-sm" onClick={() => setInvite(null)}>
              {tr("Criar novo convite")}
            </button>
          </div>
        )}

        {invite && invite.status === "cancelled" && (
          <div className="mt-4">
            <p className="font-black text-[var(--dim)]">{tr("Convite encerrado.")}</p>
            <button type="button" className="gg-btn-gold mt-3 px-5 py-2.5 text-sm" onClick={() => setInvite(null)}>
              {tr("Criar novo convite")}
            </button>
          </div>
        )}

        {/* entrar com o código de um amigo */}
        <div className="mx-auto mt-5 max-w-md border-t border-[var(--border)] pt-4">
          <p className="text-xs font-black tracking-widest text-[var(--dim)] uppercase">{tr("Recebeu um código de um amigo?")}</p>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const code = joinCode.trim().toUpperCase();
              if (code.length < 4) {
                setJoinError(tr("Digite o código do convite que seu amigo te mandou."));
                return;
              }
              setJoinError("");
              acceptInvite.mutate(code);
            }}
          >
            <label className="sr-only" htmlFor="invite-code-input">{tr("Código do convite")}</label>
            <input
              id="invite-code-input"
              {...FIELDS.acceptInvite.code}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder={tr("Ex.: K7QX2M")}
              autoComplete="off"
              autoCapitalize="characters"
              className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-black/40 px-3 py-2.5 text-center text-lg font-black tracking-[0.2em] uppercase placeholder:text-sm placeholder:font-bold placeholder:tracking-normal placeholder:normal-case placeholder:text-[var(--dim)]"
            />
            <button type="submit" className="gg-btn-primary shrink-0 px-4 py-2.5 text-sm disabled:opacity-45" disabled={acceptInvite.isPending}>
              {acceptInvite.isPending ? tr("Entrando…") : tr("Entrar na partida")}
            </button>
          </form>
          {joinError && (
            <p className="mt-2 text-[13px] font-bold text-red-300" role="alert">
              {joinError}
            </p>
          )}
        </div>
      </div>
      {versus && (
        <VersusOverlay
          me={{
            name: profile.name,
            avatar: profile.avatar,
            photoUrl: profile.photoUrl,
            level: profile.level,
            badgeRole: badgeRoleOfProfile(profile),
            equippedCue: profile.equippedCue,
            leagueDivision: state.league.division,
            leaguePoints: state.league.points,
            wins: profile.wins,
            matches: profile.matches,
          }}
          opponent={versus.opp}
          modeLabel={versus.mode === "9ball" ? "9 Ball" : "8 Ball"}
          wager={matchedWager?.amount ?? wagerEstimate}
          seconds={versusSeconds}
          onEnterNow={enterVersusNow}
          onLeave={leaveVersus}
        />
      )}
    </div>
  );
}

// -------------------------------------------------------------- sub screens --
// ------------------------------------------------------------- friends --
// Versão 2.22: a real friends screen. Versão 2.76: presença de verdade
// — quem está online agora (bolinha verde, online primeiro), visto por
// último de quem está offline, tocar no amigo abre o perfil dele
// (PlayerCardModal, com Like), busca por nome para adicionar e botão
// Desafiar que já cria o código de convite. A presença vem do servidor
// (getFriends) e só existe para amigos — a lista de jogadores
// cadastrados (estranhos) não mostra status de ninguém.

// ---------------------------------------------------------- chat amigos --
// Versão 2.77: conversa 1 a 1 com amigos fora da partida. Poll leve de
// 4s com a conversa aberta (10-20s nas listas/home) — sem push: a
// mensagem nova aparece com o jogo aberto e o selo de não lidas
// avisa na home. Só amigos conversam (servidor impõe).
type ChatPartner = {
  id: number;
  name: string;
  avatar: string;
  photoUrl: string;
  online: boolean;
  badgeRole: BadgeRole;
};

function chatTimeLabel(at: number): string {
  const d = new Date(at);
  const now = new Date();
  const time = d.toLocaleTimeString(getLocale(), { hour: "2-digit", minute: "2-digit" });
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return time;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `${tr("ontem")} ${time}`;
  return `${d.toLocaleDateString(getLocale(), { day: "2-digit", month: "2-digit" })} ${time}`;
}

function FriendChatScreen({
  profileId,
  friend,
  back,
  toast,
}: {
  profileId: number;
  friend: ChatPartner;
  back: () => void;
  toast: (m: string) => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // v4.9 (auditoria): auto-scroll só com o leitor perto do fim —
  // mensagem nova do polling não arranca quem está lendo o
  // histórico. Enviar a própria mensagem força a descida.
  const nearBottomRef = useRef(true);
  const forceScrollRef = useRef(false);
  const messagesQ = useQuery({
    queryKey: ["chat-messages", profileId, friend.id],
    queryFn: () => api.getChatMessages({ profileId, friendProfileId: friend.id }),
    refetchInterval: 4_000,
  });
  const messages = messagesQ.data?.messages ?? [];
  // abrir/ler a conversa limpa o selo de não lidas (o servidor marca
  // como lidas na leitura) — atualiza a lista e a home
  useEffect(() => {
    if (messagesQ.data) {
      void queryClient.invalidateQueries({ queryKey: ["chat-overview", profileId] });
    }
  }, [messagesQ.data, profileId, queryClient]);
  useEffect(() => {
    const el = scrollRef.current;
    if (el && (nearBottomRef.current || forceScrollRef.current)) {
      el.scrollTop = el.scrollHeight;
      nearBottomRef.current = true;
    }
    forceScrollRef.current = false;
  }, [messages.length]);
  const send = useMutation({
    mutationFn: async (body: string) =>
      api.sendChatMessage({ profileId, friendProfileId: friend.id, body }),
    onSuccess: (_r, body) => {
      // v4.9: só limpa se o rascunho ainda é a mensagem enviada —
      // texto novo digitado enquanto enviava não pode sumir.
      setDraft((prev) => (prev.trim() === body ? "" : prev));
      void queryClient.invalidateQueries({ queryKey: ["chat-messages", profileId, friend.id] });
      void queryClient.invalidateQueries({ queryKey: ["chat-overview", profileId] });
    },
    onError: (e) => {
      forceScrollRef.current = false;
      toast(e instanceof Error ? tr(e.message) : tr("Não foi possível enviar."));
    },
  });
  const submit = () => {
    const body = draft.trim();
    if (!body || send.isPending) return;
    forceScrollRef.current = true;
    send.mutate(body);
  };
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col px-4 pb-2" style={{ height: "calc(100dvh - 6.5rem)" }}>
      <div className="gg-safe-top flex items-center gap-3">
        <button type="button" onClick={back} aria-label={tr("Voltar para Amigos")} className="gg-btn-ghost flex h-11 w-11 shrink-0 items-center justify-center">
          <ChevronLeft size={22} />
        </button>
        <span className="relative shrink-0">
          <AvatarBadge avatarKey={friend.avatar} size={42} photoUrl={friend.photoUrl || undefined} />
          <span aria-hidden className={`absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-[#14082e] ${friend.online ? "bg-green-400" : "bg-zinc-500"}`} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block leading-tight font-black break-words"><PlayerName name={friend.name} badgeRole={friend.badgeRole} badgeSize={15} /></span>
          <span className={`block text-xs font-black ${friend.online ? "text-green-400" : "text-zinc-400"}`}>
            {friend.online ? tr("Online agora") : tr("Offline")}
          </span>
        </span>
      </div>

      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="mt-4 min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5"
        aria-live="polite"
      >
        {messagesQ.isPending && <p className="text-sm font-bold text-[var(--dim)]">{tr("Carregando conversa…")}</p>}
        {messagesQ.isError && (
          <p className="gg-panel p-4 text-sm font-bold text-red-300">
            {messagesQ.error instanceof Error ? tr(messagesQ.error.message) : tr("Não foi possível carregar a conversa.")}
          </p>
        )}
        {!messagesQ.isPending && messages.length === 0 && (
          <div className="gg-panel p-5 text-center">
            <MessageCircle size={28} className="mx-auto text-[var(--gold)]" aria-hidden />
            <p className="mt-2 font-black">{tr("Nenhuma mensagem ainda")}</p>
            <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
              {tr("Manda a primeira mensagem para {name} aqui embaixo.", { name: friend.name })}
            </p>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.fromMe ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 ${m.fromMe ? "rounded-br-md text-white" : "gg-panel rounded-bl-md"}`}
              style={m.fromMe ? { background: "linear-gradient(150deg,#7c3aed,#4c1d95)" } : undefined}
            >
              <p className="text-[15px] leading-snug font-semibold break-words whitespace-pre-wrap">{m.body}</p>
              <p className={`mt-1 text-right text-[10px] font-black ${m.fromMe ? "text-white/70" : "text-[var(--dim)]"}`}>
                {chatTimeLabel(m.createdAt)}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-end gap-2">
        <label className="gg-panel min-w-0 flex-1 px-3.5 py-2.5">
          <span className="sr-only">{tr("Escrever mensagem para {name}", { name: friend.name })}</span>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, 500))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            rows={1}
            maxLength={500}
            placeholder={tr("Escrever mensagem…")}
            className="max-h-28 w-full resize-none bg-transparent text-[15px] font-semibold outline-none placeholder:text-[var(--dim)]"
          />
        </label>
        <button
          type="button"
          className="gg-btn-gold flex h-12 w-12 shrink-0 items-center justify-center disabled:opacity-45"
          onClick={submit}
          disabled={!draft.trim() || send.isPending}
          aria-label={tr("Enviar mensagem")}
        >
          <Send size={19} aria-hidden />
        </button>
      </div>
    </div>
  );
}

function FriendsScreen({
  state,
  back,
  go,
  toast,
  onChallenge,
}: {
  state: GameState;
  back: () => void;
  go: (s: Screen) => void;
  toast: (m: string) => void;
  onChallenge: (name: string) => void;
}) {
  const { profile } = state;
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [viewProfileId, setViewProfileId] = useState<number | null>(null);
  // Chat com amigos (v2.77): conversa aberta + lista de conversas com
  // última mensagem e não lidas (poll leve de 10s nesta tela).
  const [chatWith, setChatWith] = useState<ChatPartner | null>(null);
  const chatOverviewQ = useQuery({
    queryKey: ["chat-overview", profile.id],
    queryFn: () => api.getChatOverview({ profileId: profile.id }),
    refetchInterval: 10_000,
  });
  const conversations = chatOverviewQ.data?.conversations ?? [];
  const unreadByFriend = new Map(conversations.map((c) => [c.friendId, c.unread]));
  const playersQ = useQuery({ queryKey: ["players"], queryFn: () => api.listPlayers({}) });
  const friendsQ = useQuery({
    queryKey: ["friends", profile.id],
    queryFn: () => api.getFriends({ profileId: profile.id }),
    refetchInterval: 30_000,
  });
  const players = playersQ.data?.players ?? [];
  const friends = friendsQ.data?.friends ?? [];
  const onlineCount = friendsQ.data?.onlineCount ?? 0;
  const serverNow = friendsQ.data?.serverNow ?? Date.now();
  const friendIds = new Set(friends.map((f) => f.id));
  const others = players.filter((p) => p.id !== profile.id && !friendIds.has(p.id));
  const norm = (v: string) =>
    v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const query = norm(search);
  const filteredOthers = query ? others.filter((p) => norm(p.name).includes(query)) : others;

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["friends", profile.id] });
    void queryClient.invalidateQueries({ queryKey: ["players"] });
  };
  const add = useMutation({
    mutationFn: async (friendProfileId: number) => api.addFriend({ profileId: profile.id, friendProfileId }),
    onSuccess: () => {
      toast(tr("Amigo adicionado!"));
      invalidate();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Não foi possível adicionar.")),
  });
  const remove = useMutation({
    mutationFn: async (friendProfileId: number) => api.removeFriend({ profileId: profile.id, friendProfileId }),
    onSuccess: () => {
      toast(tr("Amigo removido."));
      invalidate();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Não foi possível remover.")),
  });

  type Friend = (typeof friends)[number];
  type Player = (typeof players)[number];

  const lastSeenLabel = (f: Friend): string => {
    if (f.online) return tr("Online agora");
    if (!f.lastSeenAt) return tr("Offline");
    const mins = Math.max(2, Math.floor((serverNow - f.lastSeenAt) / 60_000));
    if (mins < 60) return tr("Offline · visto há {n} min", { n: mins });
    const hours = Math.floor(mins / 60);
    if (hours < 24) return tr("Offline · visto há {n} h", { n: hours });
    return tr("Offline · visto há {n} d", { n: Math.floor(hours / 24) });
  };

  const avatarWithStatus = (avatar: string, photoUrl: string, online?: boolean) => (
    <span className="relative shrink-0">
      <AvatarBadge avatarKey={avatar} size={46} photoUrl={photoUrl || undefined} />
      {online !== undefined && (
        <span
          aria-hidden
          className={`absolute right-0 bottom-0 h-3.5 w-3.5 rounded-full border-2 border-[#14082e] ${online ? "bg-green-400" : "bg-zinc-500"}`}
          style={online ? { boxShadow: "0 0 8px rgba(74,222,128,0.9)" } : undefined}
        />
      )}
    </span>
  );

  const friendRow = (f: Friend) => (
    <li key={f.id} className="gg-panel p-3">
      <button
        type="button"
        className="flex w-full min-w-0 items-center gap-3 text-left"
        onClick={() => setViewProfileId(f.id)}
        aria-label={tr("Ver o perfil de {name}", { name: f.name })}
      >
        {avatarWithStatus(f.avatar, f.photoUrl, f.online)}
        <span className="min-w-0 flex-1">
          <span className="block leading-tight font-black break-words"><PlayerName name={f.name} badgeRole={f.badgeRole} /></span>
          <span className="mt-0.5 block text-xs font-bold text-[var(--dim)]">
            {tr("Nível {level}", { level: fmt(f.level) })} • {fmt(f.wins)} {f.wins === 1 ? tr("vitória") : tr("vitórias")}
          </span>
          <span className={`mt-0.5 flex items-center gap-1.5 text-xs font-black ${f.online ? "text-green-400" : "text-zinc-400"}`}>
            <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${f.online ? "bg-green-400" : "bg-zinc-500"}`} />
            {lastSeenLabel(f)}
          </span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-[var(--dim)]" aria-hidden />
      </button>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button
          type="button"
          className="gg-btn-gold relative flex items-center justify-center gap-1 px-2 py-2.5 text-[13px]"
          onClick={() => setChatWith({ id: f.id, name: f.name, avatar: f.avatar, photoUrl: f.photoUrl, online: f.online, badgeRole: f.badgeRole })}
          aria-label={tr("Conversar com {name}", { name: f.name })}
        >
          <MessageCircle size={15} aria-hidden />{tr("Conversar")}
          {(unreadByFriend.get(f.id) ?? 0) > 0 && (
            <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-black text-white">
              {unreadByFriend.get(f.id)}
            </span>
          )}
        </button>
        <button
          type="button"
          className={`${f.online ? "gg-btn-primary" : "gg-btn-ghost"} flex items-center justify-center gap-1 px-2 py-2.5 text-[13px]`}
          onClick={() => onChallenge(f.name)}
          aria-label={tr("Desafiar {name} para jogar online", { name: f.name })}
        >
          <Swords size={15} aria-hidden />{f.online ? tr("Desafiar") : tr("Convidar")}
        </button>
        <button
          type="button"
          className="gg-btn-ghost flex items-center justify-center gap-1 px-2 py-2.5 text-[13px] text-red-300"
          disabled={remove.isPending}
          onClick={() => remove.mutate(f.id)}
          aria-label={tr("Remover {name} dos amigos", { name: f.name })}
        >
          <UserMinus size={15} aria-hidden />{tr("Remover")}
        </button>
      </div>
    </li>
  );
  const playerRow = (p: Player) => (
    <li key={p.id} className="gg-panel flex items-center gap-2.5 p-3">
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
        onClick={() => setViewProfileId(p.id)}
        aria-label={tr("Ver o perfil de {name}", { name: p.name })}
      >
        {avatarWithStatus(p.avatar, p.photoUrl)}
        <span className="min-w-0 flex-1">
          <span className="block leading-tight font-black break-words"><PlayerName name={p.name} badgeRole={p.badgeRole} /></span>
          <span className="mt-0.5 block text-xs font-bold text-[var(--dim)]">
            {tr("Nível {level}", { level: fmt(p.level) })} • {fmt(p.wins)} {p.wins === 1 ? tr("vitória") : tr("vitórias")}
          </span>
        </span>
      </button>
      <button
        type="button"
        className="gg-btn-gold flex shrink-0 items-center gap-1.5 px-3 py-2 text-sm"
        disabled={add.isPending}
        onClick={() => add.mutate(p.id)}
        aria-label={tr("Adicionar {name} como amigo", { name: p.name })}
      >
        <UserPlus size={15} aria-hidden />{tr("Adicionar")}
      </button>
    </li>
  );

  const loading = playersQ.isPending || friendsQ.isPending;

  if (chatWith) {
    return (
      <FriendChatScreen
        profileId={profile.id}
        friend={chatWith}
        back={() => setChatWith(null)}
        toast={toast}
      />
    );
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <ScreenHeader title={tr("Amigos")} onBack={back} />
      {conversations.length > 0 && (
        <>
          <h3 className="mt-4 mb-2 flex items-center gap-2 font-black">
            <MessageCircle size={17} className="text-[var(--gold)]" aria-hidden /> {tr("Conversas")}
            {(chatOverviewQ.data?.totalUnread ?? 0) > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-black text-white">
                {chatOverviewQ.data?.totalUnread}
              </span>
            )}
          </h3>
          <ul className="space-y-2">
            {conversations.map((c) => (
              <li key={c.friendId}>
                <button
                  type="button"
                  className="gg-panel flex w-full items-center gap-3 p-3 text-left"
                  onClick={() => setChatWith({ id: c.friendId, name: c.name, avatar: c.avatar, photoUrl: c.photoUrl, online: c.online, badgeRole: c.badgeRole })}
                  aria-label={tr("Conversar com {name}", { name: c.name })}
                >
                  {avatarWithStatus(c.avatar, c.photoUrl, c.online)}
                  <span className="min-w-0 flex-1">
                    <span className="block leading-tight font-black break-words"><PlayerName name={c.name} badgeRole={c.badgeRole} /></span>
                    <span className={`mt-0.5 block truncate text-[13px] font-semibold ${c.unread > 0 ? "text-white" : "text-[var(--dim)]"}`}>
                      {c.lastFromMe ? `${tr("Você")}: ` : ""}{c.lastBody}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[11px] font-black text-[var(--dim)]">{chatTimeLabel(c.lastAt)}</span>
                    {c.unread > 0 && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-black text-white">
                        {c.unread}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 text-sm leading-relaxed font-semibold text-[var(--dim)]">
        {tr("Toque num amigo para ver o perfil dele. Quem está com a bolinha verde está online agora — toque em Desafiar para criar o código da partida.")}
      </p>

      <h3 className="mt-5 mb-2 flex flex-wrap items-center gap-2 font-black">
        <Users size={17} className="text-[var(--gold)]" aria-hidden /> {tr("Meus amigos ({n})", { n: friends.length })}
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-black ${
            onlineCount > 0 ? "bg-green-500/20 text-green-300" : "bg-black/40 text-zinc-400"
          }`}
        >
          <span aria-hidden className={`h-2 w-2 rounded-full ${onlineCount > 0 ? "bg-green-400" : "bg-zinc-500"}`} />
          {tr("{n} online", { n: onlineCount })}
        </span>
      </h3>
      {loading && <p className="text-sm font-bold text-[var(--dim)]">{tr("Carregando jogadores…")}</p>}
      {friendsQ.isError && (
        <div className="gg-panel p-4 text-center">
          <p className="text-sm font-black">{tr("Não foi possível carregar seus amigos agora.")}</p>
          <button type="button" className="gg-btn-gold mt-3 px-4 py-2 text-sm" onClick={() => void friendsQ.refetch()}>
            {tr("Tentar de novo")}
          </button>
        </div>
      )}
      {!loading && !friendsQ.isError && friends.length === 0 && (
        <div className="gg-panel p-5 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[rgba(245,197,66,0.14)] text-[var(--gold)]">
            <Users size={28} aria-hidden />
          </span>
          <p className="mt-3 font-black">{tr("Nenhum amigo ainda")}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed font-semibold text-[var(--dim)]">
            {tr("Busque um jogador pelo nome aqui embaixo e toque em Adicionar. Depois você vê quem está online, abre o perfil dele e desafia para jogar.")}
          </p>
        </div>
      )}
      <ul className="space-y-2">{friends.map(friendRow)}</ul>

      <h3 className="mt-6 mb-2 flex items-center gap-2 font-black">
        <UserPlus size={17} className="text-[var(--gold)]" aria-hidden /> {tr("Adicionar amigo")}
      </h3>
      <label className="gg-panel flex items-center gap-2.5 px-3.5 py-2.5">
        <Search size={18} className="shrink-0 text-[var(--gold)]" aria-hidden />
        <span className="sr-only">{tr("Buscar jogador pelo nome")}</span>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={tr("Buscar jogador pelo nome")}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[15px] font-bold outline-none placeholder:text-[var(--dim)]"
        />
        {search && (
          <button type="button" className="shrink-0 text-[var(--dim)]" onClick={() => setSearch("")} aria-label={tr("Limpar busca")}>
            <X size={17} aria-hidden />
          </button>
        )}
      </label>
      {!loading && others.length === 0 && (
        <p className="gg-panel mt-2 p-4 text-sm font-bold text-[var(--dim)]">{tr("Nenhum outro jogador cadastrado por aqui ainda. Quando alguém criar um perfil, aparece nesta lista.")}</p>
      )}
      {!loading && others.length > 0 && filteredOthers.length === 0 && (
        <p className="gg-panel mt-2 p-4 text-sm font-bold text-[var(--dim)]">
          {tr("Nenhum jogador encontrado com esse nome. Confira a escrita e tente de novo.")}
        </p>
      )}
      <ul className="mt-2 space-y-2">{filteredOthers.map(playerRow)}</ul>

      {viewProfileId !== null && (
        <PlayerCardModal
          targetProfileId={viewProfileId}
          viewerProfileId={profile.id}
          onClose={() => setViewProfileId(null)}
          go={go}
          toast={toast}
        />
      )}
    </div>
  );
}

function ScreenHeader({ title, onBack, right }: { title: string; onBack: () => void; right?: React.ReactNode }) {
  return (
    <div className="gg-safe-top flex items-center gap-3">
      <button type="button" onClick={onBack} aria-label={tr("Voltar ao lobby")} className="gg-btn-ghost flex h-11 w-11 items-center justify-center">
        <ChevronLeft size={22} />
      </button>
      <h1 className="gg-screen-title min-w-0 flex-1 text-xl font-black tracking-wide">{title}</h1>
      {right}
    </div>
  );
}

// Full-width wallet row for the sub-screen headers: both balances side by
// side on their own row under the title, each one a wide tap target into
// the Recarga. (The old design squeezed the title and both chips
// into the header row itself — wider than a phone screen, so the balances
// were cut off at the right edge.)
function WalletRow({ state, goRecharge }: { state: GameState; goRecharge: () => void }) {
  const { profile } = state;
  return (
    <div className="mt-2.5 grid grid-cols-2 gap-2">
      <button
        type="button"
        className="gg-panel gg-wallet-pill flex min-h-11 items-center gap-1.5 px-2.5 py-2"
        onClick={goRecharge}
        aria-label={tr("Saldo: {n} moedas. Abrir a Recarga.", { n: fmtExact(profile.coins, getLocale()) })}
      >
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: "radial-gradient(circle at 34% 30%, #ffe9a8, #f5c542 55%, #b97f10)", boxShadow: "inset 0 -3px 6px rgba(0,0,0,0.35)" }}>
          <Coins size={13} className="text-[#5c3d05]" />
        </span>
        <span className="flex-1 text-left text-[13px] font-bold whitespace-nowrap text-[var(--gold)] tabular-nums">{fmtK(profile.coins)}</span>
        <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded bg-green-500/80 text-xs leading-none font-black text-white">+</span>
      </button>
      <button
        type="button"
        className="gg-panel gg-wallet-pill flex min-h-11 items-center gap-1.5 px-2.5 py-2"
        onClick={goRecharge}
        aria-label={tr("Saldo: {n} diamantes. Abrir a Recarga.", { n: fmtExact(profile.gems, getLocale()) })}
      >
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: "radial-gradient(circle at 34% 30%, #bae6fd, #38bdf8 55%, #0369a1)", boxShadow: "inset 0 -3px 6px rgba(0,0,0,0.35)" }}>
          <Gem size={13} className="text-[#082f49]" />
        </span>
        <span className="flex-1 text-left text-[13px] font-bold whitespace-nowrap text-sky-200 tabular-nums">{fmtK(profile.gems)}</span>
        <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded bg-green-500/80 text-xs leading-none font-black text-white">+</span>
      </button>
    </div>
  );
}

// Fixed bottom tab bar (mobile-first navigation): the five main areas are
// always one thumb-tap away; secondary screens keep their back headers.
function BottomNav({ screen, go, missionsBadge }: { screen: Screen; go: (s: Screen) => void; missionsBadge: number }) {
  const tab = (id: Screen, label: string, icon: React.ReactNode, badge = 0) => {
    const active = screen === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => go(id)}
        aria-label={label}
        aria-current={active ? "page" : undefined}
        className={`gg-nav-tab relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-2 ${active ? "gg-nav-tab-active" : ""}`}
        style={{ color: active ? "var(--gold)" : "var(--dim)" }}
      >
        {icon}
        <span className="max-w-full text-[10.5px] leading-tight font-black tracking-tight whitespace-nowrap">{label}</span>
        {badge > 0 && (
          <span className="absolute top-0.5 right-1/2 flex h-4.5 min-w-4.5 translate-x-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-black text-white">
            {badge}
          </span>
        )}
      </button>
    );
  };
  return (
    <nav
      aria-label={tr("Navegação principal")}
      className="gg-bottom-nav pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)]"
      style={{ background: "#0d061a" }}
    >
      <div className="mx-auto flex w-full max-w-3xl px-2">
        {tab("lobby", tr("Início"), <Home size={22} />)}
        {tab("shop", tr("Loja"), <ShoppingCart size={22} />)}
        {tab("recarga", tr("Recarga"), <Wallet size={22} />)}
        {tab("passe", tr("Passe"), <Crown size={22} />)}
        {tab("missions", tr("Missões"), <Target size={22} />, missionsBadge)}
      </div>
    </nav>
  );
}

// ------------------------------------------------------ Loja Premium --
// Versão 2.91: VIP GG, Pacote Iniciante e Baú GG no topo da Loja.
// Preços/benefícios/chances vêm do servidor (Admin edita); dinheiro
// real segue o fluxo de pedidos existente (InfinitePay/manual) e
// nada é creditado antes da confirmação do pagamento.
type PremiumView = "vip" | "starter" | "chest";

function PremiumShopSection({ state, toast }: { state: GameState; toast: (m: string) => void }) {
  const { profile } = state;
  const queryClient = useQueryClient();
  const [view, setView] = useState<PremiumView | null>(null);
  const [order, setOrder] = useState<{ orderId: number; payLink: string; amountCents: number } | null>(null);
  const [opening, setOpening] = useState(false);
  const [prize, setPrize] = useState<{ prizeLabel: string; amount: number; converted: boolean; prizeKind: string; fragment?: FragmentAward | null } | null>(null);
  // v4.9 (auditoria): timer de abertura com cleanup (ver openChest).
  const chestTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(chestTimerRef.current), []);
  const q = useQuery({
    queryKey: ["premium-shop", profile.id],
    queryFn: () => api.getPremiumShop({ profileId: profile.id }),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["premium-shop", profile.id] });
    void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });
  };
  const fail = (e: unknown) => toast(e instanceof Error ? tr(e.message) : tr("Algo deu errado. Tente de novo."));
  const buyVip = useMutation({
    mutationFn: () => api.buyVipWithGems({ profileId: profile.id }),
    onSuccess: () => { toast(tr("VIP GG ativo! Aproveite os benefícios.")); refresh(); },
    onError: fail,
  });
  const claimDaily = useMutation({
    mutationFn: () => api.claimVipDaily({ profileId: profile.id }),
    onSuccess: (r) => { toast(tr("VIP GG: +{n} diamantes de hoje!", { n: fmt(r.amount) })); refresh(); },
    onError: fail,
  });
  const buyChest = useMutation({
    mutationFn: () => api.buyChest({ profileId: profile.id }),
    onSuccess: () => { toast(tr("Baú GG guardado! Abra quando quiser.")); refresh(); },
    onError: fail,
  });
  const openChest = useMutation({
    mutationFn: () => api.openChest({ profileId: profile.id }),
    onSuccess: (r) => {
      setOpening(true);
      setPrize(null);
      // saldo/contagem atualizam já; a revelação é só a animação —
      // fechar o modal no meio não perde o prêmio nem o refresh.
      refresh();
      window.clearTimeout(chestTimerRef.current);
      chestTimerRef.current = window.setTimeout(() => { setOpening(false); setPrize(r); refresh(); }, 1100);
    },
    onError: fail,
  });
  const createOrder = useMutation({
    mutationFn: (packId: string) => api.createPurchaseOrder({ profileId: profile.id, packId }),
    onSuccess: (r) => {
      setOrder({ orderId: r.orderId, payLink: r.payLink, amountCents: r.amountCents });
      toast(tr("Pedido #{id} criado — aguardando pagamento.", { id: r.orderId }));
    },
    onError: fail,
  });
  const checkOrder = useMutation({
    mutationFn: (orderId: number) => api.checkOrderPayment({ profileId: profile.id, orderId }),
    onSuccess: (r) => { toast(tr(r.message)); if (r.credited) { setOrder(null); refresh(); } },
    onError: fail,
  });

  const data = q.data;
  if (!data) {
    // v3.0 (auditoria M6): a seção não some mais — carregando reserva o
    // espaço e erro ganha "Tentar de novo".
    return (
      <section className="mt-4" aria-label={tr("Loja Premium")}>
        <h2 className="flex items-center gap-2 text-base font-black">
          <Crown size={18} className="text-[var(--gold)]" aria-hidden /> {tr("Loja Premium")}
        </h2>
        {q.isError ? (
          <QueryErrorState message={tr("Não foi possível carregar a Loja Premium.")} onRetry={() => void q.refetch()} retrying={q.isFetching} />
        ) : (
          <div className="gg-panel mt-2 flex min-h-[104px] items-center justify-center p-5 text-center" role="status">
            <p className="text-sm font-bold text-[var(--dim)]">{tr("Carregando a Loja Premium…")}</p>
          </div>
        )}
      </section>
    );
  }
  const { config } = data;
  const vipDaysLeft = data.vipActive ? Math.max(1, Math.ceil((data.vipUntil - Date.now()) / 86400000)) : 0;
  const starterItem = getShopItems().find((i) => i.id === config.starter.itemId);
  const prizeText = (p: (typeof config.chest.prizes)[number]) =>
    p.kind === "coins"
      ? tr("{n} moedas", { n: fmt(p.amount) })
      : p.kind === "gems"
        ? tr("{n} diamantes", { n: fmt(p.amount) })
        : p.kind === "fragment"
          ? tr(p.amount === 1 ? "{n} fragmento de taco" : "{n} fragmentos de taco", { n: fmt(p.amount) })
          : p.kind === "item-raro"
            ? tr("Item raro")
          : p.kind === "item-epico"
            ? tr("Item épico")
            : tr("Item lendário");

  const orderBox = order && (
    <div className="mt-3 rounded-xl border border-[rgba(245,197,66,0.5)] bg-[rgba(245,197,66,0.10)] p-3">
      <p className="text-sm font-black">{tr("Pedido #{id} — {price}: aguardando pagamento.", { id: order.orderId, price: fmtBrl(order.amountCents) })}</p>
      <p className="mt-1 text-xs font-semibold text-[var(--dim)]">{tr("Pague no link e depois toque em Já paguei — verificar. A entrega é automática quando o pagamento confirma.")}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {order.payLink ? (
          <a href={order.payLink} target="_blank" rel="noreferrer" className="gg-btn-gold flex items-center gap-1.5 px-3 py-2 text-sm">
            <ExternalLink size={15} aria-hidden /> {tr("Pagar agora")}
          </a>
        ) : null}
        <button type="button" className="gg-btn-primary px-3 py-2 text-sm" disabled={checkOrder.isPending} onClick={() => checkOrder.mutate(order.orderId)}>
          {tr("Já paguei — verificar")}
        </button>
      </div>
    </div>
  );

  return (
    <section className="mt-4" aria-label={tr("Loja Premium")}>
      <h2 className="flex items-center gap-2 text-base font-black">
        <Crown size={18} className="text-[var(--gold)]" aria-hidden /> {tr("Loja Premium")}
      </h2>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <button type="button" onClick={() => { setView("vip"); setOrder(null); }} className="min-w-0 rounded-2xl border border-[rgba(245,197,66,0.55)] bg-[linear-gradient(160deg,rgba(245,197,66,0.20),rgba(124,58,237,0.25))] p-2.5 text-left">
          <Crown size={20} className="text-[var(--gold)]" aria-hidden />
          <p className="mt-1 text-[12px] leading-tight font-black">VIP GG</p>
          <p className="text-[11px] leading-snug font-semibold text-[var(--dim)]">
            {data.vipActive
              ? tr("Ativo — {n} dias restantes", { n: vipDaysLeft })
              : tr("{n} diamantes por dia e muito mais", { n: fmt(config.vip.dailyGems) })}
          </p>
          <p className="mt-1.5 flex flex-col text-sm leading-tight font-black whitespace-nowrap text-[var(--gold)]"><span>{fmtBrl(config.vip.priceCents)}</span><span className="text-[11px] text-[var(--dim)]">/ {config.vip.days} {tr("dias")}</span></p>
        </button>
        {data.starterAvailable ? (
          <button type="button" onClick={() => { setView("starter"); setOrder(null); }} className="min-w-0 rounded-2xl border border-[rgba(34,211,238,0.55)] bg-[linear-gradient(160deg,rgba(34,211,238,0.18),rgba(124,58,237,0.25))] p-2.5 text-left">
            <Gift size={20} className="text-cyan-300" aria-hidden />
            <p className="mt-1 text-[12px] leading-tight font-black">{tr("Pacote Iniciante")}</p>
            <p className="text-[11px] leading-snug font-semibold text-[var(--dim)]">{tr("Oferta única da primeira compra")}</p>
            {/* v3.1: preços empilhados — lado a lado o "R$ 4,99"
                vazava por cima do cartão do Baú com fonte maior */}
            <p className="mt-1.5 flex flex-col text-sm leading-tight font-black whitespace-nowrap text-cyan-200">
              {config.starter.compareCents > config.starter.priceCents && (
                <span className="text-[11px] text-[var(--dim)] line-through">{fmtBrl(config.starter.compareCents)}</span>
              )}
              <span>{fmtBrl(config.starter.priceCents)}</span>
            </p>
          </button>
        ) : (
          <div className="min-w-0 rounded-2xl border border-[var(--border)] bg-black/25 p-2.5 opacity-60">
            <Gift size={20} className="text-[var(--dim)]" aria-hidden />
            <p className="mt-1 text-[12px] leading-tight font-black">{tr("Pacote Iniciante")}</p>
            <p className="text-[11px] leading-snug font-semibold text-[var(--dim)]">{tr("Oferta única já aproveitada")}</p>
          </div>
        )}
        {/* v4.9: reabrir NÃO apaga o prêmio já revelado — ele só é
            substituído ao abrir outro baú (openChest). */}
        <button type="button" onClick={() => setView("chest")} className="min-w-0 rounded-2xl border border-[rgba(168,85,247,0.6)] bg-[linear-gradient(160deg,rgba(168,85,247,0.25),rgba(37,99,235,0.20))] p-2.5 text-left">
          <Package size={20} className="text-purple-300" aria-hidden />
          <p className="mt-1 text-sm font-black">{tr("Baú GG")}</p>
          <p className="text-[11px] leading-snug font-semibold text-[var(--dim)]">
            {data.chestCount > 0 ? tr("{n} guardado(s) — toque para abrir", { n: fmt(data.chestCount) }) : tr("Moedas, diamantes e itens raros")}
          </p>
          <p className="mt-1.5 flex items-center gap-1 text-sm font-black text-sky-200"><Gem size={14} className="text-sky-300" aria-hidden /> {fmt(config.chest.gemsPrice)}</p>
        </button>
      </div>

      {view === "vip" && (
        <Modal title="VIP GG" onClose={() => setView(null)}>
          <div className="flex flex-col items-center text-center">
            <Crown size={54} className="text-[var(--gold)]" aria-hidden />
            <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
              {data.vipActive
                ? tr("Seu VIP está ativo por mais {n} dias. Renovar estende o prazo sem perder dias.", { n: vipDaysLeft })
                : tr("Benefícios por {n} dias, sem cobrança automática: você renova quando quiser.", { n: config.vip.days })}
            </p>
          </div>
          <ul className="mt-3 space-y-1.5 text-sm font-semibold">
            <li className="flex items-center gap-2"><Gem size={16} className="shrink-0 text-sky-300" aria-hidden /> {tr("{n} diamantes todo dia ao entrar", { n: fmt(config.vip.dailyGems) })}</li>
            <li className="flex items-center gap-2"><Coins size={16} className="shrink-0 text-[var(--gold)]" aria-hidden /> {tr("+{n}% de moedas nas vitórias", { n: config.vip.winBonusPct })}</li>
            <li className="flex items-center gap-2"><Gift size={16} className="shrink-0 text-purple-300" aria-hidden /> {tr("{n} rodada(s) extra(s) da roleta todo dia", { n: config.vip.extraSpins })}</li>
            <li className="flex items-center gap-2"><Crown size={16} className="shrink-0 text-[var(--gold)]" aria-hidden /> {tr("Moldura VIP GG exclusiva e selo VIP no nome")}</li>
          </ul>
          {data.vipDailyAvailable && (
            <button type="button" className="gg-btn-gold mt-3 w-full px-3 py-2.5 text-sm" disabled={claimDaily.isPending} onClick={() => claimDaily.mutate()}>
              {tr("Coletar {n} diamantes de hoje", { n: fmt(config.vip.dailyGems) })}
            </button>
          )}
          <div className="mt-3 grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
            <button type="button" className="gg-btn-gold flex items-center justify-center gap-1.5 px-3 py-2.5 text-sm" disabled={createOrder.isPending} onClick={() => createOrder.mutate("vip-gg")}>
              <Banknote size={16} aria-hidden /> {data.vipActive ? tr("Renovar") : tr("Assinar")} — {fmtBrl(config.vip.priceCents)}
            </button>
            <button type="button" className="flex items-center justify-center gap-1.5 rounded-xl border border-sky-300/60 bg-sky-500/25 px-3 py-2.5 text-sm font-black text-sky-100 disabled:opacity-45" disabled={buyVip.isPending || profile.gems < config.vip.gemsPrice} onClick={() => buyVip.mutate()}>
              <Gem size={16} className="text-sky-300" aria-hidden /> {fmt(config.vip.gemsPrice)} {tr("diamantes")}
            </button>
          </div>
          <p className="mt-2 text-center text-[11px] font-semibold text-[var(--dim)]">{tr("Compra única de {n} dias — sem renovação automática, sem cobrança escondida.", { n: config.vip.days })}</p>
          {orderBox}
        </Modal>
      )}

      {view === "starter" && (
        <Modal title={tr("Pacote Iniciante")} onClose={() => setView(null)}>
          <div className="flex flex-col items-center text-center">
            <Gift size={54} className="text-cyan-300" aria-hidden />
            <p className="mt-1 text-sm font-semibold text-[var(--dim)]">{tr("Oferta única: só aparece até a sua primeira compra. Depois some para sempre.")}</p>
          </div>
          <ul className="mt-3 space-y-1.5 text-sm font-semibold">
            <li className="flex items-center gap-2"><Coins size={16} className="shrink-0 text-[var(--gold)]" aria-hidden /> {tr("{n} moedas", { n: fmt(config.starter.coins) })}</li>
            <li className="flex items-center gap-2"><Gem size={16} className="shrink-0 text-sky-300" aria-hidden /> {tr("{n} diamantes", { n: fmt(config.starter.gems) })}</li>
            <li className="flex items-center gap-2"><Sparkles size={16} className="shrink-0 text-purple-300" aria-hidden /> {starterItem ? itemName(starterItem) : config.starter.itemId}</li>
          </ul>
          <button type="button" className="gg-btn-gold mt-3 flex w-full items-center justify-center gap-2 px-3 py-3 text-base" disabled={createOrder.isPending} onClick={() => createOrder.mutate("pacote-iniciante")}>
            {config.starter.compareCents > config.starter.priceCents && (
              <span className="text-sm text-black/50 line-through">{fmtBrl(config.starter.compareCents)}</span>
            )}
            {tr("Comprar por {price}", { price: fmtBrl(config.starter.priceCents) })}
          </button>
          {orderBox}
        </Modal>
      )}

      {view === "chest" && (
        <Modal title={tr("Baú GG")} onClose={() => setView(null)}>
          <div className="flex flex-col items-center text-center">
            <div className={opening ? "animate-bounce" : prize ? "gg-pop" : ""}>
              <Package size={72} className={prize ? "text-[var(--gold)]" : "text-purple-300"} aria-hidden />
            </div>
            {opening ? (
              <p className="mt-2 text-sm font-black">{tr("Abrindo o baú…")}</p>
            ) : prize ? (
              <div className="mt-2">
                <p className="text-xs font-black tracking-wide text-[var(--dim)] uppercase">{tr("Você ganhou")}</p>
                <p className="text-xl font-black text-[var(--gold)]">{tr(prize.prizeLabel)}</p>
                {prize.fragment && <FragmentAwardCard award={prize.fragment} />}
                {prize.converted && !prize.fragment && (
                  <p className="mt-1 text-xs font-semibold text-[var(--dim)]">
                    {tr("Item repetido convertido em {n} {unit}.", { n: fmt(prize.amount), unit: prize.prizeKind === "item-lendario" ? tr("diamantes") : tr("moedas") })}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-2 text-sm font-semibold text-[var(--dim)]">
                {data.chestCount > 0
                  ? tr("Você tem {n} baú(s) guardado(s).", { n: fmt(data.chestCount) })
                  : tr("Compre um baú com diamantes e abra na hora ou guarde para depois.")}
              </p>
            )}
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
            <button type="button" className="flex items-center justify-center gap-1.5 rounded-xl border border-sky-300/60 bg-sky-500/25 px-3 py-2.5 text-sm font-black text-sky-100 disabled:opacity-45" disabled={buyChest.isPending || profile.gems < config.chest.gemsPrice} onClick={() => buyChest.mutate()}>
              <Gem size={16} className="text-sky-300" aria-hidden /> {tr("Comprar")} — {fmt(config.chest.gemsPrice)}
            </button>
            <button type="button" className="gg-btn-gold px-3 py-2.5 text-sm disabled:opacity-45" disabled={openChest.isPending || opening || data.chestCount <= 0} onClick={() => openChest.mutate()}>
              {tr("Abrir baú")} ({fmt(data.chestCount)})
            </button>
          </div>
          <h3 className="mt-4 text-sm font-black">{tr("Chances de cada prêmio")}</h3>
          <ul className="mt-1.5 space-y-1 text-sm font-semibold">
            {config.chest.prizes.map((p, i) => (
              <li key={i} className="flex items-center justify-between gap-3 rounded-lg bg-black/25 px-2.5 py-1.5">
                <span className="min-w-0">{prizeText(p)}</span>
                <span className="shrink-0 font-black text-[var(--gold)] tabular-nums">{p.chance}%</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] font-semibold text-[var(--dim)]">{tr("Item repetido vira moedas ou diamantes automaticamente. O sorteio é feito no servidor.")}</p>
          {data.history.length > 0 && (
            <>
              <h3 className="mt-4 text-sm font-black">{tr("Últimas aberturas")}</h3>
              <ul className="mt-1.5 space-y-1 text-xs font-semibold text-[var(--dim)]">
                {data.history.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0">{tr(h.prizeLabel)}{h.converted ? ` (${tr("convertido")})` : ""}</span>
                    <span className="shrink-0 tabular-nums">{new Date(h.createdAt).toLocaleDateString(getLocale())}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Modal>
      )}
    </section>
  );
}


// ------------------------------------------------------- Loja: Frases --
// Versão 2.93: frases do chat rápido da partida à venda na loja. As 5
// clássicas são grátis; as outras custam moedas ou diamantes, entram
// no inventário e cada jogador equipa NO MÁXIMO 5 (o servidor valida
// compra, posse e limite — aqui é só a vitrine).
type QuickPhraseData = ApiResponse<typeof api, "getQuickPhrases">["phrases"][number];

function PhrasesShopSection({
  state,
  toast,
  currency,
}: {
  state: GameState;
  toast: (m: string) => void;
  currency: "coins" | "gems";
}) {
  const { profile } = state;
  const queryClient = useQueryClient();
  const phrasesQ = useQuery({
    queryKey: ["quick-phrases", profile.id],
    queryFn: () => api.getQuickPhrases({ profileId: profile.id }),
  });
  const data = phrasesQ.data;
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["quick-phrases", profile.id] });
    void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });
  };
  const buy = useMutation({
    mutationFn: async (phrase: QuickPhraseData) => api.buyQuickPhrase({ profileId: profile.id, phraseId: phrase.id }),
    onSuccess: (_r, phrase) => {
      toast(tr("Frase comprada: {text}", { text: tr(phrase.text) }));
      invalidate();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro na compra.")),
  });
  const setEquipped = useMutation({
    mutationFn: async (phraseIds: string[]) => api.setEquippedPhrases({ profileId: profile.id, phraseIds }),
    onSuccess: () => invalidate(),
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao equipar.")),
  });

  if (!data) {
    if (phrasesQ.isError) {
      return <QueryErrorState message={tr("Não foi possível carregar as frases.")} onRetry={() => void phrasesQ.refetch()} retrying={phrasesQ.isFetching} />;
    }
    return (
      <div className="gg-panel mt-4 p-5 text-center" role="status">
        <p className="font-black">{tr("Frases rápidas")}</p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">{tr("Carregando as frases…")}</p>
      </div>
    );
  }
  const owned = new Set(data.ownedIds);
  const equipped = data.equippedIds;
  const byId = new Map(data.phrases.map((ph) => [ph.id, ph]));
  const RARITY_ORDER: Record<Rarity, number> = { comum: 0, raro: 1, epico: 2, lendario: 3 };
  // grátis aparece nas duas partes; paga, só na parte da moeda dela
  const visible = data.phrases
    .filter((ph) => ph.free || ph.currency === currency)
    .sort((a, b) =>
      Number(b.free) - Number(a.free) ||
      RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity] ||
      a.price - b.price,
    );

  const toggleEquip = (phrase: QuickPhraseData) => {
    if (equipped.includes(phrase.id)) {
      if (equipped.length <= 1) {
        toast(tr("Deixe pelo menos uma frase equipada."));
        return;
      }
      setEquipped.mutate(equipped.filter((id) => id !== phrase.id));
      return;
    }
    if (equipped.length >= data.maxEquipped) {
      toast(tr("Você já tem {n} frases equipadas. Desequipe uma para trocar.", { n: data.maxEquipped }));
      return;
    }
    setEquipped.mutate([...equipped, phrase.id]);
  };

  return (
    <section aria-label={tr("Frases rápidas da loja")}>
      <div className="mt-3 rounded-xl border border-[rgba(245,197,66,0.45)] bg-[rgba(245,197,66,0.10)] px-3 py-2">
        <p className="text-[11px] leading-snug font-semibold text-[var(--gold)]">
          {tr("Frases para mandar ao adversário durante a partida online. Equipe até {n} — as equipadas são as que aparecem no botão de chat da mesa.", { n: data.maxEquipped })}
        </p>
        <p className="mt-1.5 text-[10px] font-black tracking-wide text-[var(--dim)] uppercase">
          {tr("Equipadas ({a}/{b})", { a: equipped.length, b: data.maxEquipped })}
        </p>
        <div className="mt-1 flex flex-wrap gap-1">
          {equipped.map((id) => (
            <span key={id} className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--gold)] bg-black/35 px-2 py-0.5 text-[11px] font-black text-white">
              <MessageCircle size={12} className="shrink-0 text-[var(--gold)]" aria-hidden />
              <span className="min-w-0 break-words">{tr(byId.get(id)?.text ?? id)}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-2 items-stretch gap-2">
        {visible.map((phrase) => {
          const has = phrase.free || owned.has(phrase.id);
          const isEquipped = equipped.includes(phrase.id);
          return (
            <div
              key={phrase.id}
              className="gg-panel flex h-full flex-col overflow-hidden"
              style={isEquipped ? { borderColor: "var(--gold)" } : undefined}
            >
              <div
                className="flex flex-1 items-start gap-1.5 px-2 pt-2 pb-1.5"
                style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}
              >
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-black italic"
                  style={{ background: "rgba(5,2,12,0.72)", color: RARITY_COLORS[phrase.rarity], border: `2px solid ${RARITY_COLORS[phrase.rarity]}` }}
                  aria-label={`Rank ${RANK_FOR_RARITY[phrase.rarity]}`}
                >
                  {RANK_FOR_RARITY[phrase.rarity]}
                </span>
                <span className="min-w-0 flex-1 rounded-xl rounded-bl-sm border border-[rgba(168,85,247,0.55)] bg-[rgba(30,16,56,0.92)] px-1 py-1.5 text-center text-[11px] leading-snug font-black text-white shadow-[0_6px_18px_rgba(0,0,0,0.45)] [overflow-wrap:normal] [word-break:normal]">
                  {tr(phrase.text)}
                </span>
              </div>
              <div className="flex flex-col gap-1.5 p-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase"
                    style={{ color: RARITY_COLORS[phrase.rarity], border: `1px solid ${RARITY_COLORS[phrase.rarity]}` }}
                  >
                    {tr(RARITY_LABELS[phrase.rarity])}
                  </span>
                  <span className="ml-auto text-right text-[10px] leading-tight font-black break-words">
                    {isEquipped ? (
                      <span className="text-green-400">{tr("Equipada")}</span>
                    ) : has ? (
                      <span className="text-sky-300">{phrase.free ? tr("Grátis") : tr("No seu inventário")}</span>
                    ) : (
                      <span className="text-[var(--dim)]">{tr("À venda na loja")}</span>
                    )}
                  </span>
                </div>
                {has ? (
                  <button
                    type="button"
                    className={(isEquipped ? "gg-btn-ghost" : "gg-btn-primary") + " min-h-11 w-full px-2 py-2.5 text-[13px]"}
                    onClick={() => toggleEquip(phrase)}
                    disabled={setEquipped.isPending}
                    aria-pressed={isEquipped}
                  >
                    {isEquipped ? tr("Desequipar") : tr("Equipar frase")}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="gg-btn-gold flex min-h-11 w-full items-center justify-center gap-1 px-2 py-2.5 text-[13px]"
                    onClick={() => buy.mutate(phrase)}
                    disabled={buy.isPending}
                  >
                    {phrase.currency === "gems" ? <Gem size={15} aria-hidden /> : <Coins size={15} aria-hidden />}
                    {tr("Comprar por {n}", { n: fmt(phrase.price) })}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {visible.length === 0 && (
        <div className="gg-panel mt-4 p-5 text-center">
          <p className="font-black">{tr("Nenhuma frase nesta parte ainda")}</p>
          <p className="mt-1 text-sm font-semibold text-[var(--dim)]">{tr("Troque entre Moedas e Diamantes para ver as outras frases.")}</p>
        </div>
      )}
    </section>
  );
}

function ShopScreen({ state, back, toast, goAds, goPass, goRecharge, goFragments }: { state: GameState; back: () => void; toast: (m: string) => void; goAds: () => void; goPass: () => void; goRecharge: () => void; goFragments: () => void }) {
  const { profile } = state;
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<ShopItem["category"] | "frases">("tacos");
  // Versão 2.35: the shop is split in two parts — everything priced in
  // MOEDAS in one, everything priced in DIAMANTES in the other — and
  // inside each part items always run from the most common to the best
  // (rarity first, then price), so the ladder is readable at a glance.
  const [currency, setCurrency] = useState<"coins" | "gems">("coins");
  const [selected, setSelected] = useState<ShopItem | null>(null);
  // Versão 2.23: rarity filter + "Meu inventário" view — with 40+
  // items in the catalog, finding one cue by rarity or seeing only
  // what you own (to equip it) took a full scroll of the tab.
  const [filter, setFilter] = useState<"todas" | "meus" | Rarity>("todas");
  const owned = new Set(state.ownedItems);
  // temporary prize items (Ranking Global podium): owned, but with an
  // expiry the card must show so the player is never surprised
  const tempById = new Map(state.tempItems.map((t) => [t.itemId, t.expiresAt]));
  const tempDaysLeft = (itemId: string) => {
    const exp = tempById.get(itemId);
    return exp ? Math.max(1, Math.ceil((exp - Date.now()) / 86400000)) : 0;
  };
  const isEquippedFor = (item: ShopItem) =>
    item.category === "avatares"
      ? profile.avatar === item.avatarKey
      : item.category === "fotos"
        ? profile.avatar === item.avatarKey
        : item.category === "mesas"
        ? profile.equippedTable === item.id
        : item.category === "efeitos"
          ? profile.equippedEffect === item.id
          : item.category === "molduras"
            ? profile.equippedFrame === item.id
            : item.category === "bolas"
              ? profile.equippedBalls === item.id
              : profile.equippedCue === item.id;

  const buy = useMutation({
    mutationFn: async (item: ShopItem) => api.buyItem({ profileId: profile.id, itemId: item.id }),
    onSuccess: (_r, item) => {
      toast(tr("{name} comprado!", { name: itemName(item) }));
      void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro na compra.")),
  });
  const equip = useMutation({
    mutationFn: async (item: ShopItem) => api.equipItem({ profileId: profile.id, itemId: item.id }),
    onSuccess: (_r, item) => {
      toast(tr("{name} equipado!", { name: itemName(item) }));
      void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao equipar.")),
  });
  const fragmentsQ = useQuery({
    queryKey: ["fragments", profile.id],
    queryFn: () => api.getFragments({ profileId: profile.id }),
  });
  const fragmentByCue = new Map((fragmentsQ.data?.cues ?? []).map((c) => [c.cueId, c]));

  const RARITY_ORDER: Record<Rarity, number> = { comum: 0, raro: 1, epico: 2, lendario: 3 };
  const inCurrency = (i: ShopItem) => (currency === "gems" ? i.currency === "gems" : i.currency !== "gems");
  // Fotos do jogo (Versão 2.59): travadas, sem preço — não pertencem a
  // nenhuma das duas partes (Moedas/Diamantes), então a aba Fotos
  // ignora o filtro de moeda e mostra as 3 sempre.
  // Evento de Natal (Versão 2.72): fora da janela do evento os itens
  // temáticos saem da loja — quem já comprou/ganhou continua vendo
  // (e equipando) no inventário.
  const christmasActive = state.christmas.active && state.christmas.theme === "natal";
  // v3.0 Carnaval: mesmo tratamento do Natal — fora da janela do
  // evento de Carnaval o item sai da loja (quem já comprou continua
  // vendo e equipando); o servidor também recusa a compra fora.
  const carnivalActive = state.christmas.active && state.christmas.theme === "carnaval";
  const visibleItem = (i: ShopItem) =>
    (!i.christmas || christmasActive || owned.has(i.id)) &&
    (!i.carnival || carnivalActive || owned.has(i.id));
  const FOTO_ORDER = ["foto-campeao-gg", "foto-vice-campeao-gg", "foto-3-lugar-gg", "foto-veterano-gg", "foto-mestre-gg", "foto-lenda-gg", "foto-moderador-gg", "foto-dono-gg"];
  const tabItems = getShopItems()
    .filter((i) => visibleItem(i) && i.category === tab && (tab === "fotos" || i.fragmentOnly ? true : inCurrency(i)))
    .sort((a, b) =>
      tab === "fotos"
        ? FOTO_ORDER.indexOf(a.id) - FOTO_ORDER.indexOf(b.id)
        : Number(a.fragmentOnly ?? false) - Number(b.fragmentOnly ?? false) ||
          RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity] ||
          (a.fragmentCost ?? a.price) - (b.fragmentCost ?? b.price),
    );
  const items = tabItems.filter((i) =>
    filter === "todas"
      ? true
      : filter === "meus"
        ? tab === "fotos"
          ? (state.unlockedPhotos ?? []).includes(i.id)
          : owned.has(i.id)
        : i.rarity === filter,
  );
  const tabs: Array<{ id: ShopItem["category"] | "frases"; label: string }> = [
    { id: "tacos", label: tr("Tacos") },
    { id: "peles", label: "Skins" },
    { id: "mesas", label: tr("Mesas") },
    { id: "bolas", label: tr("Bolas") },
    { id: "avatares", label: tr("Avatares") },
    { id: "fotos", label: tr("Fotos") },
    { id: "efeitos", label: tr("Efeitos") },
    { id: "molduras", label: tr("Molduras") },
    { id: "frases", label: tr("Frases") },
  ];
  // Frases rápidas (v2.93): contadores da aba e das partes incluem as
  // frases pagas daquela moeda (as grátis aparecem nas duas partes,
  // fora dos totais para não contar duas vezes).
  const phrasesQ = useQuery({
    queryKey: ["quick-phrases", profile.id],
    queryFn: () => api.getQuickPhrases({ profileId: profile.id }),
  });
  const phraseList = phrasesQ.data?.phrases ?? [];
  const phrasesInCurrency = phraseList.filter((ph) => ph.free || ph.currency === currency).length;
  // Fotos não têm preço: fora dos contadores de moeda. Assim a soma das
  // abas (sem Fotos) bate com o total da parte Moedas/Diamantes.
  const coinsCount =
    getShopItems().filter((i) => visibleItem(i) && i.category !== "fotos" && !i.fragmentOnly && i.currency !== "gems").length +
    phraseList.filter((ph) => !ph.free && ph.currency === "coins").length;
  const gemsCount =
    getShopItems().filter((i) => visibleItem(i) && i.category !== "fotos" && !i.fragmentOnly && i.currency === "gems").length +
    phraseList.filter((ph) => !ph.free && ph.currency === "gems").length;

  // v6.1 — brilho leve na grade (pedido do Tiago): halo + partículas
  // discretas em CSS puro sobre a foto pré-gerada, na cor do item
  // (cueGlow/habilidade/efeito/feltro) com intensidade por raridade.
  // Zero WebGL, zero rotação: a identidade nunca troca e a rolagem
  // continua só imagem. O 3D vivo girando segue no detalhe.
  const glowVars = (item: ShopItem) =>
    ({
      "--gg-glow": item.cueGlow ?? item.ability?.color ?? item.fxColor ?? item.felt ?? RARITY_COLORS[item.rarity],
    }) as React.CSSProperties;

  const preview = (item: ShopItem) => {
    // ONLY the cues in the Tacos tab spin: they use the live rotating 3D
    // preview exactly like the Taco Clássico. Skins do NOT spin (owner
    // correction, Versão 2.11): they show their static art again, like
    // before — a skin without art falls back to a STATIC 3D still.
    // All card previews are LAZY (Versão 2.31): a grid full of live
    // WebGL contexts made phones drop contexts and show blank/broken
    // cue images — previews now mount only near the viewport, and a
    // lost context degrades to a styled still, never a white box.
    // Moldura padrão de TODOS os cards da loja (Versão 2.51): o mesmo
    // fundo em gradiente em volta de qualquer arte — 3D girando, imagem
    // estática, bolas, avatar ou efeito — e o selo de rank no canto
    // (ver rankOf no catálogo). Antes cada tipo tinha um fundo diferente
    // (o 3D era transparente sobre o painel, a imagem tinha gradiente,
    // o avatar/efeito não tinha fundo) e o selo só aparecia nas skins.
    if (item.category === "tacos")
      return (
        <div className={`gg-preview-stage gg-stage-glow gg-glow-${item.rarity} flex h-[185px] w-full items-center justify-center`} style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)", ...glowVars(item) }}>
          <ItemPreviewLazy item={item} height={185} />
        </div>
      );
    // avatars render at the SAME badge size as every other avatar —
    // before, the dragon sphere's raw image filled the whole card
    // (owner: "a foto da esfera tá muito grande no inventário")
    if (item.category === "avatares" && item.avatarKey) {
      return (
        <div className={`gg-preview-stage gg-stage-glow gg-glow-${item.rarity} flex h-[185px] w-full items-center justify-center`} style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)", ...glowVars(item) }}>
          <AvatarBadge avatarKey={item.avatarKey} size={96} />
        </div>
      );
    }
    // mesas SEMPRE no preview 3D girando, como as outras mesas: a Mesa
    // Preta Premium tinha imagem estática e era a única que não girava
    if (item.category === "mesas")
      return (
        <div className={`gg-preview-stage gg-stage-glow gg-glow-${item.rarity} flex h-[185px] w-full items-center justify-center`} style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)", ...glowVars(item) }}>
          <ItemPreviewLazy item={item} height={185} />
        </div>
      );
    const img = ITEM_IMAGES[item.id];
    // Fotos do jogo (Versão 2.59b): a imagem é quadrada 1600×1600 e a
    // escrita ("Campeão do GG") fica na faixa de baixo — num quadro
    // baixo e largo (h-[140px]) ela encolhia para 140px e a escrita
    // ficava minúscula, parecendo cortada. Quadro QUADRADO = a foto
    // inteira, grande, com a escrita completa e legível.
    if (item.category === "fotos" && img)
      return (
        <div
          className={`gg-preview-stage gg-stage-glow gg-glow-${item.rarity} flex aspect-square w-full items-center justify-center`}
          style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)", ...glowVars(item) }}
        >
          <img src={img} alt={tr("Arte de {name}", { name: itemName(item) })} className="h-full w-full object-contain" loading="lazy" />
        </div>
      );
    if (item.category === "peles" && !img)
      return (
        <div className={`gg-preview-stage gg-stage-glow gg-glow-${item.rarity} flex h-[185px] w-full items-center justify-center`} style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)", ...glowVars(item) }}>
          <ItemPreviewLazy item={item} height={185} spin={false} />
        </div>
      );
    if (img) {
      const isSkin = item.category === "peles";
      return (
        // object-contain: a arte inteira aparece (object-cover cortava as
        // pontas). Skins têm a mesma altura das skins sem arte (170px) e a
        // borda da arte estática esmaece no fundo do card — sem emenda preta.
        <div
          className={`gg-preview-stage gg-stage-glow gg-glow-${item.rarity} flex h-[185px] w-full items-center justify-center`}
          style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)", ...glowVars(item) }}
        >
          <img
            src={img}
            alt={tr("Arte de {name}", { name: itemName(item) })}
            className={`h-full w-full ${item.id === "skin-gelo-eterno" || item.id === "skin-rena-noel" ? "object-cover" : "object-contain"}`}
            style={isSkin ? { maskImage: "radial-gradient(ellipse 72% 92% at 50% 50%, black 62%, transparent 98%)", WebkitMaskImage: "radial-gradient(ellipse 72% 92% at 50% 50%, black 62%, transparent 98%)", ...(item.id === "skin-ocean-soul" ? { filter: "hue-rotate(-24deg) saturate(1.25)" } : {}) } : undefined}
            loading="lazy"
          />
        </div>
      );
    }
    if (item.category === "bolas") {
      // o triângulo tem 6 bolas de altura: o container precisa caber o
      // conteúdo inteiro (6*27+28 = 190px) — com 140px as bolas 11–15
      // invadiam o nome do item (bug reportado pelo dono)
      return (
        <div className={`gg-preview-stage gg-stage-glow gg-glow-${item.rarity} flex h-[185px] items-center justify-center overflow-hidden`} style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)", ...glowVars(item) }}>
          <BallSetDots item={item} height={185} />
        </div>
      );
    }
    if (item.category === "efeitos") {
      // preview do efeito = a bola branca com o rastro atrás dela, na
      // forma do efeito (chama, floco, neve, raio, estrela, diamante);
      // "Sem Efeito" mostra o caminho vazio com selo de desligado
      return (
        <div className={`gg-preview-stage gg-stage-glow gg-glow-${item.rarity} flex h-[185px] w-full items-center justify-center overflow-hidden`} style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)", ...glowVars(item) }}>
          <FxTrailPreview item={item} height={185} />
        </div>
      );
    }
    return (
      <div className={`gg-preview-stage gg-stage-glow gg-glow-${item.rarity} flex h-[185px] w-full items-center justify-center`} style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)", ...glowVars(item) }}>
        <AvatarBadge avatarKey={profile.avatar} size={96} frame={item.frameCss ?? "transparent"} frameArt={item.frameArt} crown={item.crown ?? false} christmas={item.christmas ?? false} photoUrl={profile.photoUrl} />
      </div>
    );
  };

  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <ScreenHeader title={tr("Loja")} onBack={back} />
      <WalletRow state={state} goRecharge={goRecharge} />
      <PremiumShopSection state={state} toast={toast} />
      <DailyShowcase state={state} onPick={(item) => { setCurrency(item.currency === "gems" ? "gems" : "coins"); setTab(item.category); setSelected(item); }} />
      {/* currency split (Versão 2.35): two big parts — Moedas and
          Diamantes — and the category tabs below filter inside the
          chosen part. Items always run comum → lendário in each part. */}
      <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label={tr("Parte da loja: moedas ou diamantes")}>
        <button
          type="button"
          aria-pressed={currency === "coins"}
          className={(currency === "coins" ? "gg-btn-gold" : "gg-btn-ghost") + " flex min-w-0 items-center justify-center gap-1.5 px-2 py-2.5 text-[13px] whitespace-nowrap"}
          onClick={() => {
            setCurrency("coins");
            setSelected(null);
          }}
        >
          <Coins size={16} aria-hidden />{tr("Moedas")}<span className="text-[11px] font-black opacity-75 tabular-nums">({coinsCount})</span>
        </button>
        <button
          type="button"
          aria-pressed={currency === "gems"}
          className={
            "flex min-w-0 items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-[13px] font-black whitespace-nowrap " +
            (currency === "gems"
              ? "border-sky-200/70 bg-sky-500/35 text-sky-50 shadow-[0_6px_18px_rgba(14,165,233,0.35)]"
              : "border-[rgba(168,85,247,0.4)] bg-[rgba(30,16,56,0.85)] text-[var(--text)]")
          }
          onClick={() => {
            setCurrency("gems");
            setSelected(null);
          }}
        >
          <Gem size={16} className="text-sky-300" aria-hidden />{tr("Diamantes")}<span className="text-[11px] font-black opacity-75 tabular-nums">({gemsCount})</span>
        </button>
      </div>
      {/* tabs wrap into full rows instead of one scrollable strip:
          every category is visible at once, nothing cut at the right edge */}
      <div className="mt-3 grid grid-cols-3 gap-2" role="tablist" aria-label={tr("Categorias da loja")}>
        {tabs.map((t) => {
          // contador da aba = o que a aba realmente lista na parte atual
          // (moedas/diamantes): antes o botão "Diamantes (18)" contava
          // TODOS os itens em diamantes e parecia o total de tacos, mas
          // a aba Tacos só lista os tacos dessa parte — agora o número
          // da aba bate com a lista. A aba Fotos ignora a parte
          // (fotos travadas não têm preço — Versão 2.59).
          const count =
            t.id === "frases"
              ? phrasesInCurrency
              : getShopItems().filter((i) => visibleItem(i) && i.category === t.id && (t.id === "fotos" || i.fragmentOnly ? true : inCurrency(i))).length;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={(tab === t.id ? "gg-btn-primary" : "gg-btn-ghost") + " flex min-h-11 min-w-0 flex-col items-center justify-center px-0.5 py-2 leading-tight"}
              onClick={() => {
                setTab(t.id);
                setSelected(null);
              }}
            >
              <span className="max-w-full text-[10px] font-black tracking-tight whitespace-nowrap min-[380px]:text-[11px]">{t.label}</span>
              <span className="text-[10px] font-black opacity-75 tabular-nums">({count})</span>
            </button>
          );
        })}
      </div>

      {/* rarity + inventory filter chips (Versão 2.23): "Meu
          inventário" narrows the tab to what the player owns, so
          equipping a cue or skin is two taps from anywhere in the
          shop; the rarity chips group the catalog by tier */}
      {tab !== "frases" && (
      <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label={tr("Filtrar itens por raridade ou inventário")}>
        {(
          [
            { id: "todas", label: tr("Todas") },
            { id: "meus", label: tr("Meu inventário") },
            { id: "comum", label: tr("Comum") },
            { id: "raro", label: tr("Raro") },
            { id: "epico", label: tr("Épico") },
            { id: "lendario", label: tr("Lendário") },
          ] as Array<{ id: "todas" | "meus" | Rarity; label: string }>
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            className={
              "min-h-10 rounded-full border px-3 py-2 text-[11px] font-black " +
              (filter === f.id
                ? "border-[var(--gold)] bg-[rgba(245,197,66,0.16)] text-[var(--gold)]"
                : "border-[var(--border)] bg-black/25 text-[var(--dim)]")
            }
            style={
              filter === f.id && f.id !== "todas" && f.id !== "meus"
                ? { borderColor: RARITY_COLORS[f.id as Rarity], color: RARITY_COLORS[f.id as Rarity], background: `${RARITY_COLORS[f.id as Rarity]}1f` }
                : undefined
            }
            onClick={() => {
              setFilter(f.id);
              setSelected(null);
            }}
          >
            {f.label}
            {f.id === "meus" ? ` (${tab === "fotos" ? tabItems.filter((i) => (state.unlockedPhotos ?? []).includes(i.id)).length : tabItems.filter((i) => owned.has(i.id)).length})` : ""}
          </button>
        ))}
      </div>

      )}
      {currency === "gems" && tab !== "fotos" && tab !== "frases" && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-sky-300/40 bg-sky-500/10 px-3 py-2.5">
          <p className="min-w-0 flex-1 text-xs leading-relaxed font-semibold text-sky-100">{tr("Itens premium pagos com diamantes. Sem diamantes? Troque moedas por diamantes ou compre pacotes de diamantes na Recarga.")}</p>
          <button type="button" className="gg-btn-primary shrink-0 px-3 py-2 text-xs" onClick={goRecharge}>{tr("Ir para a Recarga")}</button>
        </div>
      )}

      {/* Fotos do jogo (Versão 2.59): travadas — não estão à venda,
          escolher uma como foto de perfil é grátis. */}
      {tab === "fotos" && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-[rgba(245,197,66,0.45)] bg-[rgba(245,197,66,0.10)] px-3 py-2.5">
          <p className="min-w-0 flex-1 text-xs leading-relaxed font-semibold text-[var(--gold)]">
            {tr("Fotos de perfil do jogo — não estão à venda. Escolher uma liberada é grátis: toque em")} {tr("Usar como foto")}. {tr("Algumas liberam com vitórias online; outras são exclusivas de moderadores e do dono.")}
          </p>
        </div>
      )}

      {profile.trialCueUntil > Date.now() && (
        <p className="mt-3 rounded-xl border border-[rgba(245,197,66,0.45)] bg-[rgba(245,197,66,0.10)] px-3 py-2 text-xs leading-relaxed font-semibold text-[var(--gold)]">
          {tr("Teste do Taco Dourado ativo por mais {n} min:", { n: Math.max(1, Math.ceil((profile.trialCueUntil - Date.now()) / 60000)) })}
          {tr("ele aparece na partida apenas enquanto o Taco Clássico estiver equipado. Equipar qualquer outro taco ou skin usa a sua escolha na partida, na hora.")}
        </p>
      )}

      {selected && (
        <Modal title={itemName(selected)} onClose={() => setSelected(null)}>
      {selected.category === "avatares" && selected.avatarKey && (
        <div className="gg-panel gg-pop mt-3 flex flex-col items-center p-4">
          <AvatarBadge avatarKey={selected.avatarKey} size={96} />
          <p className="mt-2 text-center text-sm font-black">{itemName(selected)}</p>
        </div>
      )}
      {selected && ITEM_IMAGES[selected.id] && selected.category !== "avatares" && (
        <div className="gg-panel gg-pop mt-3 overflow-hidden">
          <div className="relative" style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}>
            <img
              src={ITEM_IMAGES[selected.id]}
              alt={tr("Arte de {name}", { name: itemName(selected) })}
              className={selected.category === "fotos" ? "aspect-square w-full object-contain" : selected.category === "tacos" ? "aspect-[3/2] w-full object-contain" : "h-[240px] w-full object-contain"}
            />
            <span
              className="absolute top-2 left-2 flex h-11 w-11 items-center justify-center rounded-xl text-2xl font-black italic"
              style={{ background: "rgba(5,2,12,0.72)", color: RANK_COLORS[rankOf(selected)], border: `2px solid ${RANK_COLORS[rankOf(selected)]}` }}
              aria-label={`Rank ${rankOf(selected)}`}
            >
              {rankOf(selected)}
            </span>
          </div>
          <p className="p-3 text-center text-sm font-black">
            {itemName(selected)}
            {selected.fragmentOnly ? tr(" — exclusivo de fragmentos") : selected.eventOnly ? tr(" — apenas em eventos") : selected.rewardOnly ? (selected.christmas ? tr(" — recompensa das missões de Natal") : tr(" — recompensa final de Assistir e Ganhar")) : selected.locked ? tr(" — foto do jogo, não está à venda") : ""}
          </p>
        </div>
      )}
      {selected && selected.category === "molduras" && (
        <div className="gg-panel gg-pop mt-3 flex flex-col items-center p-4" style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}>
          <AvatarBadge avatarKey={profile.avatar} size={110} frame={selected.frameCss ?? "transparent"} frameArt={selected.frameArt} crown={selected.crown ?? false} christmas={selected.christmas ?? false} photoUrl={profile.photoUrl} />
          <p className="mt-2 text-center text-sm font-black">{itemName(selected)}</p>
        </div>
      )}
      {selected && selected.category === "efeitos" && (
        <div className="gg-panel gg-pop mt-3 overflow-hidden">
          <div style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}>
            <FxTrailPreview item={selected} height={185} />
          </div>
          <p className="p-3 text-center text-sm font-black">{itemName(selected)}</p>
        </div>
      )}
      {selected && selected.category === "bolas" && (
        <div className="gg-panel mt-3 p-3">
          <p className="mb-1 text-center text-xs font-black tracking-wide text-[var(--dim)] uppercase">
            {tr("Pré-visualização")} — {itemName(selected)}
          </p>
          <BallSetDots item={selected} size={30} />
        </div>
      )}
      {selected && (selected.category === "tacos" || (selected.category === "peles" && !ITEM_IMAGES[selected.id]) || (selected.category === "mesas" && !ITEM_IMAGES[selected.id])) && (
        <div className="gg-panel mt-3 p-3">
          <p className="mb-1 text-center text-xs font-black tracking-wide text-[var(--dim)] uppercase">
            {selected.category === "tacos" ? tr("Pré-visualização 3D girando") : tr("Pré-visualização")} — {itemName(selected)}
          </p>
          {/* only Tacos-tab cues spin in the selected panel too; a skin
              without static art shows a static still, never a rotation */}
          <ItemPreviewLazy item={selected} height={190} spin={selected.category === "tacos"} liveSpin />
        </div>
      )}
      {selected && (
        <div className="gg-panel gg-pop mt-3 p-4">
          {/* detailed view header (Versão 2.23): rarity tier, category
              and ownership at a glance for ANY selected item — before,
              only cues with stats got a detail panel at all */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase"
              style={{ color: RARITY_COLORS[selected.rarity], border: `1px solid ${RARITY_COLORS[selected.rarity]}` }}
            >
              {tr(RARITY_LABELS[selected.rarity])}
            </span>
            <span className="rounded-md border border-[var(--border)] px-1.5 py-0.5 text-[10px] font-black tracking-wide text-[var(--dim)] uppercase">
              {selected.category === "tacos"
                ? tr("Taco")
                : selected.category === "peles"
                  ? tr("Skin de taco")
                  : selected.category === "mesas"
                    ? tr("Mesa")
                    : selected.category === "bolas"
                      ? tr("Conjunto de bolas")
                      : selected.category === "avatares"
                        ? tr("Avatar")
                        : selected.category === "fotos"
                          ? tr("Foto de perfil")
                          : selected.category === "efeitos"
                            ? tr("Efeito de tacada")
                            : tr("Moldura")}
            </span>
            <span
              className="rounded-md px-1.5 py-0.5 text-[10px] font-black italic"
              style={{ color: RANK_COLORS[rankOf(selected)], border: `1px solid ${RANK_COLORS[rankOf(selected)]}` }}
            >
              Rank {rankOf(selected)}
            </span>
            {selected.carnival && (
              <span className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-black tracking-wide text-white uppercase" style={{ background: "linear-gradient(90deg,#15803d,#db2777)", border: "1px solid rgba(245,197,66,0.7)" }}>
                <PartyPopper size={11} aria-hidden />{tr("Carnaval")}
              </span>
            )}
            {selected.christmas && (
              <span className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-black tracking-wide text-white uppercase" style={{ background: "linear-gradient(90deg,#b91c1c,#14532d)", border: "1px solid rgba(245,197,66,0.7)" }}>
                <Snowflake size={11} aria-hidden />{tr("Natal")}
              </span>
            )}
            <span className="ml-auto text-[11px] font-black">
              {isEquippedFor(selected) ? (
                <span className="text-green-400">{tr("Equipado agora")}</span>
              ) : owned.has(selected.id) ? (
                <span className="text-sky-300">{tr("No seu inventário")}</span>
              ) : selected.fragmentOnly ? (
                <span className="text-purple-300">{tr("Exclusivo de fragmentos")}</span>
              ) : selected.eventOnly ? (
                <span className="text-sky-300">{tr("Apenas em eventos")}</span>
              ) : selected.passOnly ? (
                <span className="text-[var(--accent)]">{tr("Recompensa do Passe de Elite")}</span>
              ) : selected.rewardOnly ? (
                <span className="text-[var(--gold)]">{selected.christmas ? tr("Recompensa das missões de Natal") : tr("Recompensa de Assistir e Ganhar")}</span>
              ) : selected.locked ? (
                <span className="text-[var(--gold)]">{tr("Foto do jogo — não está à venda")}</span>
              ) : (
                <span className="text-[var(--dim)]">{tr("À venda na loja")}</span>
              )}
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed font-semibold text-[var(--dim)]">{itemBlurb(selected)}</p>
          {selected.fragmentOnly && !owned.has(selected.id) && (() => {
            const frag = fragmentByCue.get(selected.id);
            const required = frag?.required ?? selected.fragmentCost ?? 0;
            const amount = frag?.amount ?? 0;
            return (
              <div className="mt-3 rounded-xl border border-[rgba(168,85,247,0.55)] bg-[rgba(124,58,237,0.14)] p-3">
                <FragmentProgressBar amount={amount} required={required} label={tr("Progresso de fragmentos de {name}", { name: itemName(selected) })} />
                <button type="button" className="gg-btn-gold mt-2.5 flex min-h-11 w-full items-center justify-center gap-1.5 px-3 py-2.5 text-sm" onClick={goFragments}>
                  <Puzzle size={16} aria-hidden /> {frag?.canForge ? tr("Forjar agora") : tr("Ver fragmentos e forjar")}
                </button>
              </div>
            );
          })()}
          {!owned.has(selected.id) && ((selected.carnival && !carnivalActive) || (selected.christmas && !christmasActive)) && (
            <p className="mt-3 flex items-center gap-1.5 text-sm font-black text-[var(--gold)]">
              <Lock size={15} aria-hidden />
              {selected.carnival
                ? tr("Item do Carnaval GG — à venda só durante o evento de Carnaval.")
                : tr("Item de Natal — à venda só durante o evento de Natal.")}
            </p>
          )}
          {!owned.has(selected.id) && !selected.fragmentOnly && !selected.locked && !selected.eventOnly && !selected.passOnly && !selected.rewardOnly && !(selected.carnival && !carnivalActive) && !(selected.christmas && !christmasActive) && (
            (selected.currency === "gems" ? profile.gems : profile.coins) >= selected.price ? (
              <button
                type="button"
                className="gg-btn-gold mt-3 flex w-full items-center justify-center gap-1.5 px-3 py-3 text-sm"
                onClick={() => buy.mutate(selected)}
                disabled={buy.isPending}
              >
                {selected.currency === "gems" ? <Gem size={15} aria-hidden /> : <Coins size={15} aria-hidden />}
                {tr("Comprar por {n}", { n: fmt(selected.price) })}
              </button>
            ) : (
              <button type="button" className="gg-btn-ghost mt-3 w-full px-3 py-3 text-sm" onClick={goRecharge}>
                {tr("Faltam {n} — conseguir na Recarga", { n: fmt(selected.price - (selected.currency === "gems" ? profile.gems : profile.coins)) })}
              </button>
            )
          )}
          {(owned.has(selected.id) || isEquippedFor(selected) || selected.locked) && !isEquippedFor(selected) && (
            selected.locked && !(state.unlockedPhotos ?? []).includes(selected.id) ? (
              <p className="mt-3 text-sm font-black text-[var(--gold)]">
                {tr("Foto travada — {req}.", { req: photoRequirementText(selected, state.onlineWins ?? 0) ?? tr("requisito não cumprido") })}
              </p>
            ) : (
              <button
                type="button"
                className="gg-btn-primary mt-3 w-full px-3 py-2 text-sm"
                onClick={() => equip.mutate(selected)}
                disabled={equip.isPending}
              >
                {selected.locked ? tr("Usar como foto") : tr("Equipar {name}", { name: itemName(selected) })}
              </button>
            )
          )}
        </div>
      )}
      {selected?.stats && (
        <div className="gg-panel gg-pop mt-3 p-4">
          <p className="text-sm font-black">
            {itemName(selected)}
            <span style={{ color: RANK_COLORS[rankOf(selected)] }}> — Rank {rankOf(selected)}</span>
          </p>
          <div className="mt-3">
            <StatBars stats={selected.stats} />
          </div>
          {/* Versão 2.22: stat-by-stat comparison against the cue the
              player actually has equipped, so the upgrade decision is
              made on numbers, not on the picture */}
          {(() => {
            const equipped = itemById(profile.equippedCue);
            if (!equipped.stats || equipped.id === selected.id) return null;
            const rows: Array<{ label: string; delta: number }> = [
              { label: tr("Precisão"), delta: selected.stats.precisao - equipped.stats.precisao },
              { label: tr("Força"), delta: selected.stats.forca - equipped.stats.forca },
              { label: tr("Efeito"), delta: selected.stats.efeito - equipped.stats.efeito },
              { label: tr("Controle"), delta: selected.stats.controle - equipped.stats.controle },
            ];
            return (
              <div className="mt-3 rounded-xl border border-[var(--border)] bg-black/25 p-3">
                <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">
                  {tr("Comparado ao equipado: {name}", { name: itemName(equipped) })}
                </p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  {rows.map((r) => (
                    <span key={r.label} className="text-xs font-black">
                      {r.label}{" "}
                      <span className={r.delta > 0 ? "text-green-400" : r.delta < 0 ? "text-red-400" : "text-[var(--dim)]"}>
                        {r.delta > 0 ? `+${r.delta} ▲` : r.delta < 0 ? `${r.delta} ▼` : "±0"}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            );
          })()}
          {selected.ability && (
            <div
              className="mt-3 rounded-xl border p-3"
              style={{ borderColor: selected.ability.color, background: `${selected.ability.color}14` }}
            >
              <p className="flex items-center gap-1.5 text-sm font-black" style={{ color: selected.ability.color }}>
                <Zap size={15} fill="currentColor" aria-hidden /> {tr("Habilidade ativa: {name}", { name: abilityName(selected.ability) })}
              </p>
              <p className="mt-1 text-xs leading-relaxed font-semibold text-[var(--dim)]">{abilityDesc(selected.ability)}</p>
              <p className="mt-1.5 text-[11px] font-black text-[var(--text)]">
                {selected.ability.uses}× {tr("por partida")} • {tr("Recarga de {n}s", { n: selected.ability.cooldownSec })}
                {selected.ability.durationSec ? tr(" • Duração de {s}s", { s: selected.ability.durationSec }) : ""}
              </p>
            </div>
          )}
        </div>
      )}

        </Modal>
      )}
      {tab === "frases" && <PhrasesShopSection state={state} toast={toast} currency={currency} />}
      {tab !== "frases" && items.length === 0 && (
        <div className="gg-panel mt-4 p-5 text-center">
          <p className="font-black">
            {filter === "meus" ? tr("Nada seu nesta categoria ainda") : tr("Nenhum item com essa raridade aqui")}
          </p>
          <p className="mt-1 text-xs font-semibold text-[var(--dim)]">
            {filter === "meus"
              ? tr("Compre ou ganhe itens desta categoria e eles aparecem no seu inventário para equipar.")
              : tr("Troque o filtro para ver os outros itens da categoria.")}
          </p>
        </div>
      )}
      <div className={`mt-3 grid grid-cols-2 items-stretch gap-2 ${tab === "frases" ? "hidden" : ""}`}>
        {items.map((item) => {
          const has = owned.has(item.id);
          const isEquipped = isEquippedFor(item);
          // Fotos com requisito (Versão 2.60): o desbloqueio vem do
          // servidor (state.unlockedPhotos); o cliente só exibe.
          const fotoUnlocked = (state.unlockedPhotos ?? []).includes(item.id);
          return (
            <div key={item.id} className={`gg-panel gg-shop-card gg-rarity-${item.rarity} flex h-full flex-col overflow-hidden`}>
              <button type="button" className="relative block w-full" onClick={() => setSelected(item)} aria-label={tr("Pré-visualizar {name}", { name: itemName(item) })}>
                {preview(item)}
                {/* selo de rank em TODOS os cards (Versão 2.51): rankOf
                    devolve o rank da pele ou o da raridade — antes só as
                    skins com rank tinham selo e o resto ficava sem */}
                <span
                  className="absolute top-2 left-2 flex h-8 w-8 items-center justify-center rounded-lg text-lg font-black italic"
                  style={{ background: "rgba(5,2,12,0.72)", color: RANK_COLORS[rankOf(item)], border: `2px solid ${RANK_COLORS[rankOf(item)]}` }}
                  aria-label={`Rank ${rankOf(item)}`}
                >
                  {rankOf(item)}
                </span>
                {item.christmas && (
                  <span className="absolute top-2 right-2 flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-black tracking-wide text-white uppercase" style={{ background: "linear-gradient(90deg,#b91c1c,#14532d)", border: "1px solid rgba(245,197,66,0.7)" }}>
                    <Snowflake size={11} aria-hidden />{tr("Natal")}
                  </span>
                )}
                {item.carnival && (
                  <span className="absolute top-2 right-2 flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-black tracking-wide text-white uppercase" style={{ background: "linear-gradient(90deg,#15803d,#db2777)", border: "1px solid rgba(245,197,66,0.7)" }}>
                    <PartyPopper size={11} aria-hidden />{tr("Carnaval")}
                  </span>
                )}
                {item.fragmentOnly && (
                  <span className="absolute right-2 bottom-2 flex items-center gap-1 rounded-md border border-[rgba(168,85,247,0.75)] bg-black/70 px-1.5 py-0.5 text-[10px] font-black tracking-wide text-purple-200 uppercase">
                    <Puzzle size={11} aria-hidden />{tr("Fragmentos")}
                  </span>
                )}
                {item.id === "cue-gold" && profile.trialCueUntil > Date.now() && (
                  <span className="absolute right-2 bottom-2 rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-black text-[var(--gold)]">
                    {tr("Teste ativo: {n} min", { n: Math.max(1, Math.ceil((profile.trialCueUntil - Date.now()) / 60000)) })}
                  </span>
                )}
              </button>
              <div className="flex flex-1 flex-col p-2 pt-1">
                {/* v3.1 (prints do Tiago): o selo LENDÁRIO ao lado
                    espremia o nome e ele quebrava no meio da palavra
                    ("Mold/ura", "Diam/ond", "Kata/na"). Nome na largura
                    toda, quebrando só entre palavras; selo embaixo. */}
                <p className="text-[14px] leading-tight font-black">{itemName(item)}</p>
                <span
                  className="mt-0.5 inline-flex w-fit shrink-0 rounded px-1 py-px text-[9px] font-black whitespace-nowrap uppercase"
                  style={{ color: RARITY_COLORS[item.rarity], border: `1px solid ${RARITY_COLORS[item.rarity]}` }}
                >
                  {tr(RARITY_LABELS[item.rarity])}
                </span>
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug font-medium text-[var(--dim)]">{itemBlurb(item)}</p>
                {tempById.has(item.id) && (
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-black text-[var(--gold)]">
                    <Trophy size={11} aria-hidden /> {tr("Prêmio temporário do Ranking Global — expira em {n} {unit}", { n: tempDaysLeft(item.id), unit: tempDaysLeft(item.id) === 1 ? tr("dia") : tr("dias") })}
                  </p>
                )}
                {item.stats && (
                  <div className="mt-1.5">
                    <StatBars stats={item.stats} compact />
                  </div>
                )}
                {item.ability && (
                  <p className="mt-1 flex items-center gap-1 text-[10px] leading-tight font-black" style={{ color: item.ability.color }}>
                    <Zap size={12} className="shrink-0" fill="currentColor" aria-hidden />
                    <span className="min-w-0">{abilityName(item.ability)} • {item.ability.uses}×/{tr("partida")}</span>
                  </p>
                )}
                <div className="mt-auto pt-1.5">
                  {isEquipped ? (
                    <span className="flex items-center gap-1.5 text-sm font-black text-green-400">
                      <Check size={16} /> {tr("Equipado")}
                    </span>
                  ) : has ? (
                    <button type="button" className="gg-btn-primary w-full px-3 py-2 text-sm" onClick={() => equip.mutate(item)} disabled={equip.isPending}>
                      {tr("Equipar")}
                    </button>
                  ) : item.fragmentOnly ? (
                    (() => {
                      const frag = fragmentByCue.get(item.id);
                      const required = frag?.required ?? item.fragmentCost ?? 0;
                      const amount = frag?.amount ?? 0;
                      return (
                        <div>
                          <FragmentProgressBar amount={amount} required={required} label={tr("Progresso de fragmentos de {name}", { name: itemName(item) })} />
                          <button type="button" className="gg-btn-gold mt-1.5 flex w-full items-center justify-center gap-1 px-1 py-1.5 text-[11px] tracking-normal whitespace-nowrap" onClick={goFragments}>
                            <Puzzle size={15} aria-hidden /> {frag?.canForge ? tr("Forjar") : tr("Ver fragmentos")}
                          </button>
                        </div>
                      );
                    })()
                  ) : item.eventOnly ? (
                    <span className="flex items-center gap-1.5 text-sm font-black text-sky-300">
                      <Lock size={15} />{tr("Apenas em eventos")}</span>
                  ) : item.passOnly ? (
                    <button type="button" className="gg-btn-primary flex w-full items-center justify-center gap-1.5 px-2 py-2 text-[13px] leading-tight" onClick={goPass}>
                      <Crown size={15} className="shrink-0" />{tr("Ganhar no Passe de Elite")}</button>
                  ) : item.rewardOnly ? (
                    item.christmas ? (
                      <span className="flex items-center gap-1.5 text-sm font-black text-[var(--gold)]">
                        <TreePine size={15} />{tr("Ganhe nas missões de Natal")}</span>
                    ) : item.id === "frame-vip" ? (
                      <span className="flex items-center gap-1.5 text-sm font-black text-[var(--gold)]">
                        <Crown size={15} />{tr("Exclusiva do VIP GG")}</span>
                    ) : (
                      <button type="button" className="gg-btn-primary flex w-full items-center justify-center gap-1.5 px-2 py-2 text-[13px] leading-tight" onClick={goAds}>
                        <Gift size={15} className="shrink-0" />{tr("Ganhar em Assistir e Ganhar")}</button>
                    )
                  ) : item.locked ? (
                    // Fotos do jogo (Versão 2.59/2.60): travadas — sem
                    // preço e sem botão de comprar. Com requisito
                    // (vitórias/staff/dono), mostra o requisito e o
                    // progresso em vez do botão; sem requisito, "Usar
                    // como foto" equipa de graça.
                    <div>
                      <span className="flex items-center gap-1.5 text-sm font-black text-[var(--dim)]">
                        <Lock size={15} />{tr("Travada — não está à venda")}</span>
                      {fotoUnlocked ? (
                        <button
                          type="button"
                          className="gg-btn-primary mt-2 w-full px-3 py-2 text-sm"
                          onClick={() => equip.mutate(item)}
                          disabled={equip.isPending}
                        >{tr("Usar como foto")}</button>
                      ) : (
                        <p className="mt-2 text-xs font-black text-[var(--gold)]">
                          {photoRequirementText(item, state.onlineWins ?? 0) ?? tr("Foto travada")}
                        </p>
                      )}
                    </div>
                  ) : item.currency === "gems" ? (
                    <div>
                      <button
                        type="button"
                        className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-sky-300/60 bg-sky-500/25 px-3 py-2 text-sm font-black text-sky-100 disabled:opacity-45"
                        onClick={() => buy.mutate(item)}
                        disabled={buy.isPending || profile.gems < item.price}
                      >
                        <Gem size={15} className="text-sky-300" /> {fmt(item.price)}
                      </button>
                      {profile.gems < item.price && (
                        <button type="button" className="mt-1 w-full py-1.5 text-xs font-black text-sky-300 underline" onClick={goRecharge}>
                          {tr("Faltam {n} — conseguir", { n: fmt(item.price - profile.gems) })}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div>
                      <button
                        type="button"
                        className="gg-btn-gold flex min-h-11 w-full items-center justify-center gap-1.5 px-3 py-2 text-sm disabled:opacity-45"
                        onClick={() => buy.mutate(item)}
                        disabled={buy.isPending || profile.coins < item.price}
                      >
                        <Coins size={15} /> {item.price === 0 ? tr("Grátis") : fmt(item.price)}
                      </button>
                      {profile.coins < item.price && (
                        <button type="button" className="mt-1 w-full py-1.5 text-xs font-black text-[var(--gold)] underline" onClick={goAds}>
                          {tr("Faltam {n} — ganhar moedas", { n: fmt(item.price - profile.coins) })}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-center text-xs font-semibold text-[var(--dim)]">
        {tr("Cada taco e skin tem atributos e habilidade ativa próprios: forte numa coisa, fraco em outra — nenhum é imbatível.")}{" "}
        {tr("Mesas, avatares, efeitos e molduras são cosméticos.")}
      </p>
    </div>
  );
}

// ------------------------------------------- Anúncio premiado (prévia web) --
// Versão 2.38: the rewarded-ad overlay shared by the Roleta Premiada
// and the Assistir e Ganhar. In the APK the real rewarded video opens
// through the native SDK (AdMob first, Unity Ads as the second
// network) and this overlay never appears; on the web preview there
// is no ad SDK, so the player gets this clearly-labeled SIMULATED ad
// instead: full-screen and fully opaque (nothing of the screen behind
// shows through, no text overlaps), with an animated promo scene, a
// countdown badge and a video timeline — something visibly "plays",
// not just a card with a counter. No ad-network ID (AdMob App ID or
// block ID, Unity Game ID or placement ID) is ever rendered here or
// anywhere in the player UI: the IDs live only in the server config
// and the Painel Admin, and reach this code solely as the argument
// of the native SDK call.
function RewardedAdOverlay({
  blockName,
  rewardText,
  secs,
  totalSecs,
  countingText,
  collectLabel,
  collecting,
  onCollect,
  onClose,
  adLink,
}: {
  blockName: string;
  rewardText: string;
  secs: number;
  totalSecs: number;
  countingText: string;
  collectLabel: string;
  collecting: boolean;
  onCollect: () => void;
  onClose: () => void;
  adLink?: string;
}) {
  const done = secs <= 0;
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#0a0518]"
      role="dialog"
      aria-modal="true"
      aria-label={tr("Anúncio premiado — {name}", { name: blockName })}
      style={{
        paddingTop: "max(0px, env(safe-area-inset-top))",
        paddingBottom: "max(0px, env(safe-area-inset-bottom))",
      }}
    >
      {/* header: one short line per row — nothing wraps over anything */}
      <div className="flex items-start justify-between gap-3 px-4 pt-5">
        <div className="min-w-0">
          <p className="text-[11px] font-black tracking-widest text-[var(--gold)] uppercase">{tr("Anúncio premiado")}</p>
          <p className="mt-0.5 truncate text-lg leading-tight font-black">{blockName}</p>
        </div>
        <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">{tr("Prévia simulada")}</span>
      </div>

      {/* the simulated ad scene: an opaque "video" stage with a light
          sweep, the promo art and its own timeline at the bottom */}
      <div className="flex flex-1 items-center px-4 py-4">
        <div
          className="relative w-full overflow-hidden rounded-2xl border border-[rgba(168,85,247,0.45)]"
          style={{ background: "radial-gradient(120% 120% at 50% 0%, #2a1454 0%, #150b26 55%, #0a0518 100%)" }}
        >
          <div
            className="gg-ad-sweep pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/10 to-transparent"
            aria-hidden
          />
          <span className="absolute top-3 left-3 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-black tracking-widest text-white/85 uppercase">{tr("Anúncio")}</span>
          <span
            className="absolute top-3 right-3 flex h-9 min-w-9 items-center justify-center rounded-full bg-black/70 px-2 text-sm font-black text-white tabular-nums"
            aria-hidden
          >
            {done ? <Check size={17} className="text-green-400" /> : `${secs}s`}
          </span>
          <div className="flex flex-col items-center px-5 pt-12 pb-9 text-center">
            <Logo inline />
            <p className="mt-4 max-w-xs text-base leading-snug font-black">{tr("Torneios toda semana, skins de taco rank S e a mesa preta premium.")}</p>
            <p className="mt-1.5 text-sm font-black text-[var(--gold)]">{tr("Jogue agora no GG Bilhar.")}</p>
            <p className="mt-3 max-w-xs text-xs leading-relaxed font-semibold text-[var(--dim)]">{rewardText}</p>
            {/* M-06 (v2.47): o link do anunciante só renderiza se for um
                https:// válido — origem desconhecida não abre. */}
            {isTrustedExternalLink(adLink) && (
              <a
                href={adLink}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1 text-sm font-black text-[var(--gold)] underline"
              >
                <ExternalLink size={14} aria-hidden />{tr("Visitar o anunciante")}</a>
            )}
          </div>
          <div className="h-1.5 w-full bg-black/60" aria-hidden>
            <div
              className="h-full bg-[var(--gold)] transition-all duration-1000"
              style={{ width: `${totalSecs > 0 ? ((totalSecs - secs) / totalSecs) * 100 : 100}%` }}
            />
          </div>
        </div>
      </div>

      <div className="px-4 pb-6">
        <p className="mx-auto max-w-sm text-center text-[11px] leading-relaxed font-semibold text-[var(--dim)]">{tr("Isto é uma prévia simulada — o anúncio de vídeo de verdade (AdMob ou Unity Ads) só abre no aplicativo do GG Bilhar.")}</p>
        {done ? (
          <button
            type="button"
            className="gg-btn-gold gg-pop mx-auto mt-3 flex w-full max-w-sm items-center justify-center gap-2 px-4 py-3"
            onClick={onCollect}
            disabled={collecting}
          >
            <Gift size={17} aria-hidden /> {collectLabel}
          </button>
        ) : (
          <p className="mt-3 text-center text-base font-black text-[var(--gold)] tabular-nums" role="status">
            {countingText}
          </p>
        )}
        <button
          type="button"
          className="mx-auto mt-2 block w-full max-w-sm py-2 text-sm font-semibold text-[var(--dim)] disabled:opacity-40"
          onClick={onClose}
          disabled={!done}
        >
          {done ? tr("Fechar sem coletar") : tr("Aguarde o fim do anúncio para fechar")}
        </button>
      </div>
    </div>
  );
}

// Tela de baixar o app (Versão 2.49): no site (navegador) não existe
// anúncio de verdade — e a prévia simulada não dá mais recompensa.
// Quem aperta para ver o anúncio no site vê esta tela, com o botão
// de download do APK: a recompensa por anúncio só existe dentro do
// aplicativo, com anúncio real (AdMob ou Unity Ads). A prévia
// simulada continua existindo só como ferramenta de teste local.
function DownloadAppAdPanel({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#0a0518]"
      role="dialog"
      aria-modal="true"
      aria-label={tr("Baixe o aplicativo para assistir ao anúncio")}
      style={{
        paddingTop: "max(0px, env(safe-area-inset-top))",
        paddingBottom: "max(0px, env(safe-area-inset-bottom))",
      }}
    >
      <div className="flex items-start justify-between gap-3 px-4 pt-5">
        <div className="min-w-0">
          <p className="text-[11px] font-black tracking-widest text-[var(--gold)] uppercase">{tr("Anúncio premiado")}</p>
          <p className="mt-0.5 text-lg leading-tight font-black">{tr("Só no aplicativo")}</p>
        </div>
        <button
          type="button"
          className="shrink-0 rounded-full bg-white/10 px-3 py-1 text-sm font-black text-[var(--dim)]"
          onClick={onClose}
        >{tr("Fechar")}</button>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <Logo inline />
        <p className="mt-5 max-w-sm text-base leading-snug font-black">{tr("Baixe o aplicativo do GG Bilhar para assistir ao anúncio e ganhar a recompensa.")}</p>
        <p className="mt-2 max-w-sm text-sm leading-relaxed font-semibold text-[var(--dim)]">{tr("No navegador não há anúncio de vídeo de verdade — por isso a recompensa por anúncio só vale dentro do app.")}</p>
        <a
          href="/gg-bilhar.apk"
          download="gg-bilhar.apk"
          className="gg-btn-gold gg-pop mt-6 flex w-full max-w-sm items-center justify-center gap-2 px-4 py-3"
        >
          <Download size={17} aria-hidden />{tr("Baixar o app para Android")}</a>
        <p className="mt-3 max-w-sm text-[11px] leading-relaxed font-semibold text-[var(--dim)]">
          Jogue no app e ganhe 30 diamantes na primeira vez.
        </p>
      </div>
    </div>
  );
}

// ------------------------------------------------------- Assistir e Ganhar --
/** v3.0 (lote A/G5): pede o nonce do anúncio ao servidor ANTES de
 * mostrar e devolve no resgate — o servidor mede o tempo mínimo e
 * garante uso único. Se o pedido falhar (servidor antigo, sessão
 * legada), segue sem nonce: o fluxo atual não quebra. */
async function requestAdNonce(profileId: number, placement: "assistir" | "roleta"): Promise<string | undefined> {
  try {
    const r = await api.startAdView({ profileId, placement });
    return r.nonce;
  } catch {
    return undefined;
  }
}

/** Rótulo da trilha de anúncios gerado do valor (K/M/B), nunca texto
 * fixo tipo "3.000 moedas" vindo do catálogo (auditoria M8). */
function adTierLabel(tier: (typeof AD_TIERS)[number]): string {
  if (tier.kind === "coins" && tier.amount !== undefined) return tr("{n} moedas", { n: fmt(tier.amount) });
  if (tier.kind === "gems" && tier.amount !== undefined) return tr("{n} diamantes", { n: fmt(tier.amount) });
  return tr(tier.label);
}

function AdsScreen({ state, back, toast, goRecharge }: { state: GameState; back: () => void; toast: (m: string) => void; goRecharge: () => void }) {
  const { profile } = state;
  const queryClient = useQueryClient();
  const claimed = new Set(state.adClaimed);
  const views = profile.adViews;
  const [adOpen, setAdOpen] = useState(false);
  const [adSecs, setAdSecs] = useState(5);
  // the owner's advertiser link (Painel Admin): when set, tapping
  // "Assistir anúncio" also opens the advertiser's page in a new tab
  const offersQ = useQuery({ queryKey: ["store-offers"], queryFn: () => api.getStoreOffers({}) });
  const adLink = offersQ.data?.adLink ?? "";
  // AdMob Premiado do Assistir e Ganhar (Versão 2.37): o SEGUNDO
  // bloco do dono — ID próprio, separado do bloco da roleta. O
  // servidor devolve o ID em getStoreOffers e o fallback é o mesmo ID
  // real, pra tela nunca ficar sem bloco configurado. Versão 2.38: o
  // ID é usado SÓ como argumento da chamada do SDK nativo — ele nunca
  // é renderizado na tela do jogador (IDs ficam só no Painel Admin).
  const admobUnitId = offersQ.data?.admobWatchUnitId ?? "ca-app-pub-6698872499975353/6614266260";
  const admobName = offersQ.data?.admobWatchName ?? tr("Assistir e Ganhar");
  // Unity Ads (Versão 2.43): segunda rede premiada — Game ID e
  // placement Rewarded vindos do servidor em getStoreOffers, com
  // fallback pros IDs reais do dono. Mesma regra do AdMob desde a
  // 2.38: os IDs são usados SÓ como argumento da chamada do SDK
  // nativo — nunca são renderizados na tela do jogador.
  const unityGameId = offersQ.data?.unityGameId ?? "800494368";
  const unityPlacementId = offersQ.data?.unityPlacementId ?? "BP_Rewarded_Android";
  const [nativeAdBusy, setNativeAdBusy] = useState(false);
  const [adDownloadOpen, setAdDownloadOpen] = useState(false);

  useEffect(() => {
    if (!adOpen) return;
    setAdSecs(5);
    const iv = setInterval(() => setAdSecs((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(iv);
  }, [adOpen]);

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });

  // Versão 2.47 (C5): quando o anúncio começou a ser exibido — o
  // watchAd do servidor recebe o tempo na tela e nega views com menos
  // de 5 s. Medido aqui no aparelho (nativo ou intervalo de 5 s).
  const adStartedAtRef = useRef(0);
  // Versão 2.49: só vira true quando um anúncio NATIVO real foi
  // assistido até o fim — a prévia simulada (só em host local de
  // teste) deixa false, e o servidor só credita a simulada quando a
  // variável GG_ALLOW_SIMULATED_ADS está ligada no servidor local.
  const adRealRef = useRef(false);
  const adNonceRef = useRef<string | undefined>(undefined);

  const watch = useMutation({
    mutationFn: async () =>
      api.watchAd({
        profileId: profile.id,
        adNonce: adNonceRef.current,
        // Versão 2.49: a recompensa só é creditada com anúncio real
        // no app (nativeAd) assistido até o fim (watchedMs) — o
        // servidor nega sem esses dois campos.
        nativeAd: adRealRef.current,
        watchedMs: adStartedAtRef.current
          ? Math.max(0, Date.now() - adStartedAtRef.current)
          : undefined,
      }),
    onSuccess: (r) => {
      setAdOpen(false);
      toast(tr("Anúncio premiado assistido! Visualizações: {n} de 30", { n: r.adViews }));
      invalidate();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao registrar a visualização.")),
  });

  // Assistir: no APK tenta primeiro o anúncio premiado REAL do
  // AdMob com o bloco do Assistir e Ganhar (unit id vindo do
  // servidor, diferente do bloco da roleta); se o AdMob não
  // carregar, tenta o Unity Ads (segunda rede, Game ID + placement
  // vindos do servidor). Versão 2.49: sem anúncio real não há
  // recompensa nem prévia simulada — no app, sem vídeo carregado
  // só aparece o aviso para tentar de novo; no site aparece a tela
  // de baixar o app; a prévia simulada só abre em host local de
  // teste. A visualização só é creditada pelo watchAd do servidor,
  // depois de assistir até o fim, com anúncio nativo confirmado.
  const startAd = async () => {
    adStartedAtRef.current = Date.now();
    if (nativeAdMob() || nativeUnityAds()) {
      setNativeAdBusy(true);
      // v4.9: um nonce só, do placement certo — a chamada "roleta"
      // aqui era morta (sobrescrita na linha seguinte) e ainda
      // queimava um nonce da roleta à toa.
      adNonceRef.current = await requestAdNonce(profile.id, "assistir");
      const rAdMob = nativeAdMob()
        ? await tryShowNativeRewardedAd(admobUnitId).catch((e): { ok: boolean; error?: string } => ({
            ok: false,
            error: e instanceof Error ? tr(e.message) : tr("falha ao carregar o anúncio"),
          }))
        : { ok: false, error: tr("sem anúncio agora") };
      const rUnity =
        !rAdMob.ok && nativeUnityAds()
          ? await tryShowNativeUnityRewardedAd(unityGameId, unityPlacementId).catch((e): { ok: boolean; error?: string } => ({
              ok: false,
              error: e instanceof Error ? tr(e.message) : tr("falha ao carregar o anúncio"),
            }))
          : { ok: false, error: tr("sem anúncio agora") };
      setNativeAdBusy(false);
      if (rAdMob.ok || rUnity.ok) {
        adRealRef.current = true;
        watch.mutate();
        return;
      }
      // Mostra o motivo REAL de cada rede (ex.: "AdMob 3 (sem
      // inventário): No ad config.") para distinguir falta de
      // inventário (lado das contas) de erro de plugin.
      toast(tr("O anúncio não carregou agora. Tente de novo em alguns instantes."));
      return;
    }
    if (isLocalTestHost()) {
      adRealRef.current = false;
      adNonceRef.current = await requestAdNonce(profile.id, "assistir");
      // M-06 (v2.47): só abre o link do anunciante se a origem for
      // confiável (https:// válido) — origem desconhecida não abre.
      if (adLink && !openTrustedExternalLink(adLink)) {
        toast(tr("Link do anunciante inválido — não foi possível abrir a página."));
      }
      setAdOpen(true);
      return;
    }
    if (isNativeApp()) {
      toast(tr("O anúncio não está disponível neste aparelho agora. Atualize o app e tente de novo."));
      return;
    }
    setAdDownloadOpen(true);
  };
  const claim = useMutation({
    mutationFn: async (tier: number) => api.claimAdReward({ profileId: profile.id, tier }),
    onSuccess: (_r, tier) => {
      const def = AD_TIERS.find((t) => t.views === tier);
      toast(tr("Recompensa resgatada: {label}", { label: def ? adTierLabel(def) : "" }));
      invalidate();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao resgatar.")),
  });
  const reset = useMutation({
    mutationFn: async () => api.resetAdTrack({ profileId: profile.id }),
    onSuccess: () => {
      toast(tr("Trilha reiniciada! A Pele do Dragão do Fogo continua sua."));
      invalidate();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao reiniciar.")),
  });

  const finalClaimed = claimed.has("30");
  const pct = Math.min(100, Math.round((views / 30) * 100));

  const tierCard = (tier: (typeof AD_TIERS)[number]) => {
    const isClaimed = claimed.has(String(tier.views));
    const reached = views >= tier.views;
    const icon =
      tier.kind === "coins" ? (
        <Coins size={30} className="text-[var(--gold)]" aria-hidden />
      ) : tier.kind === "gems" ? (
        <Gem size={30} className="text-sky-300" aria-hidden />
      ) : (
        <img src={ITEM_IMAGES["cue-gold"]} alt="" className="h-10 w-[60px] rounded-lg object-contain" aria-hidden />
      );
    return (
      <div key={tier.views} className="gg-panel flex flex-col items-center gap-1 p-3 text-center">
        <span
          className="rounded-md px-1.5 py-0.5 text-[11px] font-black tabular-nums"
          style={{
            background: isClaimed ? "rgba(34,197,94,0.25)" : reached ? "rgba(245,197,66,0.25)" : "rgba(255,255,255,0.08)",
            color: isClaimed ? "#4ade80" : reached ? "var(--gold)" : "var(--dim)",
          }}
        >
          {Math.min(views, tier.views)} / {tier.views}
        </span>
        {icon}
        <span className="text-xs leading-tight font-black">{adTierLabel(tier)}</span>
        {isClaimed ? (
          <span className="flex items-center gap-1 text-xs font-black text-green-400">
            <Check size={14} /> {tr("Resgatado")}
          </span>
        ) : reached ? (
          <button
            type="button"
            className="gg-btn-gold px-3 py-1.5 text-xs"
            onClick={() => claim.mutate(tier.views)}
            disabled={claim.isPending}
            aria-label={tr("Resgatar recompensa de {n} visualizações: {label}", { n: tier.views, label: adTierLabel(tier) })}
          >{tr("Resgatar")}</button>
        ) : (
          <span className="flex items-center gap-1 text-xs font-bold text-[var(--dim)]">
            <Lock size={13} /> {tr("Faltam {n}", { n: tier.views - views })}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <ScreenHeader title={tr("Assistir e Ganhar")} onBack={back} />
      <WalletRow state={state} goRecharge={goRecharge} />

      <div className="gg-panel gg-glow mt-4 p-4 text-center">
        <p className="flex items-center justify-center gap-2 text-sm font-black tracking-wide text-[var(--dim)] uppercase">
          <Clapperboard size={17} className="text-[var(--accent)]" aria-hidden />{tr("Total de visualizações")}</p>
        <p className="gg-gold-text my-1 text-6xl font-black tabular-nums">{views}</p>
        <div className="mx-auto h-3 max-w-sm overflow-hidden rounded-full bg-black/50" role="progressbar" aria-valuenow={pct} aria-label={tr("Progresso até a recompensa final")}>
          <div className="h-full rounded-full bg-gradient-to-r from-[#a855f7] to-[#f5c542]" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1.5 text-xs font-bold text-[var(--dim)]">
          {finalClaimed ? tr("Trilha completa — parabéns!") : tr("Faltam {n} visualizações para a recompensa final", { n: Math.max(0, 30 - views) })}
        </p>
        <button
          type="button"
          className="gg-btn-gold mt-3 inline-flex items-center gap-2 px-5 py-3 text-base disabled:opacity-50"
          onClick={() => void startAd()}
          disabled={nativeAdBusy || watch.isPending}
          aria-label={tr("Assistir ao anúncio premiado {name} e contar 1 visualização", { name: admobName })}
        >
          <Play size={19} fill="currentColor" aria-hidden /> {nativeAdBusy ? tr("Carregando anúncio…") : tr("Assistir anúncio")}
        </button>
        <p className="mt-2 text-[11px] font-semibold text-[var(--dim)]">
          {tr("Anúncio premiado: assista até o fim — cada um conta 1 visualização na trilha, que paga em moedas e diamantes virtuais e termina na Pele do Dragão do Fogo.")}
          {adLink ? tr(" A página do anunciante também pode abrir em uma nova guia.") : ""}
        </p>
        <p className="mx-auto mt-3 max-w-sm text-[11px] leading-relaxed font-semibold text-[var(--dim)]">{tr("Aqui na prévia web o anúncio é simulado; no aplicativo, o anúncio de vídeo de verdade abre na hora de assistir — e a visualização só conta quando ele termina.")}</p>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 max-sm:grid-cols-2">
        {AD_TIERS.filter((t) => t.kind !== "skin").map(tierCard)}
      </div>

      {/* final reward */}
      <div className="gg-panel mt-4 overflow-hidden">
        <div className="relative">
          <img src={ITEM_IMAGES["skin-dragao-fogo"]} alt={tr("Arte da Pele do Dragão do Fogo")} className="h-[190px] w-full object-contain" style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }} />
          <span className="gg-btn-gold absolute top-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 px-3 py-1 text-xs whitespace-nowrap">
            <Crown size={14} aria-hidden /> {tr("RECOMPENSA FINAL")}
          </span>
          <span
            className="absolute top-2 left-2 rounded-md px-1.5 py-0.5 text-[11px] font-black tabular-nums"
            style={{ background: "rgba(5,2,12,0.75)", color: finalClaimed ? "#4ade80" : "var(--gold)" }}
          >
            {Math.min(views, 30)} / 30
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 p-3">
          <div className="min-w-0 flex-1">
            <p className="font-black">{itemName(itemById("skin-dragao-fogo"))}</p>
            <p className="text-xs font-semibold text-[var(--dim)]">{tr("Para sempre — a skin rank S do GG Bilhar.")}</p>
          </div>
          {finalClaimed ? (
            <span className="flex items-center gap-1.5 text-sm font-black text-green-400">
              <Check size={16} />{tr("Sua!")}</span>
          ) : views >= 30 ? (
            <button type="button" className="gg-btn-gold px-4 py-2 text-sm" onClick={() => claim.mutate(30)} disabled={claim.isPending}>{tr("Resgatar")}</button>
          ) : (
            <span className="flex items-center gap-1 text-sm font-bold text-[var(--dim)]">
              <Lock size={15} />{tr("30 visualizações")}</span>
          )}
        </div>
      </div>

      {finalClaimed && (
        <button
          type="button"
          className="gg-btn-ghost mt-4 flex w-full items-center justify-center gap-2 px-4 py-3"
          onClick={() => reset.mutate()}
          disabled={reset.isPending}
        >
          <RotateCcw size={16} />{tr("Reiniciar a trilha e ganhar as recompensas de novo")}</button>
      )}

      {/* ad break: in the APK the rewarded ad itself is shown by the
          native SDK (AdMob first, Unity Ads as the second network)
          with the Assistir e Ganhar block (see startAd); the
          simulated preview overlay below only opens on a local test
          host — on the live site the download-app panel opens
          instead, and the view is only credited by the server after
          a real native ad ends */}
      {adOpen && (
        <RewardedAdOverlay
          blockName={admobName}
          rewardText={tr("Assistir até o fim conta 1 visualização na trilha — a recompensa final é a Pele do Dragão do Fogo.")}
          secs={adSecs}
          totalSecs={5}
          countingText={tr("Sua visualização conta em {n}s…", { n: adSecs })}
          collectLabel={tr("Coletar visualização")}
          collecting={watch.isPending}
          onCollect={() => watch.mutate()}
          onClose={() => setAdOpen(false)}
          adLink={adLink || undefined}
        />
      )}
      {adDownloadOpen && <DownloadAppAdPanel onClose={() => setAdDownloadOpen(false)} />}
    </div>
  );
}

// ------------------------------------------------------- Roleta de Prêmios --
// Versão 2.35: the prize wheel. The prize table (amounts) and the
// advertiser link are owner-edited in the Painel Admin and served by
// getRoulette; the DRAW is server-side — this screen only animates the
// wheel, with a long smooth deceleration, to the segment the server
// picked. Spins: 1 free per day, 1 per hour of play (server-banked
// heartbeat time) and 2 per watched ad, at most 15 ads per 12-hour
// window.
// Versão 2.36: the segments alternate moedas / diamantes (the server
// interleaves them), the gem segments read "DIMA" so the label fits,
// labels on the wheel's lower half are flipped upright instead of
// upside down, and the chance percentages are never shown to the
// player — they don't even arrive in the getRoulette payload anymore;
// they live only in the Painel Admin.
type RouletteData = ApiResponse<typeof api, "getRoulette">;
type RoulettePrizeT = RouletteData["prizes"][number];

// Plataforma nativa (Versão 2.44): verdadeiro só dentro do aplicativo
// (APK Capacitor). No navegador — mesmo no celular — é falso: o site
// aberto no Chrome/Safari não tem o runtime do Capacitor.
function isNativeApp(): boolean {
  const w = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  return w.Capacitor?.isNativePlatform?.() === true;
}

// Host local de teste (Versão 2.49): a prévia simulada de anúncio só
// existe como ferramenta de teste local — nunca no site ao vivo nem
// no app com o site ao vivo. No site, quem aperta para ver o anúncio
// vê a tela de baixar o app em vez da prévia, e não ganha recompensa.
function isLocalTestHost(): boolean {
  const h = window.location.hostname;
  return (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "[::1]" ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2[0-9]|3[01])\./.test(h)
  );
}

// Timeout para uma tentativa de anúncio nativo: o load do AdMob/Unity
// pode demorar, mas nunca pode travar o fluxo para sempre — sem
// inventário o SDK rejeita rápido, e se travar o timeout devolve o
// controle para o fallback em vez de deixar o botão travado.
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error(tr("tempo esgotado"))), ms);
    p.then(
      (v) => {
        window.clearTimeout(t);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(t);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

// Identificador do aparelho (Versão 2.44): gerado uma vez e guardado
// no armazenamento local do app — sobrevive a fechar e reabrir o
// aplicativo, mas some se o app for desinstalado (aí a trava por
// perfil continua valendo). Serve para o bônus do app não pagar duas
// vezes para duas contas no mesmo aparelho.
function getDeviceId(): string {
  const KEY = "gg-device-id";
  try {
    const existing = localStorage.getItem(KEY);
    if (existing) return existing;
    const id = `gg-${crypto.randomUUID()}`;
    localStorage.setItem(KEY, id);
    return id;
  } catch {
    return `gg-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  }
}

// O `addListener` do Capacitor NÃO devolve sempre uma Promise: no
// APK o runtime é só o native-bridge.js (sem o @capacitor/core
// empacotado), e a ponte devolve o handle do listener de forma
// síncrona ({ remove }) — chamar `.catch()` no retorno quebra com
// "addListener(...).catch is not a function" antes mesmo do load,
// e o anúncio premiado nunca chega a ser tentado (foi o erro do
// print do Tiago). Este helper aceita os dois formatos (Promise ou
// handle síncrono) e nunca rejeita: se registrar o listener
// falhar, devolve null e o fluxo segue — o erro real do load/show
// continua sendo capturado e mostrado no aviso.
type PluginListenerHandle = { remove?: () => unknown };
async function addPluginListener(
  plugin: { addListener?: (event: string, cb: (info?: any) => void) => unknown },
  event: string,
  cb: (info?: any) => void,
): Promise<PluginListenerHandle | null> {
  try {
    const result = plugin.addListener?.(event, cb);
    if (!result) return null;
    const handle = await result;
    return (handle as PluginListenerHandle | null) ?? null;
  } catch {
    return null;
  }
}

// Remover o listener nunca pode quebrar o fluxo do anúncio.
function safeRemoveListener(handle: PluginListenerHandle | null | undefined): void {
  try {
    const r = handle?.remove?.();
    if (r instanceof Promise) void r.catch(() => undefined);
  } catch {
    // ignora — o listener já cumpriu o papel dele
  }
}

// AdMob Premiado (Versão 2.37): no APK o anúncio recompensado é
// exibido pelo SDK nativo do Google AdMob através do plugin do
// Capacitor (@capacitor-community/admob), inicializado com o App ID
// do AndroidManifest e carregado com o ID do bloco "Roleta Premiada"
// que o servidor devolve em getRoulette. Versão 2.49: sem anúncio
// real não há recompensa nem prévia simulada fora de host local de
// teste — o erro real do SDK (código + mensagem) é mostrado no
// aviso para distinguir falta de inventário de erro de plugin.
type NativeAdMobPlugin = {
  initialize?: (opts?: Record<string, unknown>) => Promise<unknown>;
  prepareRewardVideoAd?: (opts: { adId: string }) => Promise<unknown>;
  showRewardVideoAd?: () => Promise<unknown>;
  // A ponte nativa pode devolver o handle de forma síncrona (ver
  // addPluginListener) — o tipo antigo (sempre Promise) escondia o
  // bug do `.catch()` no retorno do addListener.
  addListener?: (
    event: string,
    cb: (info?: { amount?: number; type?: string; code?: number; message?: string }) => void,
  ) => { remove: () => void } | Promise<{ remove: () => void }>;
};
function nativeAdMob(): NativeAdMobPlugin | null {
  const w = window as unknown as {
    Capacitor?: { Plugins?: Record<string, unknown>; isNativePlatform?: () => boolean };
  };
  if (!w.Capacitor?.isNativePlatform?.()) return null;
  const plugin = w.Capacitor.Plugins?.["AdMob"] as NativeAdMobPlugin | undefined;
  return plugin ?? null;
}

// Códigos de erro do Google Mobile Ads (LoadAdError.getCode): 0 =
// erro interno, 1 = requisição inválida, 2 = erro de rede, 3 = sem
// inventário (NO_FILL — o caso mais comum num app novo sem Play
// Store: o AdMob simplesmente não tem anúncio para entregar).
function admobErrorLabel(code: number): string {
  switch (code) {
    case 0:
      return tr("erro interno");
    case 1:
      return tr("requisição inválida");
    case 2:
      return tr("erro de rede");
    case 3:
      return tr("sem anúncio agora");
    default:
      return tr("código {n}", { n: code });
  }
}

async function tryShowNativeRewardedAd(unitId: string): Promise<{ ok: boolean; error?: string }> {
  const admob = nativeAdMob();
  if (!admob?.prepareRewardVideoAd || !admob?.showRewardVideoAd)
    return { ok: false, error: tr("sem anúncio agora") };
  // O plugin rejeita o prepare só com adError.message (ex.: "No ad
  // config.") e PERDE o código numérico do LoadAdError — mas ele
  // também emite o evento onRewardedVideoAdFailedToLoad com
  // { code, message }. Escuta o evento ANTES do prepare para
  // capturar o código real e mostrar na tela o motivo exato da
  // falha (sem inventário x erro de rede x requisição inválida),
  // em vez de um "não carregou" genérico.
  const failedRef: { current: { code?: number; message?: string } | null } = { current: null };
  const failHandle = await addPluginListener(admob, "onRewardedVideoAdFailedToLoad", (info) => {
    failedRef.current = info ?? {};
  });
  try {
    await withTimeout(admob.initialize?.({}) ?? Promise.resolve(), 15000);
    await withTimeout(admob.prepareRewardVideoAd({ adId: unitId }), 20000);
    // The rewarded plugin resolves showRewardVideoAd when the reward
    // is earned; some versions emit it as an event instead — accept
    // either signal, with a guard so the promise settles once.
    let earned = false;
    const handle = await addPluginListener(admob, "onRewardedVideoAdReward", () => {
      earned = true;
    });
    await withTimeout(admob.showRewardVideoAd(), 90000);
    safeRemoveListener(handle);
    // If the plugin exposed no event, a resolved show counts as the
    // ad watched to the end (the SDK only resolves on reward in the
    // community plugin); a dismissed/failed ad rejects above.
    return { ok: earned || true };
  } catch (e) {
    // O evento de falha é emitido junto com a rejeição, mas a
    // entrega pela ponte não é garantida na mesma ordem — espera um
    // pouco para o evento chegar antes de montar a mensagem.
    await new Promise((r) => window.setTimeout(r, 300));
    const raw = e instanceof Error ? tr(e.message) : tr("falha ao carregar o anúncio");
    const failed = failedRef.current;
    const detail =
      failed?.code !== undefined
        ? `AdMob ${failed.code} (${admobErrorLabel(failed.code)}): ${failed.message ?? raw}`
        : `AdMob: ${raw}`;
    console.error("[ads] AdMob falhou:", detail, e);
    return { ok: false, error: detail };
  } finally {
    safeRemoveListener(failHandle);
  }
}

// Unity Ads (Versão 2.43): SEGUNDA rede premiada, tentada quando o
// AdMob não está disponível no APK. O Unity Ads pode pagar sem a
// Play Store — por isso o dono criou o app no Unity Cloud
// Monetization (Game ID 800494368, placement Rewarded
// "BP_Rewarded_Android", um só placement pros dois fluxos: roleta
// e Assistir e Ganhar). NÃO existe plugin oficial do Capacitor pro
// Unity Ads direto: o @openanime/capacitor-plugin-unityads é beta e
// só tem interstitial (rewarded planejado), e o capacitor-levelplay
// é mediação (LevelPlay, com app key e ad units próprios — não
// estes IDs). O ponto de integração preparado aqui espera um plugin
// Capacitor chamado "UnityAds" (ver apk/UNITY-ADS.md: um plugin
// pequeno embrulhando o SDK oficial do Unity Ads pra Android, com
// initialize/loadRewarded/showRewarded + evento de recompensa).
// Versão 2.49: sem o plugin instalado esta função devolve false e
// o aviso mostra "plugin Unity Ads indisponível" — sem prévia
// simulada e sem recompensa fora de host local de teste.
type NativeUnityAdsPlugin = {
  initialize?: (opts: { gameId: string; testMode?: boolean }) => Promise<unknown>;
  loadRewarded?: (opts: { placementId: string }) => Promise<unknown>;
  showRewarded?: (opts?: { placementId?: string }) => Promise<unknown>;
  // Mesmo caso do AdMob (ver addPluginListener): a ponte pode
  // devolver o handle de forma síncrona.
  addListener?: (event: string, cb: () => void) => { remove: () => void } | Promise<{ remove: () => void }>;
};
function nativeUnityAds(): NativeUnityAdsPlugin | null {
  const w = window as unknown as {
    Capacitor?: { Plugins?: Record<string, unknown>; isNativePlatform?: () => boolean };
  };
  if (!w.Capacitor?.isNativePlatform?.()) return null;
  const plugin = w.Capacitor.Plugins?.["UnityAds"] as NativeUnityAdsPlugin | undefined;
  return plugin ?? null;
}

async function tryShowNativeUnityRewardedAd(
  gameId: string,
  placementId: string,
): Promise<{ ok: boolean; error?: string }> {
  const unity = nativeUnityAds();
  if (!unity?.initialize || !unity?.loadRewarded || !unity?.showRewarded)
    return { ok: false, error: tr("sem anúncio agora") };
  try {
    await withTimeout(unity.initialize({ gameId, testMode: false }), 15000);
    await withTimeout(unity.loadRewarded({ placementId }), 20000);
    // The reward counts ONLY on the plugin's reward event, which
    // must fire solely when Unity reports the show completed
    // (UnityAdsShowCompletionState.COMPLETED) — a dismissed or
    // failed show must not emit it, so it never credits a skipped ad.
    let earned = false;
    const handle = await addPluginListener(unity, "onUnityAdsReward", () => {
      earned = true;
    });
    await withTimeout(unity.showRewarded({ placementId }), 90000);
    safeRemoveListener(handle);
    return { ok: earned };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? tr(e.message) : tr("falha ao carregar o anúncio") };
  }
}

/** Small prize-wheel icon: eight colored segments, gold rim and hub —
 * the same wheel language as the Roleta screen, drawn as inline SVG so
 * it stays crisp at menu size. */
function RouletteIcon({ size }: { size: number }) {
  const colors = ["#f5c542", "#7c3aed", "#2563eb", "#0ea5e9", "#b97f10", "#a855f7", "#0369a1", "#dc2626"];
  const pt = (r: number, deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return `${(50 + r * Math.sin(rad)).toFixed(2)},${(50 - r * Math.cos(rad)).toFixed(2)}`;
  };
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className="shrink-0" style={{ filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.5))" }}>
      <circle cx="50" cy="50" r="48" fill="#150b26" stroke="#f5c542" strokeWidth="3" />
      {colors.map((c, i) => {
        const a1 = i * 45;
        const a2 = a1 + 45;
        return <path key={c} d={`M 50 50 L ${pt(45, a1)} A 45 45 0 0 1 ${pt(45, a2)} Z`} fill={c} opacity="0.92" />;
      })}
      <circle cx="50" cy="50" r="13" fill="#150b26" stroke="#f5c542" strokeWidth="2.5" />
      <circle cx="50" cy="50" r="4.5" fill="#f5c542" />
    </svg>
  );
}

function RouletteScreen({ state, back, toast, goRecharge }: { state: GameState; back: () => void; toast: (m: string) => void; goRecharge: () => void }) {
  const { profile } = state;
  const queryClient = useQueryClient();
  const rouletteQ = useQuery({
    queryKey: ["roulette", profile.id],
    queryFn: () => api.getRoulette({ profileId: profile.id }),
  });
  const data = rouletteQ.data;
  const prizes = data?.prizes ?? [];
  const spins = data?.spins ?? 0;
  const adLink = data?.adLink ?? "";
  // Versão 2.38: os IDs dos blocos são usados SÓ como argumento da
  // chamada do SDK nativo (AdMob primeiro, Unity Ads como segunda
  // rede) — nunca são renderizados na tela do jogador (IDs de
  // anúncio ficam visíveis só no Painel Admin).
  const admobUnitId = data?.admobRewardedUnitId ?? "ca-app-pub-6698872499975353/5942193320";
  const admobName = data?.admobRewardedName ?? tr("Roleta Premiada");
  // Unity Ads (Versão 2.43): segunda rede premiada — Game ID e
  // placement Rewarded vindos do servidor em getRoulette, com
  // fallback pros IDs reais do dono. Mesma regra do AdMob desde a
  // 2.38: os IDs são usados SÓ como argumento da chamada do SDK
  // nativo — nunca são renderizados na tela do jogador.
  const unityGameId = data?.unityGameId ?? "800494368";
  const unityPlacementId = data?.unityPlacementId ?? "BP_Rewarded_Android";
  const spinsPerAd = data?.spinsPerAd ?? 2;

  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [wonPrize, setWonPrize] = useState<RoulettePrizeT | null>(null);
  const [wonFragment, setWonFragment] = useState<FragmentAward | null>(null);
  const [adOpen, setAdOpen] = useState(false);
  const [adSecs, setAdSecs] = useState(5);
  const [nativeAdBusy, setNativeAdBusy] = useState(false);
  const [adDownloadOpen, setAdDownloadOpen] = useState(false);
  // Versão 2.49: tempo do anúncio na tela, medido no aparelho — o
  // servidor exige anúncio nativo assistido até o fim (ver watchAd).
  const adStartedAtRef = useRef(0);
  // Versão 2.49: só vira true quando um anúncio NATIVO real foi
  // assistido até o fim — a prévia simulada (só em host local de
  // teste) deixa false, e o servidor só credita a simulada quando a
  // variável GG_ALLOW_SIMULATED_ADS está ligada no servidor local.
  const adRealRef = useRef(false);
  const adNonceRef = useRef<string | undefined>(undefined);
  const spinTimer = useRef<number | undefined>(undefined);
  // v4.9 (auditoria): giro em andamento (pedido ou animação) — sair
  // da tela no meio cancelava o timer e o saldo nunca invalidava,
  // mostrando carteira velha com o prêmio já creditado no servidor.
  const spinInFlightRef = useRef(false);
  // Som da roleta (Versão 2.51): WebAudio gerado no código, sem arquivo
  // externo — um "tique" a cada segmento que passa e um sonzinho de
  // vitória quando ela para no prêmio. Tudo dentro de try/catch e só
  // toca se o som do jogo estiver ligado: se o áudio estiver mudo ou
  // o navegador bloquear, o giro e o prêmio continuam iguais, em silêncio.
  const rouletteAudioRef = useRef<AudioContext | null>(null);
  const rouletteSoundTimersRef = useRef<number[]>([]);
  const clearRouletteSounds = () => {
    for (const t of rouletteSoundTimersRef.current) window.clearTimeout(t);
    rouletteSoundTimersRef.current = [];
  };
  useEffect(
    () => () => {
      window.clearTimeout(spinTimer.current);
      clearRouletteSounds();
      if (spinInFlightRef.current) {
        spinInFlightRef.current = false;
        void queryClient.invalidateQueries({ queryKey: ["roulette", profile.id] });
        void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });
      }
    },
    // profile.id/queryClient estáveis durante a tela da roleta
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const rouletteAudio = (): AudioContext | null => {
    try {
      if (localStorage.getItem("gg-muted") === "1") return null;
      if (!rouletteAudioRef.current) rouletteAudioRef.current = new AudioContext();
      const ac = rouletteAudioRef.current;
      if (ac.state === "suspended") void ac.resume();
      return ac.state === "running" ? ac : null;
    } catch {
      return null;
    }
  };
  const playRouletteTick = () => {
    try {
      const ac = rouletteAudio();
      if (!ac) return;
      const t = ac.currentTime;
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "triangle";
      o.frequency.value = 1900;
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      o.connect(g).connect(ac.destination);
      o.start(t);
      o.stop(t + 0.04);
    } catch {
      // sem som, o giro continua igual
    }
  };
  const playRouletteWin = () => {
    try {
      const ac = rouletteAudio();
      if (!ac) return;
      const t = ac.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.type = "triangle";
        o.frequency.value = freq;
        const when = t + i * 0.1;
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(0.12, when + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 0.32);
        o.connect(g).connect(ac.destination);
        o.start(when);
        o.stop(when + 0.35);
      });
    } catch {
      // sem som, o prêmio continua igual
    }
  };
  // A roda gira com transition 5.5s cubic-bezier(0.12, 0.72, 0.06, 1):
  // para o tique acompanhar a velocidade (rápido no começo, espaçando
  // no fim), calcula em que instante a roda cruza cada fronteira de
  // segmento e agenda um tique para cada um — invertendo a curva de
  // easing por bissecção (a curva é monótona, então a inversão converge).
  const scheduleRouletteSounds = (startDeg: number, totalDeltaDeg: number, segDeg: number) => {
    clearRouletteSounds();
    if (segDeg <= 0 || totalDeltaDeg <= 0) return;
    const bezierYatX = (u: number) => {
      const cx = (t: number) => 3 * (1 - t) * (1 - t) * t * 0.12 + 3 * (1 - t) * t * t * 0.06 + t * t * t;
      const cy = (t: number) => 3 * (1 - t) * (1 - t) * t * 0.72 + 3 * (1 - t) * t * t * 1 + t * t * t;
      let lo = 0;
      let hi = 1;
      let t = u;
      for (let i = 0; i < 24; i++) {
        const x = cx(t);
        if (Math.abs(x - u) < 1e-4) break;
        if (x < u) lo = t;
        else hi = t;
        t = (lo + hi) / 2;
      }
      return cy(t);
    };
    const timeForProgress = (p: number) => {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 32; i++) {
        const mid = (lo + hi) / 2;
        if (bezierYatX(mid) < p) lo = mid;
        else hi = mid;
      }
      return ((lo + hi) / 2) * 5500;
    };
    const first = Math.floor(startDeg / segDeg) + 1;
    const last = Math.floor((startDeg + totalDeltaDeg) / segDeg);
    for (let k = first; k <= last; k++) {
      const p = (k * segDeg - startDeg) / totalDeltaDeg;
      if (p <= 0 || p >= 1) continue;
      rouletteSoundTimersRef.current.push(window.setTimeout(playRouletteTick, timeForProgress(p)));
    }
    // vitória junto com a revelação do prêmio (mesmo 5650ms do giro)
    rouletteSoundTimersRef.current.push(window.setTimeout(playRouletteWin, 5650));
  };

  useEffect(() => {
    if (!adOpen) return;
    setAdSecs(5);
    const iv = setInterval(() => setAdSecs((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(iv);
  }, [adOpen]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["roulette", profile.id] });
    void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });
  };

  const spin = useMutation({
    mutationFn: async () => api.spinRoulette({ profileId: profile.id }),
    onMutate: () => {
      spinInFlightRef.current = true;
    },
    onSuccess: (r) => {
      const current = rouletteQ.data?.prizes ?? [];
      if (current.length === 0) {
        // v4.9: prêmio foi sorteado/creditado no servidor mas a
        // lista local estava vazia — avisa e recarrega em vez de
        // engolir o giro em silêncio.
        spinInFlightRef.current = false;
        toast(tr("Seu giro foi registrado! Recarregando a roleta para mostrar o prêmio."));
        invalidate();
        return;
      }
      const seg = 360 / current.length;
      const center = r.prizeIndex * seg + seg / 2;
      // land the drawn segment's center on the top pointer, with a
      // small jitter inside the segment so stops don't look machined
      const jitter = (Math.random() * 2 - 1) * Math.max(0, seg / 2 - 7);
      const targetMod = (((-center + jitter) % 360) + 360) % 360;
      const currentMod = ((rotation % 360) + 360) % 360;
      const delta = (((targetMod - currentMod) % 360) + 360) % 360;
      setWonPrize(null);
      setWonFragment(null);
      setSpinning(true);
      setRotation(rotation + 5 * 360 + delta);
      // som do giro: um tique por segmento que passa (acompanhando a
      // desaceleração) e a vitória quando a roleta para no prêmio
      scheduleRouletteSounds(rotation, 5 * 360 + delta, seg);
      spinTimer.current = window.setTimeout(() => {
        spinInFlightRef.current = false;
        setSpinning(false);
        setWonPrize(r.prize);
        setWonFragment(r.fragment);
        invalidate();
      }, 5650);
    },
    onError: (e) => {
      spinInFlightRef.current = false;
      toast(e instanceof Error ? tr(e.message) : tr("Erro ao girar a roleta."));
    },
  });

  const claimDaily = useMutation({
    mutationFn: async () => api.claimRouletteDaily({ profileId: profile.id }),
    onSuccess: () => {
      toast(tr("Rodada grátis do dia coletada: +1 rodada!"));
      invalidate();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao coletar a rodada grátis.")),
  });

  const watchAd = useMutation({
    mutationFn: async () =>
      api.watchRouletteAd({
        profileId: profile.id,
        adNonce: adNonceRef.current,
        // Versão 2.49: as rodadas só são creditadas com anúncio real
        // no app (nativeAd) assistido até o fim (watchedMs) — o
        // servidor nega sem esses dois campos.
        nativeAd: adRealRef.current,
        watchedMs: adStartedAtRef.current
          ? Math.max(0, Date.now() - adStartedAtRef.current)
          : undefined,
      }),
    onSuccess: (r) => {
      setAdOpen(false);
      toast(tr("Anúncio premiado assistido: +{n} rodadas! ({a}/{b} anúncios nesta janela)", { n: spinsPerAd, a: r.adsUsed, b: r.adsLimit }));
      invalidate();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao registrar o anúncio.")),
  });

  // Assistir: no APK tenta primeiro o anúncio premiado REAL do
  // AdMob (bloco "Roleta Premiada", unit id vindo do servidor); se
  // o AdMob não carregar, tenta o Unity Ads (segunda rede, Game ID
  // + placement vindos do servidor). Versão 2.49: sem anúncio real
  // não há rodadas nem prévia simulada — no app, sem vídeo
  // carregado só aparece o aviso para tentar de novo; no site
  // aparece a tela de baixar o app; a prévia simulada só abre em
  // host local de teste. O crédito continua sendo o
  // watchRouletteAd do servidor, só após assistir até o fim, com
  // anúncio nativo confirmado.
  const startAd = async () => {
    adStartedAtRef.current = Date.now();
    if (nativeAdMob() || nativeUnityAds()) {
      setNativeAdBusy(true);
      const rAdMob = nativeAdMob()
        ? await tryShowNativeRewardedAd(admobUnitId).catch((e): { ok: boolean; error?: string } => ({
            ok: false,
            error: e instanceof Error ? tr(e.message) : tr("falha ao carregar o anúncio"),
          }))
        : { ok: false, error: tr("sem anúncio agora") };
      const rUnity =
        !rAdMob.ok && nativeUnityAds()
          ? await tryShowNativeUnityRewardedAd(unityGameId, unityPlacementId).catch((e): { ok: boolean; error?: string } => ({
              ok: false,
              error: e instanceof Error ? tr(e.message) : tr("falha ao carregar o anúncio"),
            }))
          : { ok: false, error: tr("sem anúncio agora") };
      setNativeAdBusy(false);
      if (rAdMob.ok || rUnity.ok) {
        adRealRef.current = true;
        watchAd.mutate();
        return;
      }
      // Mostra o motivo REAL de cada rede (ex.: "AdMob 3 (sem
      // inventário): No ad config.") para distinguir falta de
      // inventário (lado das contas) de erro de plugin.
      toast(tr("O anúncio não carregou agora. Tente de novo em alguns instantes."));
      return;
    }
    if (isLocalTestHost()) {
      adRealRef.current = false;
      adNonceRef.current = await requestAdNonce(profile.id, "roleta");
      // M-06 (v2.47): só abre o link do anunciante se a origem for
      // confiável (https:// válido) — origem desconhecida não abre.
      if (adLink && !openTrustedExternalLink(adLink)) {
        toast(tr("Link do anunciante inválido — não foi possível abrir a página."));
      }
      setAdOpen(true);
      return;
    }
    if (isNativeApp()) {
      toast(tr("O anúncio não está disponível neste aparelho agora. Atualize o app e tente de novo."));
      return;
    }
    setAdDownloadOpen(true);
  };

  const seg = prizes.length > 0 ? 360 / prizes.length : 0;
  const pt = (r: number, deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return { x: 100 + r * Math.sin(rad), y: 100 - r * Math.cos(rad) };
  };
  const playMinutes = Math.min(60, Math.max(0, Math.floor((data?.playSecondsIntoHour ?? 0) / 60)));
  const playPct = Math.min(100, ((data?.playSecondsIntoHour ?? 0) / 3600) * 100);
  const adsLeft = (data?.adsLimit ?? 15) - (data?.adsUsed ?? 0);
  const resetInMs = (data?.adsResetAt ?? 0) - Date.now();
  // v4.9: normaliza o total de minutos antes de separar h/min —
  // o resto arredondado para cima gerava "1h 60min".
  const resetTotalMin = resetInMs > 0 ? Math.ceil(resetInMs / 60000) : 0;
  const resetLabel =
    resetInMs > 0
      ? tr("libera de novo em {h}h {m}min", { h: Math.floor(resetTotalMin / 60), m: resetTotalMin % 60 })
      : "";

  const prizeLabel = (p: RoulettePrizeT) =>
    p.kind === "coins"
      ? tr("{n} moedas", { n: fmt(p.amount) })
      : p.kind === "fragment"
        ? tr(p.amount === 1 ? "{n} fragmento de taco" : "{n} fragmentos de taco", { n: fmt(p.amount) })
        : tr(p.amount === 1 ? "{n} diamante" : "{n} diamantes", { n: fmt(p.amount) });

  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <ScreenHeader title={tr("Roleta de Prêmios")} onBack={back} />
      <WalletRow state={state} goRecharge={goRecharge} />

      <div className="gg-panel gg-glow mt-4 p-4">
        <div className="flex items-center justify-center gap-2">
          <RouletteIcon size={26} />
          <p className="text-sm font-black tracking-wide text-[var(--dim)] uppercase">{tr("Suas rodadas")}</p>
        </div>
        <p className="gg-gold-text my-1 text-center text-6xl font-black tabular-nums">{spins}</p>

        {/* the wheel: equal segments, one per prize, each labeled with
            its prize; the rotating group eases out over ~5.5s onto the
            segment the server drew */}
        <div className="relative mx-auto mt-2 w-full max-w-[330px]">
          <div
            className="absolute top-[-6px] left-1/2 z-10 -translate-x-1/2"
            style={{
              width: 0,
              height: 0,
              borderLeft: "11px solid transparent",
              borderRight: "11px solid transparent",
              borderTop: "18px solid #f5c542",
              filter: "drop-shadow(0 3px 4px rgba(0,0,0,0.6))",
            }}
            aria-hidden
          />
          <svg viewBox="0 0 200 200" className="w-full" role="img" aria-label={tr("Roleta de prêmios")}>
            <circle cx="100" cy="100" r="99" fill="#0d061a" />
            <g
              style={{
                transform: `rotate(${rotation}deg)`,
                transformBox: "fill-box",
                transformOrigin: "center",
                transition: spinning ? "transform 5.5s cubic-bezier(0.12, 0.72, 0.06, 1)" : "none",
              }}
            >
              {prizes.map((p, i) => {
                const a1 = i * seg;
                const a2 = a1 + seg;
                const p1 = pt(96, a1);
                const p2 = pt(96, a2);
                const mid = a1 + seg / 2;
                const lp = pt(68, mid);
                const up = pt(50, mid);
                // segments on the lower half of the wheel get their
                // labels turned 180° — radial text there would
                // otherwise render upside down
                const flip = mid > 90 && mid < 270 ? 180 : 0;
                return (
                  <g key={p.id}>
                    <path
                      d={`M 100 100 L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A 96 96 0 ${seg > 180 ? 1 : 0} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} Z`}
                      fill={p.color}
                      stroke="#0d061a"
                      strokeWidth="1.5"
                    />
                    <text
                      x={lp.x}
                      y={lp.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      transform={`rotate(${mid + flip} ${lp.x} ${lp.y})`}
                      fill="#ffffff"
                      fontSize={prizes.length > 8 ? 12 : 15}
                      fontWeight="900"
                      style={{ paintOrder: "stroke", stroke: "rgba(0,0,0,0.5)", strokeWidth: 3 }}
                    >
                      {fmt(p.amount)}
                    </text>
                    <text
                      x={up.x}
                      y={up.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      transform={`rotate(${mid + flip} ${up.x} ${up.y})`}
                      fill="#ffffff"
                      fontSize={p.kind === "coins" ? 8.5 : p.kind === "fragment" ? 5.8 : 6.2}
                      fontWeight="800"
                      style={{ paintOrder: "stroke", stroke: "rgba(0,0,0,0.5)", strokeWidth: 2.5 }}
                    >
                      {p.kind === "coins" ? tr("MOEDAS") : p.kind === "fragment" ? tr("FRAGMENTO") : tr("DIAMANTES")}
                    </text>
                  </g>
                );
              })}
            </g>
            <circle cx="100" cy="100" r="97" fill="none" stroke="#f5c542" strokeWidth="2.5" />
            <circle cx="100" cy="100" r="27" fill="#150b26" stroke="#f5c542" strokeWidth="2" />
          </svg>
          <button
            type="button"
            className="gg-btn-gold gg-roulette-spin-btn absolute inset-0 m-auto flex h-[64px] min-h-0 w-[64px] items-center justify-center px-1 text-[11px] leading-none tracking-normal disabled:opacity-50"
            onClick={() => spin.mutate()}
            disabled={spinning || spin.isPending || spins <= 0}
            aria-label={spins > 0 ? tr("Girar a roleta ({n} rodadas disponíveis)", { n: spins }) : tr("Girar a roleta (sem rodadas disponíveis)")}
          >
            {spinning ? "…" : tr("GIRAR")}
          </button>
        </div>

        {wonPrize && !spinning && (
          <div className="gg-pop mx-auto mt-3 max-w-sm rounded-xl border border-[rgba(245,197,66,0.55)] bg-[rgba(245,197,66,0.12)] px-4 py-3 text-center" role="status">
            <p className="flex items-center justify-center gap-1.5 text-base font-black text-[var(--gold)]">
              <Sparkles size={17} aria-hidden /> {tr("Você ganhou {prize}!", { prize: prizeLabel(wonPrize) })}
            </p>
            <p className="mt-0.5 text-xs font-bold text-[var(--dim)]">{wonFragment ? tr("O fragmento já entrou no seu progresso.") : tr("O prêmio já entrou na sua carteira.")}</p>
            {wonFragment && <FragmentAwardCard award={wonFragment} />}
          </div>
        )}
        {spins <= 0 && !spinning && (
          <p className="mt-3 text-center text-xs font-bold text-[var(--dim)]">{tr("Sem rodadas agora — colete a rodada grátis do dia, jogue por 1h ou assista a um anúncio aqui embaixo.")}</p>
        )}
      </div>

      {/* earn spins: the three honest sources, each with its live state */}
      <div className="gg-panel mt-3 p-4">
        <h2 className="flex items-center gap-1.5 font-black">
          <Gift size={17} className="text-[var(--gold)]" aria-hidden />{tr("Ganhar rodadas")}</h2>
        <div className="mt-3 space-y-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[rgba(245,197,66,0.16)] text-[var(--gold)]">
              <CalendarCheck size={19} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black">{tr("Grátis do dia — +1 rodada")}</p>
              <p className="text-xs font-semibold text-[var(--dim)]">
                {data?.canClaimDaily ? tr("A rodada grátis de hoje está esperando por você.") : tr("Coletada hoje. A próxima chega amanhã.")}
              </p>
            </div>
            <button
              type="button"
              className="gg-btn-gold shrink-0 px-3 py-2 text-xs disabled:opacity-40 disabled:saturate-50"
              onClick={() => claimDaily.mutate()}
              disabled={!data?.canClaimDaily || claimDaily.isPending}
            >{data?.canClaimDaily ? tr("Coletar") : tr("Coletada")}</button>
          </div>

          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[rgba(168,85,247,0.18)] text-[var(--accent)]">
              <Clock size={19} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black">{tr("Tempo de jogo — +1 rodada a cada 1h")}</p>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/50" role="progressbar" aria-valuenow={Math.round(playPct)} aria-label={tr("Progresso até a próxima rodada de tempo de jogo")}>
                <div className="h-full rounded-full bg-gradient-to-r from-[#a855f7] to-[#f5c542]" style={{ width: `${playPct}%` }} />
              </div>
              <p className="mt-1 text-xs font-semibold text-[var(--dim)]">
                {playMinutes} {tr("de 60 min jogados — faltam {n} min para a próxima.", { n: Math.max(0, 60 - playMinutes) })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[rgba(37,99,235,0.22)] text-sky-300">
              <Clapperboard size={19} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black">{tr("Anúncio premiado — +{n} rodadas por anúncio", { n: spinsPerAd })}</p>
              <p className="text-xs font-semibold text-[var(--dim)]">
                {tr("Assista até o fim para ganhar {n} rodadas", { n: spinsPerAd })}
              </p>
              <p className="text-xs font-semibold text-[var(--dim)]">
                {tr("{a} de {b} anúncios nesta janela de 12h", { a: data?.adsUsed ?? 0, b: data?.adsLimit ?? 15 })}
                {adsLeft <= 0 && resetLabel ? ` — ${resetLabel}` : ""}
              </p>
            </div>
            <button
              type="button"
              className="gg-btn-primary shrink-0 px-3 py-2 text-xs disabled:opacity-50"
              onClick={() => void startAd()}
              disabled={adsLeft <= 0 || nativeAdBusy || watchAd.isPending}
              aria-label={tr("Assistir ao anúncio premiado {name} e ganhar {n} rodadas", { name: admobName, n: spinsPerAd })}
            >
              {nativeAdBusy ? tr("Carregando…") : tr("Assistir")}
            </button>
          </div>
        </div>
      </div>

      {/* prize table — prizes only; the chances are admin-only and
          are never shown to the player */}
      <div className="gg-panel mt-3 p-4">
        <h2 className="flex items-center gap-1.5 font-black">
          <Trophy size={17} className="text-[var(--gold)]" aria-hidden />{tr("Prêmios da roleta")}</h2>
        <ul className="mt-2.5 space-y-1.5">
          {prizes.map((p) => (
            <li key={p.id} className="flex items-center gap-2.5 rounded-lg bg-black/25 px-3 py-2">
              <span className="h-4 w-4 shrink-0 rounded-full border border-white/30" style={{ background: p.color }} aria-hidden />
              <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-black">
                {p.kind === "coins" ? (
                  <Coins size={15} className="shrink-0 text-[var(--gold)]" aria-hidden />
                ) : p.kind === "fragment" ? (
                  <Puzzle size={15} className="shrink-0 text-purple-300" aria-hidden />
                ) : (
                  <Gem size={15} className="shrink-0 text-sky-300" aria-hidden />
                )}
                <span className="truncate">{prizeLabel(p)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* ad break: in the APK the rewarded ad itself is shown by the
          native SDK (AdMob first, Unity Ads as the second network —
          see startAd); the simulated preview overlay below only opens
          on a local test host — on the live site the download-app
          panel opens instead, and the spins are only credited by the
          server after a real native ad ends */}
      {adOpen && (
        <RewardedAdOverlay
          blockName={admobName}
          rewardText={tr("Prêmio: {n} rodadas, só ao assistir até o fim.", { n: spinsPerAd })}
          secs={adSecs}
          totalSecs={5}
          countingText={tr("Suas {n} rodadas chegam em {s}s…", { n: spinsPerAd, s: adSecs })}
          collectLabel={tr("Coletar {n} rodadas", { n: spinsPerAd })}
          collecting={watchAd.isPending}
          onCollect={() => watchAd.mutate()}
          onClose={() => setAdOpen(false)}
          adLink={adLink || undefined}
        />
      )}
      {adDownloadOpen && <DownloadAppAdPanel onClose={() => setAdDownloadOpen(false)} />}
    </div>
  );
}

// ------------------------------------------------------------ Recarga ------
// Recarga: the wallet hub. BRL-priced packs (owner-priced in the
// Painel Admin) create real-money orders that credit only on payment
// confirmation; exchange packs convert between the two virtual
// currencies at fixed rates; free sources (daily, ads, missions, pass)
// sit one tap away. Versão 2.63: SÓ recargas — a Loja de Diamantes
// (tacos, skins, mesas, bolas, molduras, fotos) saiu daqui e continua
// só na Loja. Moedas/diamantes never convert back to money: no
// withdrawals, no betting.
function RechargeScreen({
  state,
  back,
  toast,
  go,
}: {
  state: GameState;
  back: () => void;
  toast: (m: string) => void;
  go: (s: Screen) => void;
}) {
  const { profile } = state;
  const queryClient = useQueryClient();
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });

  type PackId = ApiRequest<typeof api, "exchangePack">["packId"];
  const exchange = useMutation({
    mutationFn: async (pack: (typeof EXCHANGE_PACKS)[number]) =>
      api.exchangePack({ profileId: profile.id, packId: pack.id as PackId }),
    onSuccess: (_r, pack) => {
      toast(
        pack.getCurrency === "coins"
          ? tr("Recarga feita: +{n} moedas!", { n: fmt(pack.get) })
          : tr("Recarga feita: +{n} diamantes!", { n: fmt(pack.get) }),
      );
      invalidate();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro na recarga.")),
  });
  const daily = useMutation({
    mutationFn: async () => api.claimDaily({ profileId: profile.id }),
    onSuccess: (r) => {
      toast(
        r.gems > 0
          ? tr("Recompensa diária: +{n} moedas e +{g} diamantes!", { n: r.reward, g: r.gems })
          : tr("Recompensa diária: +{n} moedas!", { n: r.reward }),
      );
      invalidate();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao coletar.")),
  });

  // ------------------------------------------- recarga com dinheiro real --
  // BRL-priced packs, ready for the payment provider: buying creates an
  // order in "aguardando_pagamento" and credits NOTHING yet. The credit
  // lands when the payment is confirmed (provider webhook once the owner
  // connects the API keys; manual confirmation in the Painel Admin until
  // then). Prices come from the server — the owner edits them in the
  // Painel Admin, Recarga tab.
  const offersQ = useQuery({ queryKey: ["store-offers"], queryFn: () => api.getStoreOffers({}) });
  const ordersQ = useQuery({
    queryKey: ["my-orders", profile.id],
    queryFn: () => api.listMyOrders({ profileId: profile.id }),
  });
  const [orderDone, setOrderDone] = useState<{ id: number; title: string; amountCents: number; payLink: string; autoCheckout: boolean } | null>(null);
  const buyBrl = useMutation({
    mutationFn: async (packId: string) => api.createPurchaseOrder({ profileId: profile.id, packId }),
    onSuccess: (r) => {
      setOrderDone({ id: r.orderId, title: r.title, amountCents: r.amountCents, payLink: r.payLink, autoCheckout: r.autoCheckout });
      void queryClient.invalidateQueries({ queryKey: ["my-orders", profile.id] });
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao criar o pedido.")),
  });
  // Entrega automática (Versão 2.42): asks the server to confirm this
  // order at InfinitePay (payment_check). Only a confirmed payment
  // credits — the server answers what happened and we show it as-is.
  const verifyOrder = useMutation({
    mutationFn: async (orderId: number) => api.checkOrderPayment({ profileId: profile.id, orderId }),
    onSuccess: (r) => {
      toast(tr(r.message));
      if (r.credited) {
        invalidate();
        setOrderDone(null);
      }
      void queryClient.invalidateQueries({ queryKey: ["my-orders", profile.id] });
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao verificar o pagamento.")),
  });

  const brlPackCard = (pack: NonNullable<typeof offersQ.data>["packs"][number]) => (
    <div key={pack.id} className="gg-panel relative flex h-full flex-col items-center gap-1 p-3 text-center">
      {pack.tag && (
        <span className="gg-btn-gold absolute -top-2 left-1/2 z-10 -translate-x-1/2 px-2 py-0.5 text-[10px] whitespace-nowrap uppercase">
          {pack.tag.trim().toUpperCase() === "MELHOR VALOR" ? tr(pack.kind === "gemas" ? "MELHOR VALOR · DIAMANTES" : "MELHOR VALOR · MOEDAS") : tr(pack.tag)}
        </span>
      )}
      {pack.kind === "gemas" ? (
        <Gem size={34} className="mt-1 text-sky-300" aria-hidden />
      ) : (
        <Coins size={34} className="mt-1 text-[var(--gold)]" aria-hidden />
      )}
      {/* amount and unit on separate lines: "1.200 diamantes" on one
          no-wrap line was wider than the half-screen card and bled into
          the neighbouring card */}
      <span className="text-xl leading-none font-black tabular-nums">{fmt(pack.amount)}</span>
      <span className="text-[11px] leading-tight font-black tracking-widest text-[var(--dim)] uppercase">
        {tr(pack.kind === "gemas" ? "diamantes" : "moedas")}
      </span>
      {/* the bonus line always takes its slot — even when a pack has no
          bonus — so the amounts and the price buttons line up across the
          whole row instead of each card ending at a different height */}
      <span className={`text-xs font-black text-green-400 ${pack.bonus > 0 ? "" : "invisible"}`} aria-hidden={pack.bonus <= 0}>
        + {fmt(Math.max(pack.bonus, 1))} {tr("de bônus")}
      </span>
      <button
        type="button"
        className="gg-btn-gold mt-auto flex w-full items-center justify-center gap-1.5 px-3 pt-2 pb-2 text-sm disabled:opacity-45"
        onClick={() => buyBrl.mutate(pack.id)}
        disabled={buyBrl.isPending}
        aria-label={tr("Comprar {n} {unit} por {price}", {
          n: fmt(pack.amount + pack.bonus),
          unit: tr(pack.kind === "gemas" ? "diamantes" : "moedas"),
          price: fmtBrl(pack.priceCents),
        })}
      >
        <Banknote size={15} aria-hidden /> {fmtBrl(pack.priceCents)}
      </button>
    </div>
  );

  const orderStatus = (status: string) =>
    status === "pago"
      ? { label: tr("Pago"), cls: "text-green-400" }
      : status === "cancelado"
        ? { label: tr("Cancelado"), cls: "text-[var(--dim)]" }
        : { label: tr("Aguardando pagamento"), cls: "text-amber-300" };

  const packCard = (pack: (typeof EXCHANGE_PACKS)[number]) => {
    const afford = pack.payCurrency === "gems" ? profile.gems >= pack.pay : profile.coins >= pack.pay;
    return (
      <div key={pack.id} className="gg-panel relative flex h-full flex-col items-center gap-1 p-3 text-center">
        {pack.tag && (
          <span className="gg-btn-gold absolute -top-2 left-1/2 z-10 -translate-x-1/2 px-2 py-0.5 text-[10px] whitespace-nowrap uppercase">
            {pack.tag.trim().toUpperCase() === "MELHOR VALOR" ? tr(pack.getCurrency === "gems" ? "MELHOR VALOR · DIAMANTES" : "MELHOR VALOR · MOEDAS") : tr(pack.tag)}
          </span>
        )}
        {pack.getCurrency === "coins" ? (
          <Coins size={34} className="mt-1 text-[var(--gold)]" aria-hidden />
        ) : (
          <Gem size={34} className="mt-1 text-sky-300" aria-hidden />
        )}
        <span className="text-xl leading-none font-black tabular-nums">{fmt(pack.get)}</span>
        <span className="text-[11px] leading-tight font-black tracking-widest text-[var(--dim)] uppercase">
          {tr(pack.getCurrency === "coins" ? "moedas" : "diamantes")}
        </span>
        <button
          type="button"
          className={
            pack.payCurrency === "gems"
              ? "mt-auto flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-300/60 bg-sky-500/25 px-3 pt-2 pb-2 text-[13px] font-black text-sky-100 disabled:opacity-45"
              : "gg-btn-gold mt-auto flex w-full items-center justify-center gap-1.5 px-3 pt-2 pb-2 text-[13px] disabled:opacity-45"
          }
          onClick={() => exchange.mutate(pack)}
          disabled={exchange.isPending || !afford}
          aria-label={tr("Trocar {pay} {payUnit} por {get} {getUnit}", {
            pay: fmt(pack.pay),
            payUnit: tr(pack.payCurrency === "gems" ? "diamantes" : "moedas"),
            get: fmt(pack.get),
            getUnit: tr(pack.getCurrency === "coins" ? "moedas" : "diamantes"),
          })}
        >
          {pack.payCurrency === "gems" ? <Gem size={15} className="text-sky-300" /> : <Coins size={15} />}
          {fmt(pack.pay)}
          {!afford ? tr(" (sem saldo)") : ""}
        </button>
      </div>
    );
  };

  // Versão 2.63: título e descrição numa linha só cada — o título
  // "Recompensa diária" quebrava em 2 linhas no print do dono porque a
  // ação ("Coletada") apertava o texto. Título um pouco menor e ação
  // sempre encolhida (shrink-0) resolvem em 390px.
  const freeRow = (
    icon: React.ReactNode,
    title: string,
    desc: string,
    action: React.ReactNode,
  ) => (
    <div className="gg-panel flex items-center gap-3 p-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface2)] text-[var(--gold)]">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-snug font-black">{title}</span>
        <span className="block text-xs leading-snug font-semibold text-[var(--dim)]">{desc}</span>
      </span>
      {action}
    </div>
  );

  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <ScreenHeader title={tr("Recarga")} onBack={back} />

      <div className="gg-panel mt-4 grid grid-cols-2 gap-3 p-4">
        <div className="text-center">
          <p className="flex items-center justify-center gap-1.5 text-xs font-black tracking-wide text-[var(--dim)] uppercase">
            <Coins size={14} className="text-[var(--gold)]" aria-hidden />{tr("Moedas")}</p>
          <p className="gg-gold-text text-xl font-black tabular-nums">{fmt(profile.coins)}</p>
        </div>
        <div className="text-center">
          <p className="flex items-center justify-center gap-1.5 text-xs font-black tracking-wide text-[var(--dim)] uppercase">
            <Gem size={14} className="text-sky-300" aria-hidden />{tr("Diamantes")}</p>
          <p className="text-xl font-black text-sky-200 tabular-nums">{fmt(profile.gems)}</p>
        </div>
        <p className="col-span-2 text-center text-[11px] font-semibold text-[var(--dim)]">{tr("Moedas e diamantes são virtuais, valem só dentro do jogo e não podem ser sacados nem convertidos em dinheiro. A aposta online é só em moedas do jogo.")}</p>
      </div>

      <h2 className="mt-5 flex items-center gap-2 text-base font-black tracking-wide">
        <Banknote size={18} className="text-green-400" aria-hidden />{tr("Recarregar")}<span className="text-xs font-bold text-[var(--dim)]">{tr("— Pix, cartão ou boleto")}</span>
      </h2>
      {offersQ.isError && !offersQ.data ? (
        <QueryErrorState message={tr("Não foi possível carregar os pacotes.")} onRetry={() => void offersQ.refetch()} retrying={offersQ.isFetching} />
      ) : offersQ.isPending ? (
        <p className="mt-3 text-sm font-bold text-[var(--dim)]" role="status">{tr("Carregando pacotes…")}</p>
      ) : offersQ.data ? (
        <>
          <div className="mt-4 grid grid-cols-2 items-stretch gap-3 pt-1 min-[560px]:grid-cols-3">
            {offersQ.data.packs.filter((p) => p.kind === "gemas").map(brlPackCard)}
            {offersQ.data.packs.filter((p) => p.kind === "moedas").map(brlPackCard)}
          </div>
          <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed font-semibold text-[var(--dim)]">
            <CreditCard size={13} className="mt-0.5 shrink-0" aria-hidden />{tr("Ao tocar em comprar, seu pedido é criado como “aguardando pagamento” — nada é cobrado nem creditado ainda. Quando o pagamento for confirmado, o pacote cai na sua conta na hora.")}</p>
        </>
      ) : (
        <p className="mt-3 text-sm font-bold text-[var(--dim)]">{tr("Pacotes indisponíveis no momento.")}</p>
      )}

      {(ordersQ.data?.orders.length ?? 0) > 0 && (
        <>
          <h2 className="mt-5 flex items-center gap-2 text-base font-black tracking-wide">
            <Receipt size={18} className="text-[var(--accent)]" aria-hidden />{tr("Meus pedidos")}</h2>
          <div className="gg-panel mt-3 divide-y divide-[var(--border)]">
            {ordersQ.data!.orders.map((o) => {
              const st = orderStatus(o.status);
              return (
                <div key={o.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{orderTitle(o.title)}</p>
                    <p className="text-[11px] font-semibold text-[var(--dim)]">
                      {tr("Pedido #{id}", { id: o.id })} • {new Date(o.createdAt).toLocaleDateString(getLocale())}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-black tabular-nums">{fmtBrl(o.amountCents)}</p>
                    <p className={`text-[11px] font-black ${st.cls}`}>{st.label}</p>
                    {/* M-06 (v2.47): o link de pagamento só renderiza se
                        a origem for confiável (InfinitePay / jogo). */}
                    {o.status === "aguardando_pagamento" && isTrustedPayLink(o.payLink) && (
                      <a
                        href={o.payLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-black text-[var(--gold)] underline"
                        aria-label={tr("Pagar o pedido {id}: {title}", { id: o.id, title: orderTitle(o.title) })}
                      >
                        <ExternalLink size={11} aria-hidden />{tr("Pagar agora")}</a>
                    )}
                    {o.status === "aguardando_pagamento" && o.autoCheckout && (
                      <button
                        type="button"
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-black text-green-400 underline disabled:opacity-45"
                        onClick={() => verifyOrder.mutate(o.id)}
                        disabled={verifyOrder.isPending}
                        aria-label={tr("Verificar o pagamento do pedido {id}: {title}", { id: o.id, title: orderTitle(o.title) })}
                      >
                        <RefreshCw size={11} aria-hidden />{tr("Já paguei — verificar")}</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {orderDone && (
        <Modal title={tr("Pedido criado")} onClose={() => setOrderDone(null)}>
          <div className="space-y-3 text-center">
            <Receipt size={40} className="mx-auto text-[var(--gold)]" aria-hidden />
            <p className="font-black">
              {tr("Pedido #{id}", { id: orderDone.id })} — {orderDone.title}
            </p>
            <p className="text-2xl font-black text-[var(--gold)] tabular-nums">{fmtBrl(orderDone.amountCents)}</p>
            <p className="rounded-xl border border-amber-300/50 bg-amber-400/10 px-3 py-2 text-sm font-bold text-amber-200">{tr("Status: aguardando pagamento")}</p>
            {/* M-06 (v2.47): o link de pagamento só renderiza se a origem
                for confiável (InfinitePay / jogo). Link presente mas de
                origem desconhecida mostra aviso em vez do botão. */}
            {isTrustedPayLink(orderDone.payLink) ? (
              <>
                <p className="text-sm leading-relaxed font-semibold text-[var(--dim)]">
                  {orderDone.autoCheckout
                    ? tr("Toque abaixo para abrir a página de pagamento da InfinitePay. Assim que o pagamento for confirmado, seu pacote cai na conta automaticamente — se já pagou, toque em verificar.")
                    : tr("Toque abaixo para abrir a página de pagamento. Quando o pagamento for confirmado, seu pacote é creditado e o pedido aparece como “Pago” aqui na Recarga.")}
                </p>
                <a
                  href={orderDone.payLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gg-btn-gold flex w-full items-center justify-center gap-1.5 px-4 py-3"
                  aria-label={tr("Ir para o pagamento do pedido {id}", { id: orderDone.id })}
                >
                  <ExternalLink size={16} aria-hidden />{tr("Ir para o pagamento")}</a>
                {orderDone.autoCheckout && (
                  <button
                    type="button"
                    className="gg-btn-primary flex w-full items-center justify-center gap-1.5 px-4 py-3 disabled:opacity-45"
                    onClick={() => verifyOrder.mutate(orderDone.id)}
                    disabled={verifyOrder.isPending}
                    aria-label={tr("Verificar o pagamento do pedido {id}", { id: orderDone.id })}
                  >
                    <RefreshCw size={16} aria-hidden />{tr("Já paguei — verificar agora")}</button>
                )}
              </>
            ) : orderDone.payLink ? (
              <p className="rounded-xl border border-red-300/50 bg-red-400/10 px-3 py-2 text-sm font-bold text-red-200">{tr("Link de pagamento inválido — não abra nenhum link fora do jogo. Fale com o suporte.")}</p>
            ) : (
              <p className="text-sm leading-relaxed font-semibold text-[var(--dim)]">{tr("A cobrança abre assim que a API de pagamento for conectada ao jogo. Quando o pagamento for confirmado, seu pacote é creditado automaticamente — e o pedido aparece como “Pago” aqui na Recarga.")}</p>
            )}
            <button
              type="button"
              className={`${isTrustedPayLink(orderDone.payLink) ? "gg-btn-ghost" : "gg-btn-gold"} w-full px-4 py-3`}
              onClick={() => setOrderDone(null)}
            >{tr("Entendi")}</button>
          </div>
        </Modal>
      )}

      {/* Versão 2.63: as duas trocas viraram UMA seção "Trocar moedas",
          com os dois grupos — receber moedas (paga com diamantes) e
          receber diamantes (paga com moedas). Mesmos pacotes, preços e
          regras de antes; só a organização mudou. */}
      <h2 className="mt-5 flex items-center gap-2 text-base font-black tracking-wide">
        <ArrowLeftRight size={18} className="text-[var(--accent)]" aria-hidden />{tr("Trocar moedas")}</h2>
      <p className="mt-2 flex items-center gap-1.5 text-[13px] font-black text-[var(--dim)]">
        <Coins size={15} className="text-[var(--gold)]" aria-hidden />{tr("Receber moedas")}<span className="text-xs font-bold">— {tr("pague com diamantes")}</span>
      </p>
      <div className="mt-3 grid grid-cols-1 items-stretch gap-3 pt-1 min-[420px]:grid-cols-3">
        {EXCHANGE_PACKS.filter((p) => p.getCurrency === "coins").map(packCard)}
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-[13px] font-black text-[var(--dim)]">
        <Gem size={15} className="text-sky-300" aria-hidden />{tr("Receber diamantes")}<span className="text-xs font-bold">— {tr("pague com moedas")}</span>
      </p>
      <div className="mt-3 grid grid-cols-1 items-stretch gap-3 pt-1 min-[420px]:grid-cols-3">
        {EXCHANGE_PACKS.filter((p) => p.getCurrency === "gems").map(packCard)}
      </div>

      <h2 className="mt-5 flex items-center gap-2 text-base font-black tracking-wide">
        <Gift size={18} className="text-[var(--accent)]" aria-hidden />{tr("Ganhar grátis")}</h2>
      <div className="mt-3 space-y-2">
        {freeRow(
          <CalendarCheck size={22} aria-hidden />,
          tr("Recompensa diária"),
          state.canClaimDaily ? tr("Disponível agora: moedas grátis todo dia.") : tr("Já coletada hoje — volte amanhã."),
          state.canClaimDaily ? (
            <button type="button" className="gg-btn-gold shrink-0 px-3 py-2 text-sm" onClick={() => daily.mutate()} disabled={daily.isPending}>{tr("Coletar")}</button>
          ) : (
            <span className="flex shrink-0 items-center gap-1 text-sm font-black text-green-400">
              <Check size={15} />{tr("Coletada")}</span>
          ),
        )}
        {freeRow(
          <Clapperboard size={22} aria-hidden />,
          tr("Assistir e Ganhar"),
          tr("Anúncios premiados que pagam moedas, diamantes e a Pele do Dragão do Fogo."),
          <button type="button" className="gg-btn-primary shrink-0 px-3 py-2 text-sm" onClick={() => go("ads")}>{tr("Assistir")}</button>,
        )}
        {freeRow(
          <Target size={22} aria-hidden />,
          tr("Missões"),
          tr("Missões diárias e semanais pagam moedas a cada objetivo."),
          <button type="button" className="gg-btn-primary shrink-0 px-3 py-2 text-sm" onClick={() => go("missions")}>{tr("Ver missões")}</button>,
        )}
        {freeRow(
          <Crown size={22} aria-hidden />,
          tr("Passe de Elite"),
          tr("Jogue partidas, suba de nível no passe e resgate moedas e diamantes."),
          <button type="button" className="gg-btn-primary shrink-0 px-3 py-2 text-sm" onClick={() => go("passe")}>{tr("Abrir passe")}</button>,
        )}
      </div>

      <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs font-semibold text-[var(--dim)]">
        <ArrowLeftRight size={13} aria-hidden />{tr("As trocas são instantâneas e ficam registradas no extrato do seu perfil.")}</p>
    </div>
  );
}

// --------------------------------------------------------- Passe de Elite --
// Season pass: match points climb 10 tiers; each tier pays a free-track
// reward and, for Elite owners, a bigger elite-track reward (diamantes and
// the exclusive Moldura Elite / Taco Elite GG).
function PassScreen({
  state,
  back,
  toast,
  goRecharge,
}: {
  state: GameState;
  back: () => void;
  toast: (m: string) => void;
  goRecharge: () => void;
}) {
  const { profile } = state;
  const queryClient = useQueryClient();
  const passQ = useQuery({ queryKey: ["pass", profile.id], queryFn: () => api.getPass({ profileId: profile.id }) });
  const pass = passQ.data;

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });
    void queryClient.invalidateQueries({ queryKey: ["pass", profile.id] });
  };

  const buyElite = useMutation({
    mutationFn: async () => api.buyElitePass({ profileId: profile.id }),
    onSuccess: () => {
      toast(tr("Passe de Elite ativado! A trilha Elite está liberada."));
      invalidateAll();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao ativar o Passe de Elite.")),
  });
  // real-money route: creates an order in "aguardando_pagamento"; the pass
  // activates when the payment is confirmed (see createPurchaseOrder)
  const [eliteOrder, setEliteOrder] = useState<{ id: number; amountCents: number; payLink: string; autoCheckout: boolean } | null>(null);
  const buyEliteBrl = useMutation({
    mutationFn: async () => api.createPurchaseOrder({ profileId: profile.id, packId: "passe-elite" }),
    onSuccess: (r) => {
      setEliteOrder({ id: r.orderId, amountCents: r.amountCents, payLink: r.payLink, autoCheckout: r.autoCheckout });
      toast(tr("Pedido #{id} criado: Passe de Elite por {price} — aguardando pagamento.", { id: r.orderId, price: fmtBrl(r.amountCents) }));
      void queryClient.invalidateQueries({ queryKey: ["my-orders", profile.id] });
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao criar o pedido do Passe de Elite.")),
  });
  // Entrega automática (Versão 2.42): confirms the pass order at
  // InfinitePay; on a confirmed payment the pass activates on the spot.
  const verifyEliteOrder = useMutation({
    mutationFn: async (orderId: number) => api.checkOrderPayment({ profileId: profile.id, orderId }),
    onSuccess: (r) => {
      toast(tr(r.message));
      if (r.credited) {
        setEliteOrder(null);
        invalidateAll();
      }
      void queryClient.invalidateQueries({ queryKey: ["my-orders", profile.id] });
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao verificar o pagamento.")),
  });
  const claim = useMutation({
    mutationFn: async (v: { tier: number; track: "free" | "elite" }) =>
      api.claimPassReward({ profileId: profile.id, tier: v.tier, track: v.track }),
    onSuccess: (_r, v) => {
      toast(tr("Recompensa do nível {n} resgatada!", { n: v.tier }));
      invalidateAll();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao resgatar.")),
  });

  const rewardLabel = (r: (typeof PASS_TIERS)[number]["free"]) => {
    const parts: string[] = [];
    if (r.coins) parts.push(tr("{n} moedas", { n: fmt(r.coins) }));
    if (r.gems) parts.push(tr("{n} diamantes", { n: fmt(r.gems) }));
    if (r.itemId) parts.push(itemName(itemById(r.itemId)));
    return parts.join(" + ");
  };
  // Versão 2.31: every tier shows the THUMBNAIL of what the player
  // actually wins — the item's own art, avatar badge or 3D still —
  // not just a generic crown over the text (owner request). Coins and
  // gems ride along as small chips beside the item's miniature.
  const rewardThumb = (r: (typeof PASS_TIERS)[number]["free"]) => {
    const parts: React.ReactNode[] = [];
    if (r.itemId) {
      const item = itemById(r.itemId);
      const img = ITEM_IMAGES[item.id];
      parts.push(
        img ? (
          <span
            key="item"
            className={`flex h-12 ${item.category === "tacos" ? "w-[72px]" : "w-12"} shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--border)]`}
            style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}
          >
            <img src={img} alt={tr("Miniatura de {name}", { name: itemName(item) })} className="h-full w-full object-contain" loading="lazy" />
          </span>
        ) : item.category === "avatares" && item.avatarKey ? (
          <AvatarBadge key="item" avatarKey={item.avatarKey} size={44} />
        ) : item.category === "molduras" ? (
          <AvatarBadge key="item" avatarKey={profile.avatar} size={44} frame={item.frameCss ?? "transparent"} frameArt={item.frameArt} crown={item.crown ?? false} christmas={item.christmas ?? false} photoUrl={profile.photoUrl} />
        ) : item.category === "efeitos" ? (
          <span key="item" className="block h-12 w-[74px] shrink-0 overflow-hidden rounded-xl border border-[var(--border)]" style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}>
            <FxTrailPreview item={item} height={48} />
          </span>
        ) : (
          <span key="item" className="block h-12 w-[74px] shrink-0 overflow-hidden rounded-xl border border-[var(--border)]">
            <ItemPreviewLazy item={item} height={48} spin={false} wide />
          </span>
        ),
      );
    }
    if (r.coins) {
      parts.push(
        <span key="coins" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/40" title={tr("{n} moedas", { n: fmtExact(r.coins, getLocale()) })}>
          <Coins size={19} className="text-[var(--gold)]" aria-hidden />
        </span>,
      );
    }
    if (r.gems) {
      parts.push(
        <span key="gems" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/40" title={tr("{n} diamantes", { n: fmtExact(r.gems, getLocale()) })}>
          <Gem size={19} className="text-sky-300" aria-hidden />
        </span>,
      );
    }
    if (parts.length === 0) {
      parts.push(<Coins key="coins" size={22} className="text-[var(--gold)]" aria-hidden />);
    }
    return <span className="flex flex-wrap items-center justify-center gap-1.5">{parts}</span>;
  };

  // the pass itself — name, season label, banner and tier rewards —
  // comes from the server configuration (the owner edits all of it in
  // the Painel Admin); the built-in PASSE DRAGON tiers are only the
  // fallback while the state loads
  const tiers: (typeof PASS_TIERS)[number][] = pass?.tiers ?? PASS_TIERS;
  const passName = pass?.name ?? tr("PASSE DRAGON");
  const seasonLabel = pass?.seasonLabel ?? tr("Primeira Temporada");
  const points = pass?.points ?? 0;
  const maxPoints = tiers[tiers.length - 1]?.points ?? 4000;
  const pct = Math.min(100, Math.round((points / maxPoints) * 100));
  const claimedFree = new Set(pass?.claimedFree ?? []);
  const claimedElite = new Set(pass?.claimedElite ?? []);
  const eliteOwned = pass?.eliteOwned ?? false;
  const elitePrice = pass?.elitePrice ?? 450;

  const trackCell = (tierDef: (typeof PASS_TIERS)[number], track: "free" | "elite") => {
    const reward = track === "elite" ? tierDef.elite : tierDef.free;
    const claimedSet = track === "elite" ? claimedElite : claimedFree;
    const isClaimed = claimedSet.has(tierDef.tier);
    const unlocked = points >= tierDef.points;
    const lockedByPass = track === "elite" && !eliteOwned;
    return (
      <div
        className="flex flex-1 flex-col items-center gap-1 rounded-xl border p-2.5 text-center"
        style={{
          borderColor: track === "elite" ? "rgba(245,197,66,0.45)" : "var(--border)",
          background: track === "elite" ? "rgba(245,197,66,0.07)" : "rgba(0,0,0,0.25)",
          opacity: unlocked || isClaimed ? 1 : 0.65,
        }}
      >
        <span className="text-[10px] font-black tracking-wide uppercase" style={{ color: track === "elite" ? "var(--gold)" : "var(--dim)" }}>
          {track === "elite" ? "Elite" : tr("Grátis")}
        </span>
        {rewardThumb(reward)}
        <span className="text-[11px] leading-tight font-black">{rewardLabel(reward)}</span>
        {isClaimed ? (
          <span className="flex items-center gap-1 text-[11px] font-black text-green-400">
            <Check size={12} /> {tr("Resgatado")}
          </span>
        ) : lockedByPass ? (
          <span className="flex items-center gap-1 text-[11px] font-bold text-[var(--dim)]">
            <Lock size={11} />{tr("Passe de Elite")}</span>
        ) : unlocked ? (
          <button
            type="button"
            className={track === "elite" ? "gg-btn-gold px-2.5 py-1 text-[11px]" : "gg-btn-primary px-2.5 py-1 text-[11px]"}
            onClick={() => claim.mutate({ tier: tierDef.tier, track })}
            disabled={claim.isPending}
            aria-label={tr("Resgatar recompensa {track} do nível {n}: {label}", { track: track === "elite" ? "Elite" : tr("grátis"), n: tierDef.tier, label: rewardLabel(reward) })}
          >{tr("Resgatar")}</button>
        ) : (
          <span className="flex items-center gap-1 text-[11px] font-bold text-[var(--dim)]">
            <Lock size={11} /> {fmt(tierDef.points)} pts
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <ScreenHeader title={passName} onBack={back} />
      <WalletRow state={state} goRecharge={goRecharge} />

      {pass?.banner === "dragon" && (
        <div className="relative mt-4">
          <img
            src={PASSE_DRAGON_BANNER}
            alt={`${passName} — ${tr(seasonLabel)}`}
            className="w-full rounded-2xl border border-[rgba(245,197,66,0.45)] object-cover shadow-[0_10px_32px_rgba(0,0,0,0.5)]"
          />
          {getLang() === "en" && (
            <span className="absolute bottom-2 left-2 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-black tracking-wide text-[var(--gold)] uppercase">
              {passName} — {tr(seasonLabel)}
            </span>
          )}
        </div>
      )}

      <div className="gg-panel gg-glow mt-4 p-4" style={{ borderColor: "rgba(245,197,66,0.55)" }}>
        <p className="flex items-center gap-2 text-sm font-black tracking-wide text-[var(--dim)] uppercase">
          <Crown size={17} className="text-[var(--gold)]" aria-hidden /> {tr(seasonLabel)} — {tr("seus pontos")}
        </p>
        <p className="gg-gold-text my-1 text-5xl font-black tabular-nums">{fmt(points)}</p>
        <div className="h-3 overflow-hidden rounded-full bg-black/50" role="progressbar" aria-valuenow={pct} aria-label={tr("Progresso do Passe de Elite")}>
          <div className="h-full rounded-full bg-gradient-to-r from-[#a855f7] to-[#f5c542]" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1.5 text-xs font-bold text-[var(--dim)]">{tr("Vitória vale 100 pts, derrota 40 pts e cada bola encaçapada +5 pts. Jogue partidas para subir de nível.")}</p>
        {passQ.isError && !pass ? (
          <QueryErrorState message={tr("Não foi possível carregar o Passe de Elite.")} onRetry={() => void passQ.refetch()} retrying={passQ.isFetching} />
        ) : passQ.isPending ? (
          <p className="mt-3 text-sm font-bold text-[var(--dim)]" role="status">{tr("Carregando o passe…")}</p>
        ) : eliteOwned ? (
          <p className="mt-3 flex items-center gap-1.5 text-sm font-black text-[var(--gold)]">
            <Crown size={16} aria-hidden />{tr("Passe de Elite ativo — trilha Elite liberada!")}</p>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="gg-btn-gold flex items-center gap-1.5 px-4 py-2.5 text-sm disabled:opacity-45"
              onClick={() => buyElite.mutate()}
              disabled={buyElite.isPending || profile.gems < elitePrice}
            >
              <Crown size={16} />{tr("Ativar o Elite —")}<Gem size={14} className="text-sky-700" /> {fmt(elitePrice)} {tr("diamantes")}
            </button>
            <button
              type="button"
              className="gg-btn-ghost flex items-center gap-1.5 px-4 py-2.5 text-sm disabled:opacity-45"
              onClick={() => buyEliteBrl.mutate()}
              disabled={buyEliteBrl.isPending}
            >
              <CreditCard size={16} /> {tr("ou")} {fmtBrl(pass?.elitePriceBrl ?? 2490)} {tr("no Pix/cartão")}
            </button>
            {profile.gems < elitePrice && (
              <button type="button" className="text-sm font-black text-sky-300 underline" onClick={goRecharge}>{tr("Faltam diamantes? Ir para a Recarga")}</button>
            )}
          </div>
        )}
        {eliteOrder && (
          <div className="mt-3 rounded-xl border border-amber-300/50 bg-amber-400/10 px-3 py-2.5 text-left">
            <p className="text-sm font-bold text-amber-200">
              {tr("Pedido #{id} — Passe de Elite por {price}: aguardando pagamento.", { id: eliteOrder.id, price: fmtBrl(eliteOrder.amountCents) })}
              {tr("O passe ativa assim que o pagamento for confirmado.")}
            </p>
            {/* M-06 (v2.47): o link de pagamento só renderiza se a origem
                for confiável (InfinitePay / jogo). */}
            {isTrustedPayLink(eliteOrder.payLink) && (
              <a
                href={eliteOrder.payLink}
                target="_blank"
                rel="noopener noreferrer"
                className="gg-btn-gold mt-2 inline-flex items-center gap-1.5 px-4 py-2 text-sm"
                aria-label={tr("Ir para o pagamento do Passe de Elite")}
              >
                <ExternalLink size={15} aria-hidden />{tr("Ir para o pagamento")}</a>
            )}
            {eliteOrder.autoCheckout && (
              <button
                type="button"
                className="gg-btn-primary ml-2 inline-flex items-center gap-1.5 px-4 py-2 text-sm disabled:opacity-45"
                onClick={() => verifyEliteOrder.mutate(eliteOrder.id)}
                disabled={verifyEliteOrder.isPending}
                aria-label={tr("Verificar o pagamento do Passe de Elite")}
              >
                <RefreshCw size={15} aria-hidden />{tr("Já paguei — verificar")}</button>
            )}
          </div>
        )}
      </div>

      <div className="mt-4 space-y-2">
        {tiers.map((tierDef) => {
          const unlocked = points >= tierDef.points;
          return (
            <div key={tierDef.tier} className="gg-panel flex items-stretch gap-2 p-2.5">
              <div className="flex w-14 shrink-0 flex-col items-center justify-center">
                <span
                  className="flex h-10 w-10 items-center justify-center rounded-full text-base font-black"
                  style={{
                    background: unlocked ? "linear-gradient(180deg,#ffd964,#d99a06)" : "rgba(255,255,255,0.08)",
                    color: unlocked ? "#3a2703" : "var(--dim)",
                  }}
                >
                  {tierDef.tier}
                </span>
                <span className="mt-1 text-[10px] font-black text-[var(--dim)] tabular-nums">{fmt(tierDef.points)} pts</span>
              </div>
              {trackCell(tierDef, "free")}
              {trackCell(tierDef, "elite")}
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-center text-xs font-semibold text-[var(--dim)]">
        {tr("Itens do {passName}:", { passName })} {" "}
        {tiers
          .flatMap((t) => [
            ...(t.free.itemId ? [tr("{name} (Grátis, nível {n})", { name: itemName(itemById(t.free.itemId)), n: t.tier })] : []),
            ...(t.elite.itemId ? [tr("{name} (Elite, nível {n})", { name: itemName(itemById(t.elite.itemId)), n: t.tier })] : []),
          ])
          .join(" • ")}{" "}
        {tr("— itens que não estão à venda na loja.")}
      </p>
    </div>
  );
}

// ---------- Versão 2.55: perfil igual à foto de referência ----------
// Cartões bem redondos (gg-card-round), avatar com coroa e louros
// dourados, bola 8 decorativa, barra de moedas/gemas com "+", taco
// usado, medalhas | troféus, estatísticas — na mesma ordem da foto.
// Os componentes abaixo são compartilhados entre o "Meu perfil" e o
// card de outro jogador (PlayerCardModal), para os dois terem o mesmo
/** Avatar do perfil (Versão 2.57): o dono achou a coroa e os louros
 * dourados feios em volta da foto — removidos por completo, junto com o
 * `LaurelBranch`. No lugar, um anel fino em gradiente dourado→roxo,
 * limpo e elegante, com um brilho suave; a foto/avatar é o destaque.
 * A moldura equipada (frame) continua aparecendo como a cor do anel —
 * sem coroa nem louros desenhados por cima. */
function ProfileAvatar({
  avatarKey,
  photoUrl,
  frame,
  frameArt,
  size = 76,
}: {
  avatarKey: string;
  photoUrl?: string;
  frame?: string;
  /** Arte desenhada da moldura equipada, em volta da foto/avatar. */
  frameArt?: FrameArtKind;
  size?: number;
}) {
  const hasFrame = frame !== undefined && frame !== "transparent";
  const ring = hasFrame
    ? `linear-gradient(135deg, #ffffff 0%, ${frame} 45%, ${frame} 100%)`
    : "linear-gradient(135deg, #fff3c4 0%, #f5c542 32%, #a855f7 68%, #7c3aed 100%)";
  // Foto do jogo (Versão 2.59b): a foto é quadrada e tem escrita na
  // faixa de baixo — no círculo a escrita era cortada. Foto equipada
  // aparece num quadro arredondado-quadrado, com a foto inteira.
  // Avatar comum e foto enviada continuam redondos, como antes.
  const isGamePhoto = avatarKey.startsWith("foto-") && !!AVATAR_IMAGES[avatarKey];
  // v5.5: com moldura desenhada (anel circular) a foto recorta em
  // círculo e a arte centra com miolo = diâmetro externo do anel;
  // margem reserva o transbordo da coroa/placa VIP/Neon.
  const framed = !!frameArt && frameArt !== "none";
  const photoFrame = frameArt === "vip" || frameArt === "neon-gg";
  const outer = size + 6;
  const frameSize = photoFrame ? Math.round(outer * 1.08) : outer + 8;
  const overflow = photoFrame
    ? `${Math.ceil(((frameArt === "vip" ? 1.51 : 1.34) * frameSize - outer) / 2) + 2}px ${Math.ceil(outer * 0.19) + 2}px`
    : framed
      ? 4
      : undefined;
  return (
    <span
      className={`relative inline-flex shrink-0 ${isGamePhoto && !framed ? "rounded-[22px]" : "rounded-full"}`}
      style={{
        width: size + 6,
        height: size + 6,
        padding: 3,
        margin: overflow,
        background: ring,
        boxShadow: "0 0 18px rgba(245,197,66,0.28), 0 4px 14px rgba(0,0,0,0.5)",
      }}
    >
      <span className={`block overflow-hidden ${isGamePhoto && !framed ? "rounded-[19px]" : "rounded-full"}`} style={{ width: size, height: size }}>
        {isGamePhoto ? (
          <img
            src={AVATAR_IMAGES[avatarKey]!}
            alt={tr("Foto de perfil do jogo")}
            className="block h-full w-full object-cover object-center"
            style={{ width: size, height: size }}
          />
        ) : (
          <AvatarBadge avatarKey={avatarKey} photoUrl={photoUrl} frame="transparent" size={size} />
        )}
      </span>
      {frameArt && frameArt !== "none" && (
        <span
          aria-hidden
          className="pointer-events-none absolute"
          style={{
            left: "50%",
            top: "50%",
            width: frameSize,
            height: frameSize,
            transform: "translate(-50%, -50%)",
          }}
        >
          <FrameArt kind={frameArt} size={frameSize} />
        </span>
      )}
    </span>
  );
}

/** Bola 8 decorativa com taco atravessado, como na foto de referência. */
function EightBallDecor({ size = 84 }: { size?: number }) {
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-hidden>
      <div
        className="absolute rounded-full"
        style={{
          width: size * 1.45,
          height: 7,
          background: "linear-gradient(90deg,#8a5a1e,#f5c542 45%,#7c4a12)",
          transform: "rotate(-38deg)",
          left: -size * 0.22,
          top: size * 0.6,
          borderRadius: 4,
          boxShadow: "0 2px 6px rgba(0,0,0,0.5)",
        }}
      />
      <div
        className="absolute inset-0 rounded-full"
        style={{
          background: "radial-gradient(circle at 32% 28%, #6b7280, #050505 52%, #111)",
          boxShadow: "0 8px 20px rgba(0,0,0,0.65), inset 0 -4px 10px rgba(0,0,0,0.8)",
        }}
      >
        <div
          className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white font-black text-black"
          style={{ width: size * 0.46, height: size * 0.46, fontSize: size * 0.3 }}
        >
          8
        </div>
      </div>
    </div>
  );
}

/** Botão de Like (popularidade): coração + contagem. No próprio perfil
 * mostra só a contagem recebida (sem curtir a si mesmo). */
function LikeButton({
  count,
  liked,
  isOwn,
  busy,
  onToggle,
}: {
  count: number;
  liked: boolean;
  isOwn: boolean;
  busy: boolean;
  onToggle?: () => void;
}) {
  const active = liked || isOwn;
  return (
    <button
      type="button"
      className="flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-black/35 px-3 py-1.5 text-sm font-black"
      disabled={isOwn || busy}
      onClick={onToggle}
      aria-label={isOwn ? tr("{n} curtidas recebidas", { n: fmtExact(count, getLocale()) }) : liked ? tr("Remover curtida") : tr("Curtir este perfil")}
      title={isOwn ? tr("Sua popularidade — outros jogadores curtem seu perfil") : liked ? tr("Você já curtiu — toque para remover") : tr("Curtir este perfil")}
    >
      <Heart size={17} className={active ? "text-[#f5c542]" : "text-[var(--dim)]"} fill={active ? "#f5c542" : "none"} aria-hidden />
      <span className={active ? "text-[#f5c542]" : "text-[var(--dim)]"}>{fmt(count)}</span>
      <span className="text-xs font-bold text-[var(--dim)]">{count === 1 ? tr("curtida") : tr("curtidas")}</span>
    </button>
  );
}

type HeroProfileData = {
  name: string;
  avatarKey: string;
  photoUrl?: string;
  frameCss: string;
  frameArt?: FrameArtKind;
  level: number;
  xp: number;
  xpNext: number;
  likeCount: number;
  likedByMe: boolean;
  isOwn: boolean;
  badgeRole?: BadgeRole;
};

/** Cartão do jogador da foto de referência: avatar, nome + lápis,
 * pílula de nível, XP e bola 8 decorativa.
 * Versão 2.57: a coroa e os louros dourados foram removidos (o dono
 * achou feio) — o avatar agora é o `ProfileAvatar`, um anel fino em
 * gradiente dourado→roxo, limpo e elegante. A bola 8 ficou menor e mais
 * discreta no canto inferior direito. Nome, pílula de nível e XP são
 * todos nowrap numa linha só.
 * Versão 2.58: nome menor (18px, era 21px) e os botões de foto
 * pequenos DENTRO do card (o dono achou o nome grande demais e os
 * botões de foto grandes e fora do card).
 * Versão 2.59: o envio de foto foi retirado — os botões "Enviar foto" /
 * "Tirar foto" / "Remover" não existem mais. A foto de perfil agora é
 * só uma foto do jogo (loja, parte de Fotos), escolhida na
 * Personalização. Fotos já enviadas antes continuam aparecendo.
 * Versão 2.61: a seção "NOME DE JOGADOR" da Personalização foi
 * removida (era duplicada com o lápis do topo) e o editor de nome
 * veio para cá — o lápis ao lado do nome abre a edição inline,
 * com Salvar/Cancelar, sem sair do cartão. */
function ProfileHeroCard({
  data,
  onEditName,
  onToggleLike,
  likeBusy = false,
  editingName = false,
  nameDraft = "",
  onNameDraftChange,
  nameError = "",
  onSaveName,
  onCancelRename,
  renamePending = false,
}: {
  data: HeroProfileData;
  onEditName?: () => void;
  onToggleLike?: () => void;
  likeBusy?: boolean;
  editingName?: boolean;
  nameDraft?: string;
  onNameDraftChange?: (v: string) => void;
  nameError?: string;
  onSaveName?: () => void;
  onCancelRename?: () => void;
  renamePending?: boolean;
}) {
  const xpPct = Math.min(100, Math.round((data.xp / Math.max(1, data.xpNext)) * 100));
  return (
    <div className="gg-card-round gg-profile-hero relative overflow-hidden p-3.5">
      <div className="flex items-center gap-3.5">
        <ProfileAvatar avatarKey={data.avatarKey} photoUrl={data.photoUrl} frame={data.frameCss} frameArt={data.frameArt} size={68} />
        <div className="min-w-0 flex-1">
          {editingName ? (
            <div className="min-w-0">
              <input
                {...FIELDS.renameProfile.name}
                className="w-full min-w-0 rounded-xl border border-[var(--border)] bg-black/40 px-2.5 py-1.5 text-[15px] font-bold text-[var(--text)]"
                value={nameDraft}
                maxLength={16}
                onChange={(e) => onNameDraftChange?.(e.target.value)}
                aria-label={tr("Novo nome de jogador")}
                autoFocus
              />
              <div className="mt-1.5 flex gap-1.5">
                <button type="button" className="gg-btn-gold px-3 py-1 text-xs" disabled={renamePending} onClick={onSaveName}>
                  {tr("Salvar")}
                </button>
                <button type="button" className="gg-btn-ghost px-3 py-1 text-xs" onClick={onCancelRename}>
                  {tr("Cancelar")}
                </button>
              </div>
              {nameError && <p className="mt-1 text-xs font-semibold text-red-400">{nameError}</p>}
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <h2 className={`min-w-0 leading-tight font-black ${data.name.length > 12 ? "text-[15px]" : data.name.length > 9 ? "text-[16px]" : "text-[18px]"}`} title={data.name}>
                <PlayerName name={data.name} badgeRole={data.badgeRole ?? "player"} badgeSize={16} />
              </h2>
              {onEditName && (
                <button
                  type="button"
                  className="gg-btn-ghost flex h-7 w-7 shrink-0 items-center justify-center !rounded-lg"
                  onClick={onEditName}
                  aria-label={tr("Editar nome")}
                >
                  <Pencil size={14} aria-hidden />
                </button>
              )}
            </div>
          )}
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm font-black">
            <span className="flex shrink-0 items-center gap-1 rounded-full bg-[rgba(168,85,247,0.2)] px-2 py-0.5 whitespace-nowrap text-[var(--accent)]">
              <Star size={12} aria-hidden /> {tr("Nível {level}", { level: fmt(data.level) })}
            </span>
            <span className="shrink-0 text-[13px] whitespace-nowrap text-[var(--dim)] tabular-nums">
              {fmt(data.xp)} / {fmt(data.xpNext)} XP
            </span>
          </p>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-black/60" role="progressbar" aria-valuenow={xpPct} aria-label={tr("Experiência")}>
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#c084fc] to-[#7c3aed]"
              style={{ width: `${xpPct}%`, boxShadow: "0 0 8px rgba(168,85,247,0.6)" }}
            />
          </div>
          <div className="mt-2.5">
            <LikeButton count={data.likeCount} liked={data.likedByMe} isOwn={data.isOwn} busy={likeBusy} onToggle={onToggleLike} />
          </div>
        </div>
      </div>
      <div className="absolute right-2 bottom-2 opacity-90">
        <EightBallDecor size={40} />
      </div>
    </div>
  );
}

/** Título de seção do perfil (Versão 2.57): um só estilo para todas as
 * seções do perfil e do card de jogador — mesmo tamanho, mesmo ícone
 * dourado, mesmo espaçamento, para o perfil parecer um conjunto só. */
function ProfileSectionTitle({
  icon,
  id,
  children,
}: {
  icon: React.ReactNode;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <h3 id={id} className="mt-5 mb-2 flex scroll-mt-4 items-center gap-2 text-[15px] font-black tracking-wide">
      <span className="flex shrink-0 text-[var(--gold)]">{icon}</span>
      {children}
    </h3>
  );
}

/** Saldo da barra do perfil: mesmo formato compacto do jogo todo
 * (v2.88) — 999, 1K, 1,5M, 1B. O valor exato fica no aria-label. */
function fmtWallet(n: number): string {
  return fmt(n);
}

/** Tamanho da fonte conforme o tamanho do valor — o número nunca
 * quebra de linha na barra (o "3.05 / 0" que o dono flagrou na v2.55:
 * o valor tinha min-w-0 e fonte fixa de 20px, e o "3.050" não cabia
 * nos ~50px que sobravam entre o ícone e o "+").
 * Versão 2.58: barra compacta — o dono achou os botões de ouro e
 * diamante grandes demais. Ícones 26px, "+" 24px, números até 18px
 * e menos padding: é um resumo de saldo, não um destaque. */
const walletSize = (s: string) => (s.length <= 5 ? "text-[18px]" : s.length === 6 ? "text-[16px]" : s.length === 7 ? "text-[14px]" : "text-[12px]");

/** Barra de moedas/gemas da foto: valores grandes com botões "+" que
 * levam para a Recarga. Versão 2.58: compacta (ver walletSize). */
function WalletBar({ coins, gems, onRecharge }: { coins: number; gems: number; onRecharge: () => void }) {
  const coinStr = fmtWallet(coins);
  const gemStr = fmtWallet(gems);
  const side = (
    icon: React.ReactNode,
    value: string,
    colorClass: string,
    iconStyle: React.CSSProperties,
    label: string,
  ) => (
    <button
      type="button"
      className="flex min-w-0 flex-1 items-center gap-1.5"
      onClick={onRecharge}
      aria-label={label}
    >
      <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full" style={iconStyle}>
        {icon}
      </span>
      <span className={`min-w-0 flex-1 overflow-hidden text-left font-black tabular-nums whitespace-nowrap ${walletSize(value)} ${colorClass}`}>
        {value}
      </span>
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#ffd964] to-[#d99a06] text-base leading-none font-black text-[#3a2703]" aria-hidden>
        +
      </span>
    </button>
  );
  return (
    <div className="gg-card-round mt-3 flex items-center px-3 py-2">
      {side(
        <Coins size={14} className="text-[#5c3d05]" aria-hidden />,
        coinStr,
        "text-[var(--gold)]",
        { background: "radial-gradient(circle at 34% 30%, #ffe9a8, #f5c542 55%, #b97f10)", boxShadow: "inset 0 -3px 6px rgba(0,0,0,0.35)" },
        tr("Saldo: {n} moedas. Abrir a Recarga.", { n: fmtExact(coins, getLocale()) }),
      )}
      <span className="mx-2 h-6 w-px shrink-0 bg-[var(--border)]" aria-hidden />
      {side(
        <Gem size={14} className="text-[#082f49]" aria-hidden />,
        gemStr,
        "text-sky-300",
        { background: "radial-gradient(circle at 34% 30%, #bae6fd, #38bdf8 55%, #0369a1)", boxShadow: "inset 0 -3px 6px rgba(0,0,0,0.35)" },
        tr("Saldo: {n} diamantes. Abrir a Recarga.", { n: fmtExact(gems, getLocale()) }),
      )}
    </div>
  );
}

/** Cartão "Taco equipado" da foto: arte do taco equipado + "Ver detalhes".
 * Versão 2.56: o botão "Ver detalhes" era absoluto sobre a arte e o
 * cartão tinha 76px de área vazia porque a arte do taco do Gohan
 * (modelo GLB) nunca carregava — a CSP bloqueava o decodificador
 * Meshopt (WASM) e não havia arte de reserva (ver ItemPreview). Agora
 * o botão fica na linha do título (em fluxo, nunca sobre a arte), a
 * área de arte é compacta (64px) e o nome fica numa linha só. */
function UsedCueCard({ cueId, onDetails }: { cueId: string; onDetails: () => void }) {
  const cue = itemById(cueId);
  return (
    <div className="gg-card-round relative mt-3 overflow-hidden px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <p className="flex min-w-0 flex-1 items-center gap-2 text-[15px] font-black">
          <span className="inline-block h-1.5 w-7 shrink-0 rounded-full" style={{ background: "linear-gradient(90deg,#8a5a1e,#f5c542)", transform: "rotate(-35deg)" }} aria-hidden /><span className="min-w-0">{tr("Taco equipado")}</span></p>
        <button
          type="button"
          className="flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--accent)] bg-black/65 px-2.5 py-1 text-[13px] font-black whitespace-nowrap"
          onClick={onDetails}
          aria-label={tr("Ver detalhes do taco {name}", { name: itemName(cue) })}
        >{tr("Ver detalhes")}<ChevronRight size={14} aria-hidden />
        </button>
      </div>
      <div className="mt-1.5 h-[132px] overflow-hidden rounded-xl" style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}>
        <ItemPreviewLazy item={cue} height={132} spin wide />
      </div>
      <p className="mt-2 text-center text-sm font-black break-words text-[var(--text)]">{itemName(cue)}</p>
      <p className="text-center text-[11px] font-bold tracking-wide uppercase" style={{ color: RARITY_COLORS[cue.rarity] }}>
        {tr(RARITY_LABELS[cue.rarity])}
      </p>
      {cue.stats && (
        <div className="mx-auto mt-2 max-w-xs">
          <StatBars stats={cue.stats} compact />
        </div>
      )}
      {cue.ability && (
        <p className="mt-2 flex items-start justify-center gap-1.5 text-center text-[11px] leading-snug font-semibold text-sky-100/85">
          <Zap size={12} className="mt-0.5 shrink-0" style={{ color: cue.ability.color }} aria-hidden />
          <span><strong className="text-white">{abilityName(cue.ability)}</strong> — {abilityDesc(cue.ability)}</span>
        </p>
      )}
    </div>
  );
}

type SeasonMedalLike = { season: string; seasonLabel: string; board: string; place: number };

/** Cartão "Medalhas | Troféus" da foto: medalhas por colocação
 * (Ouro/Prata/Bronze) à esquerda, troféu + vitórias à direita.
 * Versão 2.56: os rótulos se sobrepunham ("CampeãoVeteranoExpert")
 * porque cada medalha tinha largura fixa de 64px dentro de uma metade
 * de ~131px — 3 × 64px não cabia. Agora as medalhas dividem a metade
 * em partes iguais (flex-1, sem largura fixa), o rótulo é nowrap em
 * 10px, e a coluna das medalhas é mais larga que a dos troféus
 * (1.2fr / 0.8fr).
 * Versão 2.61 (continuação): a seção detalhada de troféus e
 * conquistas foi removida do perfil e o botão "Ver conquistas"
 * saiu junto — o cartão-resumo acima já cobre o assunto. O botão
 * virou uma linha de largura total na base do cartão antes de ser
 * removido; agora o cartão é só Medalhas | Troféus, sem botão.
 * Ajuste extra: o rótulo "VITÓRIAS" ao lado do número era cortado
 * na borda do cartão em telas de 320px (e com fonte do sistema
 * maior) — agora ele fica numa linha própria abaixo da fileira
 * troféu+número, com a largura total da coluna. */
function MedalsTrophiesCard({
  medals,
  wins,
}: {
  medals: SeasonMedalLike[];
  wins: number;
}) {
  const MEDAL_META = [
    { place: 1, label: tr("Ouro"), color: "#f5c542", art: SEASON_MEDAL_ART[0] },
    { place: 2, label: tr("Prata"), color: "#c0c6d4", art: SEASON_MEDAL_ART[1] },
    { place: 3, label: tr("Bronze"), color: "#d08a4e", art: SEASON_MEDAL_ART[2] },
  ] as const;
  return (
    <div className="gg-card-round mt-3 overflow-hidden">
      <div className="grid grid-cols-[1.25fr_0.75fr] divide-x divide-[var(--border)]">
        <div className="min-w-0 p-3">
          <p className="flex items-center gap-2 text-[15px] font-black whitespace-nowrap">
            <Medal size={18} className="shrink-0 text-[var(--gold)]" aria-hidden /> {tr("Medalhas")}
          </p>
          <div className="mt-3 flex items-start">
            {MEDAL_META.map((meta) => {
              const earned = medals.find((m) => m.place === meta.place);
              return (
                <div key={meta.place} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                  <img
                    src={meta.art}
                    alt={meta.label}
                    width={52}
                    height={52}
                    draggable={false}
                    className="h-[52px] w-[52px] rounded-xl object-cover select-none"
                    style={earned ? { boxShadow: `0 0 14px ${meta.color}66` } : { filter: "grayscale(1) brightness(0.55)", opacity: 0.55 }}
                  />
                  <span className="text-[10px] leading-tight font-black break-words" style={{ color: earned ? meta.color : "var(--dim)" }}>{meta.label}</span>
                  {earned && (
                    <span className="text-[10px] leading-tight font-bold text-[var(--dim)]">
                      {earned.board === "nivel" ? tr("Nível") : tr("Vitórias")} • {seasonLabel(earned.seasonLabel)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="min-w-0 p-3">
          <p className="flex items-center gap-2 text-[15px] font-black whitespace-nowrap">
            <Trophy size={18} className="shrink-0 text-[var(--gold)]" aria-hidden />{tr("Troféus")}</p>
          <div className="mt-3 flex min-w-0 items-center gap-1.5">
            <img src={TROPHY_ART} alt="" aria-hidden draggable={false} className="h-[44px] w-[44px] shrink-0 rounded-xl object-cover select-none" style={{ boxShadow: "0 0 14px rgba(245,197,66,0.4)" }} />
            <span className="block min-w-0 text-[26px] leading-none font-black tabular-nums">{fmt(wins)}</span>
          </div>
          <span className="mt-1 block text-[10px] font-black tracking-wide text-[var(--dim)] uppercase">{tr("Vitórias")}</span>
        </div>
      </div>
    </div>
  );
}

/** Cartão "Estatísticas" da foto: 3 caixas — Vitórias, Derrotas,
 * Vitórias %. Versão 2.56: o "100%" quebrava em "100" / "%" (o % pode
 * iniciar uma linha nova) e o rótulo "Vitórias %" também quebrava.
 * Agora o valor tem fonte adaptativa por tamanho e nowrap, e o rótulo
 * é nowrap em 11px — nada quebra dentro da caixa. */
function StatsRow({ wins, losses, winRate }: { wins: number; losses: number; winRate: number }) {
  const box = (icon: React.ReactNode, value: string, label: string) => {
    const size = value.length <= 2 ? "text-2xl" : value.length === 3 ? "text-[22px]" : "text-xl";
    return (
      <div className="rounded-[18px] border border-[var(--border)] bg-black/25 p-2.5 text-center">
        <span className="flex justify-center">{icon}</span>
        <span className={`mt-1 block leading-none font-black tabular-nums whitespace-nowrap ${size}`}>{value}</span>
        <span className="mt-1 block text-[10px] font-black tracking-wide whitespace-nowrap text-[var(--dim)] uppercase">{label}</span>
      </div>
    );
  };
  return (
    <div className="gg-card-round mt-3 p-3.5">
      <p className="flex items-center gap-2 text-[15px] font-black">
        <span className="flex items-end gap-0.5" aria-hidden>
          <span className="w-1.5 rounded-sm bg-[var(--gold)]" style={{ height: 10 }} />
          <span className="w-1.5 rounded-sm bg-[var(--gold)]" style={{ height: 15 }} />
          <span className="w-1.5 rounded-sm bg-[var(--gold)]" style={{ height: 19 }} />
        </span>{tr("Estatísticas")}</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {box(<Swords size={20} className="text-[var(--gold)]" aria-hidden />, fmt(wins), tr("Vitórias"))}
        {box(<X size={20} className="text-red-400" aria-hidden />, fmt(losses), tr("Derrotas"))}
        {box(<Trophy size={20} className="text-[var(--gold)]" aria-hidden />, `${winRate}%`, tr("Vitórias %"))}
      </div>
    </div>
  );
}

/** Vitrine de tacos raros (Versão 2.54): arte girando, selo de rank e
 * "Equipado" no taco em uso. Compartilhada entre o próprio perfil e o
 * card de outro jogador. */
function RareCueShowcase({
  ownedItems,
  equippedCue,
  onShop,
}: {
  ownedItems: string[];
  equippedCue: string;
  onShop: () => void;
}) {
  const RARITY_ORDER = { lendario: 3, epico: 2, raro: 1, comum: 0 } as const;
  const rareCues = getShopItems()
    .filter((i) => i.category === "tacos" && i.rarity !== "comum" && ownedItems.includes(i.id))
    .sort((a, b) => RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity] || b.price - a.price);
  return (
    <>
      <ProfileSectionTitle icon={<Sparkles size={16} aria-hidden />}>{tr("Coleção de tacos")}</ProfileSectionTitle>
      {rareCues.length === 0 ? (
        <div className="gg-card-round p-3.5 text-center">
          <p className="text-sm font-bold text-[var(--dim)]">{tr("Nenhum taco raro ainda — os lendários te esperam na loja.")}</p>
          <button type="button" className="gg-btn-gold mt-2 px-3 py-1.5 text-sm" onClick={onShop}>
            {tr("Ver tacos na loja")}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {rareCues.map((item) => {
            const equipped = equippedCue === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className="gg-panel relative overflow-hidden p-2 text-left"
                style={equipped ? { borderColor: "var(--gold)" } : undefined}
                onClick={onShop}
                aria-label={tr("{name}, {rarity}{extra}", { name: itemName(item), rarity: tr(RARITY_LABELS[item.rarity]), extra: equipped ? tr(", equipado") : "" })}
              >
                <span
                  className="absolute top-1.5 left-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-md text-[11px] font-black"
                  style={{
                    background: "rgba(5,2,12,0.72)",
                    color: RANK_COLORS[rankOf(item)],
                    border: `1.5px solid ${RANK_COLORS[rankOf(item)]}`,
                  }}
                >
                  {rankOf(item)}
                </span>
                {equipped && (
                  <span className="absolute top-1.5 right-1.5 z-10 rounded-full bg-[var(--gold)] px-1.5 py-0.5 text-[10px] font-black text-black">
                    {tr("Equipado")}
                  </span>
                )}
                <span className="block h-[76px] overflow-hidden rounded-lg">
                  <ItemPreviewLazy item={item} height={76} spin wide />
                </span>
                {/* Versão 2.56: o nome era truncado ("Dragon d...") — agora
                    quebra em até 2 linhas curtas e aparece inteiro. */}
                <span className="mt-1 block min-h-[26px] text-[11px] leading-tight font-black [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] overflow-hidden">
                  {itemName(item).replace("Taco ", "").replace("Cue ", "")}
                </span>
                <span className="block text-[10px] font-bold" style={{ color: RARITY_COLORS[item.rarity] }}>
                  {tr(RARITY_LABELS[item.rarity])}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

/** Ícone de cada conquista (compartilhado entre o perfil e o card). */
function achIconShared(icon: string, size: number) {
  if (icon === "medal") return <Medal size={size} aria-hidden />;
  if (icon === "crown") return <Crown size={size} aria-hidden />;
  if (icon === "target") return <Target size={size} aria-hidden />;
  if (icon === "flame") return <Flame size={size} aria-hidden />;
  if (icon === "zap") return <Zap size={size} aria-hidden />;
  if (icon === "coins") return <Coins size={size} aria-hidden />;
  if (icon === "award") return <Award size={size} aria-hidden />;
  if (icon === "package") return <Package size={size} aria-hidden />;
  if (icon === "nine") return <span className="text-lg leading-none font-black">9</span>;
  return <Trophy size={size} aria-hidden />;
}

/** Grade de troféus (v3.2): arte própria GG por conquista, acesa
 * quando conquistada e cinza com cadeado quando bloqueada. O nome
 * fica inteiro dentro do cartão, quebrando só entre palavras, mesmo
 * com a fonte maior do Android em 360/390px. */
function AchievementsGrid({ achievements }: { achievements: string[] }) {
  return (
    <div className="mt-2 grid grid-cols-3 gap-2 min-[560px]:grid-cols-5">
      {ACHIEVEMENTS.map((a) => {
        const unlocked = achievements.includes(a.id);
        const title = tr(a.title);
        const longestWord = Math.max(...title.split(/\s+/).map((w) => w.length));
        const art = TROPHY_IMAGES[a.id];
        return (
          <div
            key={a.id}
            title={tr("{title} — {desc}", { title, desc: tr(a.desc) })}
            className="flex min-w-0 flex-col items-center gap-1 overflow-hidden rounded-xl border p-2 text-center"
            style={{
              borderColor: unlocked ? "rgba(245,197,66,0.55)" : "var(--border)",
              background: unlocked ? "rgba(245,197,66,0.08)" : "rgba(0,0,0,0.25)",
              color: unlocked ? "var(--gold)" : "var(--dim)",
            }}
          >
            <span className="relative flex h-14 w-14 shrink-0 items-center justify-center" aria-hidden>
              {art ? (
                <img src={art} alt="" className="h-14 w-14 object-contain" style={unlocked ? undefined : { filter: "grayscale(1)", opacity: 0.45 }} loading="lazy" />
              ) : unlocked ? achIconShared(a.icon, 30) : <span style={{ opacity: 0.45 }}>{achIconShared(a.icon, 30)}</span>}
              {!unlocked && (
                <span className="absolute -right-1 -bottom-1 flex h-5 w-5 items-center justify-center rounded-full border border-white/25 bg-black/80 text-white">
                  <Lock size={11} aria-hidden />
                </span>
              )}
            </span>
            <span
              className="w-full min-w-0 leading-tight font-black tracking-tight [overflow-wrap:normal] [word-break:normal] [hyphens:none]"
              style={{ fontSize: longestWord > 10 || title.length > 16 ? 8 : longestWord > 8 || title.length > 12 ? 9 : 10 }}
            >
              {title}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Card de perfil de outro jogador (Versão 2.55): modal aberto a partir
 * do Ranking Global (tocar no nome) ou do histórico de partidas (tocar no
 * nome do adversário). Mesmo layout do "Meu perfil", só visualização —
 * sem saldos, sem edição, sem nenhuma ação sobre a conta dele. */
function PlayerCardModal({
  targetProfileId,
  viewerProfileId,
  onClose,
  go,
  toast,
}: {
  targetProfileId: number;
  viewerProfileId: number;
  onClose: () => void;
  go: (s: Screen) => void;
  toast: (m: string) => void;
}) {
  const queryClient = useQueryClient();
  const q = useQuery({
    // v4.9 (auditoria): cache por ESPECTADOR — likedByMe é de quem
    // olha; sem o viewer na chave, trocar de conta mostrava a
    // curtida (e o estado) da conta anterior.
    queryKey: ["publicProfile", viewerProfileId, targetProfileId],
    queryFn: () => api.getPublicProfile({ callerProfileId: viewerProfileId, targetProfileId }),
  });
  const likeMut = useMutation({
    mutationFn: async () =>
      api.setLike({ profileId: viewerProfileId, targetProfileId, liked: !(data?.likedByMe ?? false) }),
    onSuccess: (r) => {
      toast(r.liked ? tr("Você curtiu este perfil!") : tr("Curtida removida."));
      void queryClient.invalidateQueries({ queryKey: ["publicProfile", viewerProfileId, targetProfileId] });
      void queryClient.invalidateQueries({ queryKey: ["state", viewerProfileId] });
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Não foi possível curtir.")),
  });
  const data = q.data;
  const isOwn = targetProfileId === viewerProfileId;
  const winRate = data && data.matches > 0 ? Math.round((data.wins / data.matches) * 100) : 0;
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/90 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={tr("Perfil do jogador")}
      onClick={onClose}
    >
      <div className="my-4 w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <h2 className="flex-1 text-center text-2xl font-black tracking-wide">{tr("Perfil do jogador")}</h2>
          <button type="button" className="gg-btn-ghost flex h-11 w-11 shrink-0 items-center justify-center" onClick={onClose} aria-label={tr("Fechar perfil")}>
            <X size={22} aria-hidden />
          </button>
        </div>
        {q.isPending && (
          <div className="gg-card-round mt-4 p-6 text-center">
            <p className="font-black">{tr("Carregando perfil…")}</p>
          </div>
        )}
        {q.isError && (
          <div className="gg-card-round mt-4 p-6 text-center">
            <p className="font-black">{tr("Não foi possível abrir este perfil.")}</p>
            <p className="mt-1 text-sm font-semibold text-[var(--dim)]">{tr("O jogador pode ter apagado a conta ou você precisa entrar de novo.")}</p>
            <button type="button" className="gg-btn-gold mt-3 px-4 py-2 text-sm" onClick={onClose}>{tr("Fechar")}</button>
          </div>
        )}
        {data && (
          <>
            <div className="mt-4">
              <ProfileHeroCard
                data={{
                  name: data.name,
                  avatarKey: data.avatar,
                  photoUrl: data.photoUrl || undefined,
                  frameCss: itemById(data.equippedFrame).frameCss ?? "transparent",
                  frameArt: itemById(data.equippedFrame).frameArt,
                  level: data.level,
                  xp: data.xp,
                  xpNext: data.xpNext,
                  likeCount: data.likeCount,
                  likedByMe: data.likedByMe,
                  isOwn,
                  badgeRole: data.badgeRole,
                }}
                onToggleLike={isOwn ? undefined : () => likeMut.mutate()}
                likeBusy={likeMut.isPending}
              />
            </div>
            <UsedCueCard
              cueId={data.equippedCue}
              onDetails={() => {
                onClose();
                go("shop");
              }}
            />
            <MedalsTrophiesCard medals={data.medals} wins={data.wins} />
            <StatsRow wins={data.wins} losses={data.losses} winRate={winRate} />
            <RareCueShowcase
              ownedItems={data.ownedCueIds}
              equippedCue={data.equippedCue}
              onShop={() => {
                onClose();
                go("shop");
              }}
            />
            <ProfileSectionTitle icon={<Trophy size={16} aria-hidden />}>{tr("Troféus")}</ProfileSectionTitle>
            <div className="gg-card-round p-3.5">
              <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">
                {tr("Troféus — {a} de {b} conquistas", { a: data.achievements.length, b: ACHIEVEMENTS.length })}
              </p>
              <AchievementsGrid achievements={data.achievements} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ProfileScreen({ state, back, go, toast }: { state: GameState; back: () => void; go: (s: Screen) => void; toast: (m: string) => void }) {
  const { profile } = state;
  const queryClient = useQueryClient();
  // personalization (Versão 2.23): rename + preset-avatar picker —
  // before, the name chosen at sign-up was forever and the avatar
  // could only change buried in the shop's Avatares tab
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [nameError, setNameError] = useState("");
  const [viewProfileId, setViewProfileId] = useState<number | null>(null);
  const rename = useMutation({
    mutationFn: async (name: string) => api.renameProfile({ profileId: profile.id, name }),
    onSuccess: () => {
      toast(tr("Nome atualizado!"));
      setEditingName(false);
      void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });
      void queryClient.invalidateQueries({ queryKey: ["profiles"] });
      // v4.9: a chave real da lista é ["players"] — ["players", id]
      // não casava com ela e o nome velho ficava em Amigos/Torneios.
      void queryClient.invalidateQueries({ queryKey: ["players"] });
    },
    onError: (e) => setNameError(e instanceof Error ? tr(e.message) : tr("Não foi possível renomear.")),
  });
  // Versão 2.61 (continuação): a seção "Personalização" foi removida
  // inteira do perfil — o avatar agora só muda pela Loja (aba Fotos >
  // "Usar como foto", que usa o próprio equipItem). Não há mais
  // seletor de avatar/foto no perfil.
  const winRate = profile.matches > 0 ? Math.round((profile.wins / profile.matches) * 100) : 0;
  const frameCss = itemById(profile.equippedFrame).frameCss ?? "transparent";
  const frameArt = itemById(profile.equippedFrame).frameArt;

  // Versão 2.59: o envio de foto foi retirado — não há mais
  // uploadPhoto/removePhoto, inputs de arquivo nem botões de foto no
  // perfil. A foto de perfil é só uma foto do jogo (abaixo, em
  // "Fotos do jogo"). Fotos já enviadas antes continuam aparecendo
  // (profile.photoUrl tem prioridade sobre o avatar, como antes).
  const startRename = () => {
    setNameDraft(profile.name);
    setNameError("");
    setEditingName(true);
  };
  // Versão 2.61: a edição do nome agora acontece inline no cartão do
  // jogador (o lápis do topo) — a seção "NOME DE JOGADOR" da
  // Personalização foi removida porque duplicava esse controle.
  const saveRename = () => {
    const name = nameDraft.trim();
    if (name.length < 2) {
      setNameError(tr("O nome precisa de pelo menos 2 caracteres."));
      return;
    }
    if (name.length > 16) {
      setNameError(tr("O nome pode ter no máximo 16 caracteres."));
      return;
    }
    setNameError("");
    rename.mutate(name);
  };
  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      {/* topo igual à foto de referência: voltar, título central, engrenagem */}
      <div className="gg-safe-top flex items-center gap-3">
        <button type="button" onClick={back} aria-label={tr("Voltar ao lobby")} className="gg-btn-ghost flex h-11 w-11 shrink-0 items-center justify-center">
          <ChevronLeft size={22} aria-hidden />
        </button>
        <h1 className="flex-1 text-center text-2xl font-black tracking-wide">{tr("Meu perfil")}</h1>
        {/* Versão 2.61 (continuação): a engrenagem rolava para a
            Personalização, que foi removida — o botão saiu junto e
            ficou um espaçador para o título continuar centralizado. */}
        <span className="h-11 w-11 shrink-0" aria-hidden />
      </div>

      <div className="mt-4">
        <ProfileHeroCard
          data={{
            name: profile.name,
            avatarKey: profile.avatar,
            photoUrl: profile.photoUrl,
            frameCss,
            frameArt,
            level: profile.level,
            xp: profile.xp,
            xpNext: profile.xpNext,
            likeCount: state.likeCount,
            likedByMe: false,
            isOwn: true,
            badgeRole: badgeRoleOfProfile(profile),
          }}
          onEditName={startRename}
          editingName={editingName}
          nameDraft={nameDraft}
          onNameDraftChange={setNameDraft}
          nameError={nameError}
          onSaveName={saveRename}
          onCancelRename={() => {
            setEditingName(false);
            setNameError("");
          }}
          renamePending={rename.isPending}
        />
      </div>

      <WalletBar coins={profile.coins} gems={profile.gems} onRecharge={() => go("recarga")} />
      <ProfileShowcase state={state} go={go} />
      <UsedCueCard cueId={profile.equippedCue} onDetails={() => go("shop")} />
      <MedalsTrophiesCard medals={state.medals} wins={profile.wins} />
      <StatsRow wins={profile.wins} losses={profile.losses} winRate={winRate} />

      {/* v3.0: conquistas visíveis no perfil (antes só num atalho da
          home) — progresso, grade e caminho para a tela completa. */}
      <ProfileSectionTitle icon={<Award size={16} aria-hidden />}>{tr("Conquistas")}</ProfileSectionTitle>
      <div className="gg-card-round p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-black">
            {tr("{a} de {b} desbloqueadas", { a: state.achievements.length, b: ACHIEVEMENTS.length })}
          </p>
          <button type="button" className="gg-btn-ghost min-h-11 px-3 py-2 text-sm" onClick={() => go("achievements")}>
            {tr("Ver conquistas")}
          </button>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-black/50" role="progressbar" aria-valuenow={Math.round((state.achievements.length / Math.max(1, ACHIEVEMENTS.length)) * 100)} aria-label={tr("Progresso das conquistas")}>
          <div className="h-full rounded-full bg-gradient-to-r from-[#a855f7] to-[#f5c542]" style={{ width: `${Math.round((state.achievements.length / Math.max(1, ACHIEVEMENTS.length)) * 100)}%` }} />
        </div>
        <AchievementsGrid achievements={state.achievements} />
      </div>
      <RareCueShowcase ownedItems={state.ownedItems} equippedCue={profile.equippedCue} onShop={() => go("shop")} />

      <ProfileSectionTitle icon={<Swords size={16} aria-hidden />}>{tr("Histórico de partidas")}</ProfileSectionTitle>
      <div className="gg-card-round divide-y divide-[var(--border)] overflow-hidden">
        {state.matchHistory.length === 0 && (
          <p className="px-4 py-3 text-sm font-semibold text-[var(--dim)]">{tr("Nenhuma partida registrada ainda. Jogue uma partida de 8 Ball ou 9 Ball e ela aparece aqui.")}</p>
        )}
        {state.matchHistory.slice(0, 5).map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              {/* v3.1: nome do adversário inteiro, sem reticências —
                  a linha quebra entre palavras com fonte maior */}
              <p className="text-sm leading-snug font-bold">
                <span className={m.won ? "text-green-400" : "text-red-400"}>{m.won ? tr("Vitória") : tr("Derrota")}</span>
                {" • "}
                {m.mode === "9ball" ? "9 Ball" : "8 Ball"}
                {m.opponentName ? (
                  <>
                    {" • vs "}
                    {m.opponentProfileId ? (
                      <button
                        type="button"
                        className="font-black text-white underline decoration-white/40 underline-offset-2"
                        onClick={() => setViewProfileId(m.opponentProfileId)}
                        aria-label={tr("Ver o perfil de {name}", { name: m.opponentName })}
                      >
                        <PlayerName name={m.opponentName} badgeRole={m.opponentBadgeRole} badgeSize={12} />
                      </button>
                    ) : (
                      <PlayerName name={m.opponentName} badgeRole={m.opponentBadgeRole} badgeSize={12} />
                    )}
                  </>
                ) : (
                  ""
                )}
              </p>
              <p className="mt-0.5 flex flex-wrap gap-x-1.5 text-[11px] leading-snug font-semibold text-[var(--dim)]">
                <span className="whitespace-nowrap">{new Date(m.createdAt).toLocaleDateString(getLocale())} •</span>
                <span className="whitespace-nowrap">{fmt(m.ballsPotted)} {m.ballsPotted === 1 ? tr("bola encaçapada") : tr("bolas encaçapadas")} •</span>
                <span className="whitespace-nowrap">+{fmt(m.xpEarned)} XP •</span>
                <span className="whitespace-nowrap">{m.origin === "online" ? tr("Online") : m.origin === "local" ? tr("Local") : tr("IA")}</span>
              </p>
            </div>
            {m.coinsEarned > 0 && (
              <span className="flex shrink-0 items-center gap-1 font-black text-[var(--gold)] tabular-nums">
                <Coins size={14} aria-hidden /> +{fmt(m.coinsEarned)}
              </span>
            )}
          </div>
        ))}
      </div>

      {viewProfileId !== null && (
        <PlayerCardModal
          targetProfileId={viewProfileId}
          viewerProfileId={profile.id}
          onClose={() => setViewProfileId(null)}
          go={go}
          toast={toast}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------ Liga GG --
// Versão 2.66: escada de divisões por temporada de 30 dias (v2.67: era 7 dias) — uma lista
// vertical só, sem poluição visual: emblema, nome, pontos necessários,
// bônus % e prêmio de fim de temporada. A divisão atual fica em
// destaque (borda dourada + "SUA POSIÇÃO") e o topo mostra a contagem
// da temporada. Só partidas online valem pontos (+10 vitória, -3 derrota).
const LEAGUE_DIVISION_STYLE: Array<{ icon: ReactNode; color: string }> = [
  { icon: <Medal size={26} />, color: "#9aa3b2" },
  { icon: <Shield size={26} />, color: "#4ade80" },
  { icon: <Shield size={26} />, color: "#22d3ee" },
  { icon: <Star size={26} />, color: "#a855f7" },
  { icon: <Sparkles size={26} />, color: "#8b5cf6" },
  { icon: <Medal size={26} />, color: "#f5c542" },
  { icon: <Trophy size={26} />, color: "#f59e0b" },
  { icon: <Crown size={26} />, color: "#ffd700" },
];
const LEAGUE_DIVISION_NAMES = ["Iniciante", "Amador I", "Amador II", "Profissional I", "Profissional II", "Mestre I", "Mestre II", "Lenda GG"] as const;

type LeagueData = ApiResponse<typeof api, "getLeague">;

function leagueCountdown(endsAt: number): string {
  const ms = Math.max(0, endsAt - Date.now());
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  return `${d}d ${h}h`;
}

// ------------------------------------------------- Evento de Natal GG --
// Versão 2.72: tela do evento — presente diário, as 4 missões com
// progresso e resgate, e a vitrine dos itens de Natal da loja. Tudo
// vem do servidor (state.christmas); resgate é autoritativo lá.

const CHRISTMAS_MISSION_TEXT: Record<string, { title: string; desc: string }> = {
  "natal-jogar": { title: "Aquecendo a mesa", desc: "Jogue partidas durante o evento" },
  "natal-encaixapar": { title: "Chuva de bolas", desc: "Encaçape bolas durante o evento" },
  "natal-online": { title: "Espírito competitivo", desc: "Vença partidas online durante o evento" },
  "natal-vencer": { title: "Campeão do Natal", desc: "Vença partidas durante o evento" },
  "evento-jogar": { title: "Aquecendo a mesa", desc: "Jogue partidas durante o evento" },
  "evento-encaixapar": { title: "Chuva de bolas", desc: "Encaçape bolas durante o evento" },
  "evento-online": { title: "Espírito competitivo", desc: "Vença partidas online durante o evento" },
  "evento-vencer": { title: "Campeão do evento", desc: "Vença partidas durante o evento" },
};

function ChristmasScreen({
  state,
  back,
  toast,
  go,
}: {
  state: GameState;
  back: () => void;
  toast: (m: string) => void;
  go: (s: Screen) => void;
}) {
  const { profile } = state;
  const queryClient = useQueryClient();
  const christmas = state.christmas;
  const countdown = useEventCountdown(christmas.endsAt, christmas.serverNow);
  const isNatal = christmas.theme === "natal";
  const eventName = getLang() === "en" ? christmas.nameEn : christmas.name;
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });

  const gift = useMutation({
    mutationFn: async () => api.claimChristmasGift({ profileId: profile.id }),
    onSuccess: (r) => {
      toast(
        r.rewardGems > 0
          ? tr(isNatal ? "Presente de Natal: +{c} moedas e +{g} diamantes!" : "Presente do evento: +{c} moedas e +{g} diamantes!", { c: fmt(r.rewardCoins), g: fmt(r.rewardGems) })
          : tr(isNatal ? "Presente de Natal: +{c} moedas!" : "Presente do evento: +{c} moedas!", { c: fmt(r.rewardCoins) }),
      );
      invalidate();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao resgatar.")),
  });
  const [fragmentAward, setFragmentAward] = useState<FragmentAward | null>(null);
  const claimMission = useMutation({
    mutationFn: async (missionId: string) => api.claimChristmasMission({ profileId: profile.id, missionId }),
    onSuccess: (r) => {
      setFragmentAward(r.fragment);
      const parts: string[] = [];
      if (r.rewardCoins > 0) parts.push(`+${fmt(r.rewardCoins)} ${tr("moedas")}`);
      if (r.rewardGems > 0) parts.push(`+${fmt(r.rewardGems)} ${tr("diamantes")}`);
      if (r.itemId) parts.push(itemName(itemById(r.itemId)));
      toast(tr(isNatal ? "Missão de Natal concluída: {prize}!" : "Missão do evento concluída: {prize}!", { prize: parts.join(" · ") }));
      invalidate();
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao resgatar.")),
  });

  const isCarnaval = christmas.theme === "carnaval";
  // v3.0: a vitrine segue o tema — Natal mostra itens de Natal,
  // Carnaval mostra os do Carnaval
  const christmasItems = getShopItems().filter((i) => (isCarnaval ? i.carnival : i.christmas));

  return (
    <div className="relative mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10" style={{ overflowX: "clip" }}>
      {christmas.active && isNatal && <Snowfall />}
      <ScreenHeader title={eventName} onBack={back} />

      {/* topo do evento: árvore, contagem e o presente do dia */}
      <div
        className="relative mt-4 overflow-hidden rounded-2xl p-4 text-center"
        style={{
          background: isNatal
            ? "linear-gradient(160deg, rgba(69,10,10,0.95) 0%, rgba(127,29,29,0.85) 45%, rgba(20,83,45,0.92) 100%)"
            : "linear-gradient(160deg, rgba(46,16,101,0.97) 0%, rgba(109,40,217,0.88) 48%, rgba(30,58,138,0.94) 100%)",
          border: "1px solid rgba(245,197,66,0.55)",
          boxShadow: "0 12px 30px rgba(0,0,0,0.5)",
        }}
      >
        {isNatal && (
          <div className="flex justify-center">
            <GarlandLights />
          </div>
        )}
        {isNatal
          ? <TreePine size={52} className="mx-auto mt-1 text-[#4ade80]" aria-hidden />
          : <Gift size={52} className="mx-auto mt-1 text-[#f5c542]" aria-hidden />}
        <p className="mt-1 text-xl font-black tracking-wide text-white" style={{ textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}>
          {eventName}
        </p>
        <p className="mt-0.5 text-xs font-bold text-[#fde68a]">
          {christmas.active
            ? tr("Acaba em {t} — presente todo dia, missões e itens exclusivos", { t: countdown })
             : tr(isNatal ? "O evento acabou. Obrigado por jogar — até o próximo Natal!" : "O evento acabou. Obrigado por jogar — até o próximo!")}
        </p>

        {christmas.active && (
          <div className="mx-auto mt-4 max-w-sm rounded-2xl p-4" style={{ background: "rgba(7,3,13,0.55)", border: "1px solid rgba(245,197,66,0.45)" }}>
            <Gift size={34} className="mx-auto text-[#f5c542]" aria-hidden />
            <p className="mt-1 text-sm font-black text-white">{tr(isNatal ? "Presente de Natal de hoje" : "Presente de hoje")}</p>
            <p className="mt-0.5 flex items-center justify-center gap-2 text-sm font-black text-[var(--gold)] tabular-nums">
              <span className="flex items-center gap-1"><Coins size={15} aria-hidden /> +{fmt(christmas.giftCoins)}</span>
              {christmas.giftGems > 0 && (
                <span className="flex items-center gap-1 text-sky-200"><Gem size={15} aria-hidden /> +{fmt(christmas.giftGems)}</span>
              )}
            </p>
            {christmas.giftClaimed ? (
              <p className="mt-3 flex items-center justify-center gap-1.5 text-sm font-black text-green-400">
                <Check size={16} aria-hidden /> {tr("Presente de hoje já resgatado — volte amanhã!")}
              </p>
            ) : (
              <button
                type="button"
                className="gg-btn-gold mt-3 w-full px-4 py-2.5 text-sm"
                onClick={() => gift.mutate()}
                disabled={gift.isPending}
              >
                {gift.isPending ? tr("Resgatando…") : tr("Resgatar presente")}
              </button>
            )}
          </div>
        )}
      </div>

      {/* missões do evento */}
      <h2 className="mt-5 flex items-center gap-2 text-base font-black">
        <Target size={18} className="text-[#f5c542]" aria-hidden /> {tr(isNatal ? "Missões de Natal" : "Missões do evento")}
      </h2>
      {fragmentAward && <FragmentAwardCard award={fragmentAward} />}
      <div className="mt-2 flex flex-col gap-2.5">
        {christmas.missions.map((m) => {
          const text = CHRISTMAS_MISSION_TEXT[m.missionId] ?? { title: m.missionId, desc: "" };
          const done = m.progress >= m.target;
          const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
          return (
            <div key={m.missionId} className="gg-panel p-3.5" style={done && !m.claimed ? { borderColor: "rgba(245,197,66,0.7)" } : undefined}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-black">{tr(text.title)}</p>
                  <p className="text-xs font-semibold text-[var(--dim)]">
                    {tr(text.desc)} — {fmt(Math.min(m.progress, m.target))}/{fmt(m.target)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5 text-[13px] font-black tabular-nums">
                  {m.rewardCoins > 0 && (
                    <span className="flex items-center gap-1 text-[var(--gold)]"><Coins size={14} aria-hidden /> +{fmt(m.rewardCoins)}</span>
                  )}
                  {m.rewardGems > 0 && (
                    <span className="flex items-center gap-1 text-sky-200"><Gem size={14} aria-hidden /> +{fmt(m.rewardGems)}</span>
                  )}
                  {m.itemId && (
                    <span className="flex items-center gap-1 text-[#fca5a5]"><TreePine size={14} aria-hidden /> {itemName(itemById(m.itemId))}</span>
                  )}
                  {(m.rewardFragments ?? 0) > 0 && (
                    <span className="flex items-center gap-1 text-purple-300"><Puzzle size={14} aria-hidden /> +{fmt(m.rewardFragments ?? 0)} {tr((m.rewardFragments ?? 0) === 1 ? "fragmento" : "fragmentos")}{m.fragmentCueId ? ` — ${itemName(itemById(m.fragmentCueId))}` : ""}</span>
                  )}
                </div>
              </div>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-black/50" role="progressbar" aria-valuenow={pct} aria-label={tr(text.title)}>
                <div
                  className="h-full rounded-full"
                  style={{ width: `${pct}%`, background: isNatal ? "linear-gradient(90deg,#b91c1c,#f5c542,#16a34a)" : "linear-gradient(90deg,#7c3aed,#f5c542,#38bdf8)" }}
                />
              </div>
              {m.claimed ? (
                <p className="mt-2 flex items-center gap-1.5 text-sm font-black text-green-400">
                  <Check size={16} aria-hidden /> {tr("Recompensa coletada")}
                </p>
              ) : done ? (
                <button
                  type="button"
                  className="gg-btn-gold mt-2.5 w-full px-4 py-2 text-sm"
                  onClick={() => claimMission.mutate(m.missionId)}
                  disabled={claimMission.isPending || !christmas.active}
                >
                  {tr("Coletar recompensa")}
                </button>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* vitrine dos itens de Natal (só no tema Natal) */}
      {(isNatal || isCarnaval) && (<>
      <h2 className="mt-5 flex items-center gap-2 text-base font-black">
        {isCarnaval
          ? <><PartyPopper size={18} className="text-pink-300" aria-hidden /> {tr("Itens do Carnaval na loja")}</>
          : <><Snowflake size={18} className="text-sky-200" aria-hidden /> {tr("Itens de Natal na loja")}</>}
      </h2>
      <div className="mt-2 grid grid-cols-2 gap-2.5">
        {christmasItems.map((item) => {
          const has = state.ownedItems.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              className="gg-panel overflow-hidden text-left"
              onClick={() => go("shop")}
              aria-label={tr("Ver {name} na loja", { name: itemName(item) })}
            >
              <span className="relative block">
                {item.category === "bolas" ? (
                  <span className="flex h-[110px] items-center justify-center" style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}>
                    <BallSetDots item={item} size={17} />
                  </span>
                ) : item.category === "molduras" ? (
                  <span className="flex h-[110px] items-center justify-center" style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}>
                    <AvatarBadge avatarKey={profile.avatar} size={64} frame={item.frameCss ?? "transparent"} frameArt={item.frameArt} christmas photoUrl={profile.photoUrl} />
                  </span>
                ) : (
                  <span className="block" style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}>
                    <ItemPreviewLazy item={item} height={110} spin={item.category === "tacos"} wide />
                  </span>
                )}
                <span className="absolute top-1.5 right-1.5 flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-black tracking-wide text-white uppercase" style={{ background: isCarnaval ? "linear-gradient(90deg,#15803d,#db2777)" : "linear-gradient(90deg,#b91c1c,#14532d)", border: "1px solid rgba(245,197,66,0.7)" }}>
                  {isCarnaval ? <><PartyPopper size={10} aria-hidden />{tr("Carnaval")}</> : <><Snowflake size={10} aria-hidden />{tr("Natal")}</>}
                </span>
              </span>
              <span className="block p-2.5">
                <span className="block text-sm leading-snug font-black">{itemName(item)}</span>
                <span className="mt-0.5 block text-xs font-black tabular-nums">
                  {has ? (
                    <span className="text-green-400">{tr("No seu inventário")}</span>
                  ) : item.rewardOnly ? (
                    <span className="text-[var(--gold)]">{tr("Prêmio das missões")}</span>
                  ) : (
                    <span className="flex items-center gap-1 text-[var(--gold)]"><Coins size={13} aria-hidden /> {fmt(item.price)}</span>
                  )}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs font-semibold text-[var(--dim)]">
        {isCarnaval
          ? tr("Os itens do Carnaval ficam à venda só durante o evento. Quem comprar ou ganhar continua usando depois.")
          : tr("Os itens de Natal ficam à venda só durante o evento. Quem comprar ou ganhar continua usando depois.")}
      </p>
      </>)}
    </div>
  );
}

function LeagueScreen({ state, back }: { state: GameState; back: () => void }) {
  const { profile } = state;
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 60000);
    return () => clearInterval(t);
  }, []);
  const leagueQ = useQuery({ queryKey: ["league", profile.id], queryFn: () => api.getLeague({ profileId: profile.id }) });
  const lg: LeagueData | undefined = leagueQ.data;
  const division = lg ? lg.division : state.league.division;
  const points = lg ? lg.points : state.league.points;
  const divisions = lg?.divisions;
  const next = divisions ? divisions[division + 1] : undefined;
  const current = divisions ? divisions[division] : undefined;
  const progress = current && next ? Math.min(1, Math.max(0, (points - current.points) / (next.points - current.points))) : 1;
  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <ScreenHeader title={tr("Liga GG")} onBack={back} />
      {leagueQ.isError && !lg ? (
        <QueryErrorState message={tr("Não foi possível carregar a Liga GG.")} onRetry={() => void leagueQ.refetch()} retrying={leagueQ.isFetching} />
      ) : leagueQ.isPending && !lg ? (
        <p className="mt-6 text-center text-sm font-bold text-[var(--dim)]" role="status">{tr("Carregando a Liga…")}</p>
      ) : (
        <>
          <div className="gg-panel mt-4 p-4 text-center">
            <p className="flex items-center justify-center gap-2 text-sm font-black text-[var(--gold)]">
              <Clock size={16} aria-hidden /> {tr("A liga acaba em:")} {lg ? leagueCountdown(lg.seasonEndsAt) : leagueCountdown(state.league.seasonEndsAt)}
            </p>
            <p className="mt-1 text-xs leading-relaxed font-semibold text-[var(--dim)]">{tr("Só partidas online contam para a liga: vitória +10 pontos, derrota -3.")}</p>
          </div>

          {lg?.seasonPrize && (
            <div className="gg-panel mt-3 p-4 text-center" style={{ border: "1px solid var(--gold)", background: "rgba(245,197,66,0.08)" }}>
              <p className="font-black text-[var(--gold)]">
                {lg.seasonPrize.gems > 0
                  ? tr("Você ganhou {coins} moedas e {gems} diamantes pelo fim da temporada!", { coins: fmt(lg.seasonPrize.coins), gems: fmt(lg.seasonPrize.gems) })
                  : tr("Você ganhou {coins} moedas pelo fim da temporada!", { coins: fmt(lg.seasonPrize.coins) })}
              </p>
              <p className="mt-1 text-xs font-semibold text-[var(--dim)]">{tr("Divisão alcançada:")} {tr(LEAGUE_DIVISION_NAMES[lg.seasonPrize.division] ?? "Iniciante")}</p>
            </div>
          )}

          <div className="gg-panel mt-3 p-4 text-center" style={{ border: "1px solid var(--gold)" }}>
            <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">{tr("SUA POSIÇÃO")}</p>
            <p className="mt-1 flex items-center justify-center gap-2 text-2xl font-black">
              <span style={{ color: LEAGUE_DIVISION_STYLE[division]?.color }}>{LEAGUE_DIVISION_STYLE[division]?.icon}</span>
              {tr(LEAGUE_DIVISION_NAMES[division] ?? "Iniciante")}
            </p>
            <p className="mt-1 text-sm font-bold text-[var(--dim)]">
              {fmt(points)} {tr("pontos")} • {tr("Melhor divisão")}: {tr(LEAGUE_DIVISION_NAMES[Math.max(division, lg?.bestDivision ?? state.league.bestDivision)] ?? "Iniciante")}
            </p>
            {next ? (
              <>
                <div className="mx-auto mt-3 h-2 w-full max-w-xs overflow-hidden rounded-full bg-[var(--border)]">
                  <div className="h-full rounded-full bg-[var(--gold)]" style={{ width: `${Math.round(progress * 100)}%` }} />
                </div>
                <p className="mt-2 text-xs font-black text-[var(--gold)]">
                  {tr("Próxima divisão:")} {tr(LEAGUE_DIVISION_NAMES[division + 1] ?? "Iniciante")} — {tr("Faltam {n} pontos", { n: fmt(next.points - points) })}
                </p>
              </>
            ) : divisions && division >= divisions.length - 1 ? (
              <p className="mt-2 text-xs font-black text-[var(--gold)]">{tr("Você já está na divisão mais alta!")}</p>
            ) : (
              <p className="mt-2 text-xs font-black text-[var(--dim)]">{tr("Carregando as divisões…")}</p>
            )}
          </div>

          <div className="mt-3 space-y-2">
            {(divisions ?? []).map((d, i) => {
              const isCurrent = i === division;
              const style = LEAGUE_DIVISION_STYLE[i]!;
              return (
                <div
                  key={i}
                  className="gg-panel flex items-center gap-3 p-3"
                  style={isCurrent ? { border: "1px solid var(--gold)", background: "rgba(245,197,66,0.08)" } : undefined}
                >
                  <span className="flex w-10 shrink-0 items-center justify-center" style={{ color: style.color }} aria-hidden>
                    {style.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-black">
                      <span className="truncate">{tr(LEAGUE_DIVISION_NAMES[i] ?? "Iniciante")}</span>
                      {isCurrent && (
                        <span className="shrink-0 rounded bg-[var(--gold)] px-1.5 py-0.5 text-[10px] font-black tracking-wide text-black uppercase">
                          {tr("SUA POSIÇÃO")}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-[11px] font-semibold text-[var(--dim)]">
                      {tr("{n} pontos", { n: fmt(d.points) })} • +{d.bonusPct}% {tr("Bônus por vitória online")}
                    </span>
                    <span className="mt-0.5 block text-[11px] font-semibold text-[var(--dim)]">
                      {tr("Prêmio de fim de temporada")}: {fmt(d.prizeCoins)} {tr("moedas")}
                      {d.prizeGems > 0 ? ` + ${fmt(d.prizeGems)} ${tr("diamantes")}` : ""}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>

          <button type="button" className="gg-btn-primary mt-4 w-full py-3" onClick={back}>
            {tr("Entendi")}
          </button>
        </>
      )}
    </div>
  );
}

function RankingScreen({ state, back, go, toast }: { state: GameState; back: () => void; go: (s: Screen) => void; toast: (m: string) => void }) {
  const { profile } = state;
  const [board, setBoard] = useState<"nivel" | "vitorias">("nivel");
  // Card de perfil (Versão 2.55): tocar no nome de um jogador do rank
  // abre o card público dele.
  const [viewProfileId, setViewProfileId] = useState<number | null>(null);
  // Ranking Global (Versão 2.31): REAL boards from the server — every row
  // is a registered profile with matches recorded THIS season (the
  // calendar month). No demo rivals: when a month ends, the next read
  // settles it and the top 3 of each board get a medal, coins and a
  // 30-day temporary premium cue, automatically, forever.
  const lbQ = useQuery({ queryKey: ["leaderboard", profile.id], queryFn: () => api.getLeaderboard({ profileId: profile.id }) });
  const lb = lbQ.data;
  const rows = lb ? (board === "nivel" ? lb.nivel : lb.vitorias) : [];
  const myPlace = lb ? (board === "nivel" ? lb.myNivel : lb.myVitorias) : 0;
  const medalColors = ["#f5c542", "#c0c6d4", "#d08a4e"];
  const resetDate = lb ? new Date(lb.nextResetAt) : null;
  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <ScreenHeader title={tr("Ranking Global")} onBack={back} />
      <div className="gg-panel mt-4 p-4 text-center">
        <p className="flex items-center justify-center gap-2 text-sm font-black tracking-wide text-[var(--dim)] uppercase">
          <Trophy size={16} className="text-[var(--gold)]" aria-hidden /> {tr("Temporada de {label}", { label: seasonLabel(lb?.seasonLabel ?? "…") })}
        </p>
        <p className="mt-1 text-xs leading-relaxed font-semibold text-[var(--dim)]">{tr("Só partidas online contam nesta temporada — partidas contra a IA não entram. O ranking reseta sozinho no dia 1º de cada mês e o top 3 de cada quadro ganha medalha, moedas e um taco premium temporário por 30 dias.")}</p>
        {resetDate && (
          <p className="mt-2 text-xs font-black text-[var(--gold)]">
            {tr("Próximo reset: {date}", { date: resetDate.toLocaleDateString(getLocale(), { day: "numeric", month: "long" }) })}
          </p>
        )}
      </div>

      <button type="button" className="gg-btn-ghost mt-3 flex w-full items-center justify-center gap-2 py-2.5 text-sm" onClick={() => go("liga")}>
        <Crown size={16} aria-hidden /> {tr("Ver Liga")}
      </button>

      <div className="mt-3 grid grid-cols-2 gap-2" role="tablist" aria-label={tr("Quadro do Ranking Global")}>
        {(
          [
            { id: "nivel", label: tr("Top 100 — Nível") },
            { id: "vitorias", label: tr("Top 100 — Vitórias") },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={board === t.id}
            className={(board === t.id ? "gg-btn-primary" : "gg-btn-ghost") + " px-3 py-2.5 text-sm"}
            onClick={() => setBoard(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-center text-[11px] font-bold text-[var(--dim)]">
        {board === "nivel"
          ? tr("Ordenado pelo XP ganho na temporada (progresso de nível), com o nível atual de desempate.")
          : tr("Ordenado pelas vitórias na temporada, com o XP da temporada de desempate.")}
      </p>

      {lb && (
        <div className="gg-panel mt-3 p-3">
          <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">{tr("Prêmios do pódio — todo mês, automático")}</p>
          <div className="mt-2 space-y-1.5">
            {lb.prizes.map((p) => (
              <p key={p.place} className="flex items-center gap-2 text-sm font-bold">
                <Medal size={16} style={{ color: medalColors[p.place - 1] }} aria-hidden />
                <span className="shrink-0 font-black whitespace-nowrap">{tr("{n}º lugar:", { n: p.place })}</span>
                <span className="text-[var(--dim)]">
                  {tr("Medalha")} + {fmt(p.coins)} {tr("moedas")} + {itemName(itemById(p.tempItemId))} {tr("por {n} dias", { n: p.tempDays })}
                </span>
              </p>
            ))}
          </div>
        </div>
      )}

      {lbQ.isError && !lb ? (
        <QueryErrorState message={tr("Não foi possível carregar o Ranking Global.")} onRetry={() => void lbQ.refetch()} retrying={lbQ.isFetching} />
      ) : lbQ.isPending ? (
        <p className="mt-6 text-center text-sm font-bold text-[var(--dim)]" role="status">{tr("Carregando o Ranking Global…")}</p>
      ) : rows.length === 0 ? (
        <div className="gg-panel mt-4 p-5 text-center">
          <p className="font-black">{tr("Ninguém pontuou nesta temporada ainda")}</p>
          <p className="mt-1 text-xs font-semibold text-[var(--dim)]">{tr("Jogue uma partida online de 8 Ball ou 9 Ball e você inaugura o quadro deste mês.")}</p>
        </div>
      ) : (
        <div className="gg-panel mt-3 divide-y divide-[var(--border)]">
          {rows.map((r) => (
            <button
              key={r.profileId}
              type="button"
              className="flex w-full items-center gap-3 px-4 py-2.5 text-left"
              style={r.me ? { background: "rgba(245,197,66,0.1)" } : undefined}
              onClick={() => setViewProfileId(r.profileId)}
              aria-label={tr("Ver o perfil de {name}", { name: r.name })}
            >
              <span className="flex w-9 shrink-0 items-center justify-center font-black" style={{ color: medalColors[r.place - 1] ?? "var(--dim)" }}>
                {r.place <= 3 ? <Medal size={21} aria-label={tr("{n}º lugar", { n: r.place })} /> : r.place}
              </span>
              <AvatarBadge avatarKey={r.avatar} size={36} photoUrl={r.photoUrl || undefined} />
              <span className="min-w-0 flex-1">
                <span className="block leading-tight font-black break-words">
                  <PlayerName name={r.name} badgeRole={r.badgeRole} /> {r.me && <span className="text-xs whitespace-nowrap text-[var(--gold)]">{tr("(você)")}</span>}
                </span>
                <span className="block text-[11px] font-semibold text-[var(--dim)]">
                  {tr("Nível {level}", { level: fmt(r.level) })} • {fmt(r.seasonWins)} {r.seasonWins === 1 ? tr("vitória") : tr("vitórias")} {tr("na temporada")}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-black text-[var(--gold)] tabular-nums">{fmt(r.seasonXp)} XP</span>
                <span className="block text-[10px] font-bold tracking-wide text-[var(--dim)] uppercase">{tr("na temporada")}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {lb && rows.length > 0 && (
        <p className="mt-3 text-center text-sm font-black">
          {myPlace > 0 ? (
            <>{tr("Sua posição neste quadro:")}<span className="text-[var(--gold)]">#{myPlace}</span>
              {myPlace > 100 ? tr(" — jogue mais partidas nesta temporada para entrar no top 100.") : ""}
            </>
          ) : (
            tr("Você ainda não pontuou neste quadro nesta temporada — jogue uma partida online para entrar.")
          )}
        </p>
      )}

      {lb && lb.medals.length > 0 && (
        <div className="gg-panel mt-3 p-3">
          <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">{tr("Suas medalhas de temporada")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {lb.medals.map((m, i) => (
              <span
                key={`${m.season}-${m.board}-${i}`}
                className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-black"
                style={{ borderColor: medalColors[m.place - 1] ?? "var(--border)", color: medalColors[m.place - 1] ?? "var(--text)" }}
              >
                <img src={SEASON_MEDAL_ART[m.place - 1]} alt="" width={18} height={18} className="h-[18px] w-[18px] rounded object-cover" aria-hidden /> {tr(["Ouro", "Prata", "Bronze"][m.place - 1] ?? "Ouro")} ({tr("{n}º", { n: m.place })}) — {m.board === "nivel" ? tr("Nível") : tr("Vitórias")} • {seasonLabel(m.seasonLabel)}
              </span>
            ))}
          </div>
        </div>
      )}

      {viewProfileId !== null && (
        <PlayerCardModal
          targetProfileId={viewProfileId}
          viewerProfileId={profile.id}
          onClose={() => setViewProfileId(null)}
          go={go}
          toast={toast}
        />
      )}
    </div>
  );
}

function MissionsScreen({ state, back, toast }: { state: GameState; back: () => void; toast: (m: string) => void }) {
  const { profile } = state;
  const queryClient = useQueryClient();
  const [fragmentAward, setFragmentAward] = useState<FragmentAward | null>(null);
  const claim = useMutation({
    mutationFn: async (missionId: string) => api.claimMission({ profileId: profile.id, missionId }),
    onSuccess: (r) => {
      setFragmentAward(r.fragment);
      toast(tr(r.rewardCurrency === "gems" ? tr("Missão coletada: +{n} diamantes!") : tr("Missão coletada: +{n} moedas!"), { n: fmt(r.reward) }));
      void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao coletar.")),
  });
  const section = (kind: "diaria" | "semanal", title: string) => (
    <>
      <h3 className="mt-5 mb-2 font-black">{title}</h3>
      <div className="space-y-2">
        {MISSIONS.filter((m) => m.kind === kind).map((m) => {
          const prog = state.missions.find((x) => x.missionId === m.id);
          const progress = prog?.progress ?? 0;
          const target = prog?.target ?? 1;
          const claimed = prog?.claimed ?? false;
          const done = progress >= target;
          const pct = Math.min(100, Math.round((progress / target) * 100));
          return (
            <div key={m.id} className="gg-panel flex items-center gap-3 p-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--surface2)] text-[var(--gold)]">
                <Target size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-black">{tr(m.title)}</p>
                <p className="text-xs font-semibold text-[var(--dim)]">{tr(m.desc)}</p>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/50" role="progressbar" aria-valuenow={pct} aria-label={tr(m.title)}>
                  <div className="h-full rounded-full bg-gradient-to-r from-[#a855f7] to-[#38bdf8]" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-0.5 text-[11px] font-bold text-[var(--dim)] tabular-nums">
                  {fmt(progress)} / {fmt(target)}
                </p>
              </div>
              {claimed ? (
                <span className="flex shrink-0 items-center gap-1 text-sm font-black text-green-400">
                  <Check size={16} /> {tr("Coletado")}
                </span>
              ) : (
                <button
                  type="button"
                  className="gg-btn-gold flex shrink-0 items-center gap-1 px-3 py-2 text-sm disabled:opacity-40"
                  disabled={!done || claim.isPending}
                  onClick={() => claim.mutate(m.id)}
                >
                  {done ? <>{tr("Coletar")} · </> : null}{prog?.rewardCurrency === "gems" ? <Gem size={14} /> : <Coins size={14} />} {fmt(prog?.reward ?? 0)}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <ScreenHeader title={tr("Missões")} onBack={back} />
      {fragmentAward && <FragmentAwardCard award={fragmentAward} />}
      <p className="mt-3 flex items-center gap-1.5 rounded-xl border border-[rgba(168,85,247,0.45)] bg-[rgba(124,58,237,0.14)] px-3 py-2 text-xs leading-snug font-bold text-purple-200">
        <Puzzle size={15} className="shrink-0" aria-hidden /> {tr("Coletar missões também pode render fragmento de taco.")}
      </p>
      {section("diaria", tr("Missões diárias"))}
      {section("semanal", tr("Missões semanais"))}
      <p className="mt-4 text-center text-xs font-semibold text-[var(--dim)]">{tr("Missões diárias renovam à meia-noite; semanais, toda segunda-feira.")}</p>
    </div>
  );
}

function AchievementsScreen({ state, back }: { state: GameState; back: () => void }) {
  const unlocked = new Set(state.achievements);
  // progress toward the locked achievements that are pure counters
  // (Versão 2.23): before, a locked card just said "Bloqueada" and
  // the player had no idea how close they were
  const { profile } = state;
  const progressFor = (id: string): { cur: number; target: number } | null => {
    switch (id) {
      case "first-win":
        return { cur: profile.wins, target: 1 };
      case "wins-10":
        return { cur: profile.wins, target: 10 };
      case "wins-50":
        return { cur: profile.wins, target: 50 };
      case "pot-100":
        return { cur: profile.ballsPotted, target: 100 };
      case "pot-500":
        return { cur: profile.ballsPotted, target: 500 };
      case "rich-5000":
        return { cur: profile.coins, target: 5000 };
      case "collector-5":
        return { cur: state.ownedItems.length, target: 10 };
      case "online-wins-500":
        return { cur: state.onlineWins ?? 0, target: 500 };
      case "pot-5000":
        return { cur: profile.ballsPotted, target: 5000 };
      default:
        return null;
    }
  };
  const iconFor = (icon: string) => {
    const cls = "text-[var(--gold)]";
    switch (icon) {
      case "trophy":
        return <Trophy size={34} className={cls} aria-hidden />;
      case "medal":
        return <Medal size={34} className={cls} aria-hidden />;
      case "crown":
        return <Crown size={34} className={cls} aria-hidden />;
      case "target":
        return <Target size={34} className={cls} aria-hidden />;
      case "flame":
        return <Flame size={34} className={cls} aria-hidden />;
      case "zap":
        return <Zap size={34} className={cls} aria-hidden />;
      case "nine":
        return <BallDot n={9} size={36} />;
      case "award":
        return <Award size={34} className={cls} aria-hidden />;
      case "coins":
        return <Coins size={34} className={cls} aria-hidden />;
      default:
        return <Package size={34} className={cls} aria-hidden />;
    }
  };
  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <ScreenHeader title={tr("Conquistas")} onBack={back} />
      <p className="mt-2 text-sm font-semibold text-[var(--dim)]">
        {tr("{a} de {b} desbloqueadas", { a: unlocked.size, b: ACHIEVEMENTS.length })}
      </p>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-black/50" role="progressbar" aria-valuenow={Math.round((unlocked.size / Math.max(1, ACHIEVEMENTS.length)) * 100)} aria-label={tr("Progresso das conquistas")}>
        <div className="h-full rounded-full bg-gradient-to-r from-[#a855f7] to-[#f5c542]" style={{ width: `${Math.round((unlocked.size / Math.max(1, ACHIEVEMENTS.length)) * 100)}%` }} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        {ACHIEVEMENTS.map((a) => {
          const has = unlocked.has(a.id);
          return (
            <div key={a.id} className="gg-panel flex min-w-0 flex-col gap-2 overflow-hidden p-3" style={has ? { borderColor: "rgba(245,197,66,0.45)" } : undefined}>
              <span className="relative flex h-20 w-20 shrink-0 items-center justify-center" aria-hidden>
                {TROPHY_IMAGES[a.id] ? (
                  <img src={TROPHY_IMAGES[a.id]} alt="" className="h-20 w-20 object-contain" style={has ? undefined : { filter: "grayscale(1)", opacity: 0.45 }} loading="lazy" />
                ) : iconFor(a.icon)}
                {!has && (
                  <span className="absolute right-0 bottom-0 flex h-6 w-6 items-center justify-center rounded-full border border-white/25 bg-black/80 text-white">
                    <Lock size={13} aria-hidden />
                  </span>
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="leading-tight font-black tracking-tight [overflow-wrap:normal] [word-break:normal] [hyphens:none]">{tr(a.title)}</p>
                <p className="text-xs font-semibold text-[var(--dim)]">{compactTextNumbers(tr(a.desc))}</p>
                {has ? (
                  <p className="mt-0.5 text-xs font-black text-green-400">{tr("Desbloqueada")}</p>
                ) : (
                  (() => {
                    const prog = progressFor(a.id);
                    if (!prog) return <p className="mt-0.5 text-xs font-black text-[var(--dim)]">{tr("Bloqueada")}</p>;
                    const pct = Math.min(100, Math.round((Math.min(prog.cur, prog.target) / prog.target) * 100));
                    return (
                      <>
                        <div
                          className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/50"
                          role="progressbar"
                          aria-valuenow={pct}
                          aria-label={tr("Progresso de {title}", { title: tr(a.title) })}
                        >
                          <div className="h-full rounded-full bg-gradient-to-r from-[#a855f7] to-[#f5c542]" style={{ width: `${pct}%` }} />
                        </div>
                        <p className="mt-0.5 text-[11px] font-bold text-[var(--dim)] tabular-nums">
                          {fmt(Math.min(prog.cur, prog.target))} / {fmt(prog.target)}
                        </p>
                      </>
                    );
                  })()
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// -------------------------------------------------------------- tournaments --
// Versão 2.48: torneio virou EVENTO com jogadores de verdade — sem
// bots, sem adversário de teste. A chave nasce vazia ("A definir") e
// só enche com inscrições reais; a partida de cada fase é ao vivo
// (ensureLiveSession com tournamentId + tournamentStage) e só o
// vencedor avança a chave (updateTournament, com a prova da vitória
// no histórico). Rascunhos não aparecem aqui: só open/active/finished.
interface BracketMatch {
  stage: string;
  a: string;
  b: string;
  winner: string | null;
}

type TournamentListItem = ApiResponse<typeof api, "listTournaments">["tournaments"][number];

const STAGE_LABELS: Record<string, string> = {
  quarters: "Quartas de final",
  semis: "Semifinais",
  final: "Final",
};

const TOURNAMENT_STATUS_LABEL: Record<string, string> = {
  open: "Inscrições abertas",
  active: "Em andamento",
  finished: "Encerrado",
  draft: "Rascunho",
  cancelled: "Encerrado",
};

function tournamentPrizeText(t: {
  prizeCoins: number;
  prizeGems: number;
  prizeItemId: string | null;
}): string {
  const parts: string[] = [];
  if (t.prizeCoins > 0) parts.push(tr("{n} moedas", { n: fmt(t.prizeCoins) }));
  if (t.prizeGems > 0) parts.push(tr("{n} diamantes", { n: fmt(t.prizeGems) }));
  if (t.prizeItemId) {
    const item = getShopItems().find((i) => i.id === t.prizeItemId);
    parts.push(item ? itemName(item) : t.prizeItemId);
  }
  return parts.length > 0 ? parts.join(" + ") : tr("Sem prêmio configurado");
}

function fmtEventDate(iso: string | null): string | null {
  if (!iso) return null;
  const [y, m, d] = iso.split("-");
  return d && m && y ? `${d}/${m}/${y}` : iso;
}

/** Chaveamento redesenhado (pedido do dono): colunas claras por fase
 * (Quartas → Semis → Final), com rolagem horizontal no celular, linhas
 * ligando quem venceu para a próxima fase, vencedor destacado em
 * dourado, fase atual marcada e campeão no fim. Vagas vazias mostram
 * "Aguardando jogador" — nunca um bot. */
function BracketView({ bracket, profileName, badgeByName }: { bracket: BracketMatch[]; profileName: string; badgeByName?: Map<string, BadgeRole> }) {
  const byStage = (stage: string) => bracket.filter((m) => m.stage === stage);
  const quarters = byStage("quarters");
  const semis = byStage("semis");
  const finals = byStage("final");
  const currentStage =
    (["quarters", "semis", "final"] as const).find((s) =>
      byStage(s).some((m) => !m.winner && m.a !== "A definir" && m.b !== "A definir"),
    ) ?? null;
  const champion = finals[0]?.winner ?? null;

  const row = (name: string, m: BracketMatch) => {
    const waiting = name === "A definir";
    const won = m.winner === name;
    return (
      <span
        className={`flex min-w-0 items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-[13px] font-bold ${
          won
            ? "bg-[rgba(245,197,66,0.18)] text-[var(--gold)]"
            : waiting
              ? "bg-black/30 text-[var(--dim)] italic"
              : "bg-black/30"
        } ${name === profileName ? "ring-1 ring-[var(--accent)]" : ""}`}
      >
        <span className="min-w-0 leading-tight">{waiting ? tr("Aguardando jogador") : <PlayerName name={name} badgeRole={badgeByName?.get(name) ?? "player"} badgeSize={12} />}</span>
        {won && <Trophy size={13} className="shrink-0" aria-label={tr("Vencedor")} />}
      </span>
    );
  };
  const matchCard = (m: BracketMatch, key: number) => (
    <div key={key} className="space-y-1 rounded-xl border border-[var(--border)] bg-black/25 p-1.5">
      {row(m.a, m)}
      {row(m.b, m)}
    </div>
  );
  const column = (stage: "quarters" | "semis" | "final", matches: BracketMatch[], label: string) => (
    <div className="flex w-[196px] shrink-0 flex-col">
      <h4 className="mb-1.5 flex h-5 items-center gap-1.5 text-sm font-black text-[var(--gold)]">
        {stage === "final" ? <Crown size={15} aria-hidden /> : <Swords size={15} aria-hidden />} {label}
        {currentStage === stage && (
          <span className="rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-black tracking-wide text-white uppercase">{tr("Atual")}</span>
        )}
      </h4>
      <div className="flex h-[400px] flex-col justify-around gap-2">
        {matches.map((m, i) => matchCard(m, i))}
      </div>
    </div>
  );
  // Linhas do chaveamento: os centros dos confrontos caem nas frações
  // 1/8, 3/8, 5/8, 7/8 (quartas), 1/4, 3/4 (semis) e 1/2 (final) da
  // altura de 400 px — o SVG liga cada vencedor à próxima fase.
  const connector = (from: "quarters" | "semis") => (
    <div className="w-[20px] shrink-0 pt-[26px]" aria-hidden>
      <svg className="h-[400px] w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
        {from === "quarters" ? (
          <>
            <path
              d="M0 12.5 H50 V37.5 M50 25 H100"
              fill="none"
              stroke="#f5c542"
              strokeWidth="3"
              vectorEffect="non-scaling-stroke"
              opacity="0.75"
            />
            <path
              d="M0 62.5 H50 V87.5 M50 75 H100"
              fill="none"
              stroke="#f5c542"
              strokeWidth="3"
              vectorEffect="non-scaling-stroke"
              opacity="0.75"
            />
          </>
        ) : (
          <path
            d="M0 25 H50 V75 M50 50 H100"
            fill="none"
            stroke="#f5c542"
            strokeWidth="3"
            vectorEffect="non-scaling-stroke"
            opacity="0.75"
          />
        )}
      </svg>
    </div>
  );

  return (
    <div>
      <div className="flex items-stretch gap-0 overflow-x-auto pb-1">
        {column("quarters", quarters, tr("Quartas"))}
        {connector("quarters")}
        {column("semis", semis, tr("Semis"))}
        {connector("semis")}
        {column("final", finals, tr("Final"))}
      </div>
      {champion && (
        <p className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-[rgba(245,197,66,0.6)] bg-[rgba(245,197,66,0.12)] px-3 py-2.5 text-center text-sm font-black text-[var(--gold)]">
          <Crown size={17} aria-hidden /> {tr("Campeão")}: {champion}
          {champion === profileName && tr(" — você venceu o torneio!")}
        </p>
      )}
    </div>
  );
}

function TournamentsScreen({
  state,
  back,
  startMatch,
  toast,
}: {
  state: GameState;
  back: () => void;
  startMatch: (l: LaunchInfo) => void;
  toast: (m: string) => void;
}) {
  const { profile } = state;
  const queryClient = useQueryClient();
  const listQ = useQuery({
    queryKey: ["tournaments", profile.id],
    queryFn: () => api.listTournaments({ profileId: profile.id }),
  });
  // Diretório público de jogadores: resolve o nome do adversário da
  // chave para o id do perfil que o ensureLiveSession exige.
  const playersQ = useQuery({ queryKey: ["players"], queryFn: () => api.listPlayers({}) });
  const [enteringId, setEnteringId] = useState<number | null>(null);
  const [startingLive, setStartingLive] = useState(false);
  // v5.0 (versus no torneio): mostra o adversário da chave antes da mesa
  const [tVersus, setTVersus] = useState<{ opp: VersusPlayer; launch: LaunchInfo } | null>(null);
  const [tVersusSeconds, setTVersusSeconds] = useState(4);
  useEffect(() => {
    if (!tVersus) return;
    if (tVersusSeconds <= 0) {
      const launch = tVersus.launch;
      setTVersus(null);
      startMatch(launch);
      return;
    }
    const t = window.setTimeout(() => setTVersusSeconds((x) => x - 1), 1000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tVersus, tVersusSeconds]);

  const enter = useMutation({
    mutationFn: async (tournamentId: number) => {
      setEnteringId(tournamentId);
      return api.enterTournament({ profileId: profile.id, tournamentId });
    },
    onSuccess: (r) => {
      toast(
        r.status === "active"
          ? tr("Inscrição confirmada — as 8 vagas fecharam e o torneio começou! Boa sorte.")
          : tr("Inscrição confirmada! Boa sorte no torneio."),
      );
      void queryClient.invalidateQueries({ queryKey: ["tournaments", profile.id] });
    },
    onError: (e) => toast(e instanceof Error ? tr(e.message) : tr("Erro ao entrar no torneio.")),
    onSettled: () => setEnteringId(null),
  });

  const tournaments = listQ.data?.tournaments ?? [];
  const badgeByName = new Map<string, BadgeRole>(
    (playersQ.data?.players ?? []).map((p) => [p.name, p.badgeRole]),
  );
  badgeByName.set(profile.name, badgeRoleOfProfile(profile));
  const joinedActive = tournaments.find((t) => t.status === "active" && t.joined);
  const finished = tournaments.filter((t) => t.status === "finished");
  const myNext = joinedActive
    ? joinedActive.bracket.find(
        (m) => !m.winner && (m.a === profile.name || m.b === profile.name) && m.a !== "A definir" && m.b !== "A definir",
      )
    : undefined;

  // A partida da fase é AO VIVO contra o outro jogador da chave — o
  // servidor valida o confronto antes de abrir a sessão (sem aposta).
  const playMatch = async () => {
    if (!joinedActive || !myNext || startingLive) return;
    const opponentName = myNext.a === profile.name ? myNext.b : myNext.a;
    const opp = playersQ.data?.players.find((p) => p.name === opponentName);
    if (!opp) {
      toast(tr("Não encontrei o perfil do adversário — tente de novo em instantes."));
      return;
    }
    setStartingLive(true);
    try {
      const stage = myNext.stage as "quarters" | "semis" | "final";
      const { session } = await api.ensureLiveSession({
        profileId: profile.id,
        opponentProfileId: opp.id,
        mode: "8ball",
        tournamentId: joinedActive.id,
        tournamentStage: stage,
      });
      const config = buildMatchConfig(profile, "8ball", "ai", "medio");
      config.opponentName = opp.name;
      config.online = true;
      config.opponentProfileId = opp.id;
      config.opponentAvatarKey = opp.avatar;
      config.opponentPhotoUrl = opp.photoUrl || undefined;
      config.opponentLevel = opp.level;
      config.opponentBadgeRole = opp.badgeRole;
      config.opponentLeagueDivision = opp.leagueDivision;
      config.live = true;
      applyMatchBalls(config, session.matchBallsId);
      setTVersusSeconds(4);
      setTVersus({
        opp: {
          name: opp.name,
          avatar: opp.avatar,
          photoUrl: opp.photoUrl,
          level: opp.level,
          badgeRole: opp.badgeRole,
        },
        launch: {
          config,
          live: { sessionId: session.sessionId },
          tournament: { id: joinedActive.id, stage },
        },
      });
    } catch (e) {
      toast(e instanceof Error ? tr(e.message) : tr("Não foi possível abrir a partida do torneio."));
    } finally {
      setStartingLive(false);
    }
  };

  const tournamentCard = (t: TournamentListItem) => {
    const date = fmtEventDate(t.eventDate);
    return (
      <div key={t.id} className="gg-panel p-4">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 flex-1 text-base leading-snug font-black break-words">{t.name}</p>
          <span
            className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-black whitespace-nowrap ${
              t.status === "open"
                ? "bg-green-500/20 text-green-300"
                : t.status === "active"
                  ? "bg-[rgba(245,197,66,0.2)] text-[var(--gold)]"
                  : "bg-black/40 text-[var(--dim)]"
            }`}
          >
            {tr(TOURNAMENT_STATUS_LABEL[t.status] ?? t.status)}
          </span>
        </div>
        <div className="mt-2 space-y-1 text-sm font-bold">
          {date && (
            <p className="flex items-center gap-1.5 text-[var(--dim)]">
              <CalendarCheck size={15} className="shrink-0 text-[var(--gold)]" aria-hidden /> {tr("Data do evento:")}{" "}
              <span className="text-white">{date}</span>
            </p>
          )}
          <p className="flex items-center gap-1.5 text-[var(--dim)]">
            <Trophy size={15} className="shrink-0 text-[var(--gold)]" aria-hidden /> {tr("Prêmio:")}{" "}
            <span className="text-[var(--gold)]">{tournamentPrizeText(t)}</span>
          </p>
          <p className="flex items-center gap-1.5 text-[var(--dim)]">
            <Users size={15} className="shrink-0" aria-hidden /> {tr("Vagas:")}{" "}
            <span className="text-white">
              {t.slotsFilled}/8
            </span>
            {t.joined && (
              <span className="rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-black text-white">{tr("VOCÊ ESTÁ INSCRITO")}</span>
            )}
          </p>
          {t.minLevel !== null && (
            <p className="flex items-center gap-1.5 text-[var(--dim)]">
              <Medal size={15} className="shrink-0" aria-hidden /> {tr("Rank mínimo:")}{" "}
              <span className="text-white">{tr("nível {n}", { n: t.minLevel })}</span>
            </p>
          )}
          {t.invitedIds.length > 0 && (
            <p className="text-xs font-semibold text-[var(--dim)]">
              {tr("Torneio por convite")} — {t.invitedIds.length}{" "}
              {t.invitedIds.length === 1 ? tr("convidado") : tr("convidados")}.
            </p>
          )}
        </div>
        {!t.canEnter && t.enterReason && (
          <p className="mt-2 rounded-lg bg-black/30 px-2.5 py-1.5 text-xs leading-relaxed font-semibold text-[var(--dim)]">
            {tr(t.enterReason)}
          </p>
        )}
        {t.canEnter && (
          <button
            type="button"
            className="gg-btn-gold mt-3 w-full px-6 py-3 disabled:opacity-45"
            onClick={() => enter.mutate(t.id)}
            disabled={enter.isPending}
          >
            {enteringId === t.id ? tr("Inscrevendo…") : tr("Entrar no torneio")}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <ScreenHeader title={tr("Torneios")} onBack={back} />
      <div
        className="gg-panel gg-glow mt-4 p-5 text-center"
        style={{ background: "linear-gradient(160deg, rgba(124,58,237,0.45), rgba(21,11,38,0.97) 65%)" }}
      >
        <img src={TROPHY_ART} alt="" aria-hidden draggable={false} className="mx-auto h-[76px] w-[76px] rounded-2xl object-cover select-none" style={{ boxShadow: "0 0 22px rgba(245,197,66,0.5)" }} />
        <h2 className="gg-gold-text mt-1 text-2xl font-black italic">{tr("TORNEIOS GG BILHAR")}</h2>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed font-semibold text-[var(--dim)]">{tr("Torneios de evento com jogadores de verdade — sem bots, sem adversário de teste. Entre num evento liberado, vença as quartas, a semifinal e a final ao vivo para levar a premiação.")}</p>
      </div>

      {listQ.isPending && <p className="mt-4 text-sm font-bold text-[var(--dim)]">{tr("Carregando torneios…")}</p>}
      {listQ.isError && (
        <p className="mt-4 text-sm font-bold text-red-300">{tr("Não foi possível carregar os torneios. Volte e tente de novo.")}</p>
      )}
      {!listQ.isPending && tournaments.length === 0 && (
        <p className="mt-4 text-sm font-bold text-[var(--dim)]">{tr("Nenhum torneio liberado por aqui ainda — quando a Staff abrir um evento, ele aparece aqui.")}</p>
      )}

      {joinedActive && (
        <div className="gg-panel mt-4 p-4">
          <h3 className="mb-1 font-black">{tr("{name} — chave do torneio", { name: joinedActive.name })}</h3>
          <p className="mb-3 text-xs font-semibold text-[var(--dim)]">{tr("Prêmio:")}<span className="text-[var(--gold)]">{tournamentPrizeText(joinedActive)}</span>
          </p>
          <BracketView bracket={joinedActive.bracket} profileName={profile.name} badgeByName={badgeByName} />
          {myNext && (
            <button
              type="button"
              className="gg-btn-gold gg-pop mt-4 w-full px-6 py-3 disabled:opacity-45"
              onClick={() => void playMatch()}
              disabled={startingLive}
            >
              <Play size={16} className="mr-1 inline" fill="currentColor" />
              {startingLive
                ? tr("Abrindo partida…")
                : tr("Jogar {stage} vs {name}", { stage: tr(STAGE_LABELS[myNext.stage] ?? tr("fase")), name: myNext.a === profile.name ? myNext.b : myNext.a })}
            </button>
          )}
          {!myNext && (
            <p className="mt-3 text-center text-sm font-bold text-[var(--dim)]">{tr("Aguardando definição do próximo confronto…")}</p>
          )}
        </div>
      )}

      {tournaments.length > 0 && (
        <>
          <h3 className="mt-6 mb-2 flex items-center gap-2 font-black">
            <Swords size={16} className="text-[var(--gold)]" />{tr("Torneios")}</h3>
          <div className="space-y-2">{tournaments.filter((t) => t.id !== joinedActive?.id).map(tournamentCard)}</div>
        </>
      )}

      {finished.length > 0 && (
        <>
          <h3 className="mt-6 mb-2 flex items-center gap-2 font-black">
            <Flag size={16} className="text-[var(--gold)]" /> {tr("Torneios encerrados")}
          </h3>
          <div className="space-y-2">
            {finished.map((t) => {
              const champion = t.bracket.find((m) => m.stage === "final")?.winner ?? null;
              return (
                <div key={t.id} className="gg-panel p-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="min-w-0 flex-1 font-black break-words">{t.name}</p>
                    <span className="shrink-0 rounded-md bg-black/40 px-2 py-0.5 text-xs font-black text-[var(--dim)]">
                      {tr("ENCERRADO")}
                    </span>
                  </div>
                  {champion && (
                    <p className="mb-2 flex items-center gap-1.5 text-sm font-black text-[var(--gold)]">
                      <Crown size={15} aria-hidden /> {tr("Campeão")}: {champion}
                    </p>
                  )}
                  <BracketView bracket={t.bracket} profileName={profile.name} badgeByName={badgeByName} />
                </div>
              );
            })}
          </div>
        </>
      )}
      {tVersus && (
        <VersusOverlay
          me={{
            name: profile.name,
            avatar: profile.avatar,
            photoUrl: profile.photoUrl,
            level: profile.level,
            badgeRole: badgeRoleOfProfile(profile),
            equippedCue: profile.equippedCue,
            leagueDivision: state.league.division,
            leaguePoints: state.league.points,
            wins: profile.wins,
            matches: profile.matches,
          }}
          opponent={tVersus.opp}
          modeLabel={tr("Torneio · 8 Ball")}
          wager={null}
          seconds={tVersusSeconds}
          onEnterNow={() => { const launch = tVersus.launch; setTVersus(null); startMatch(launch); }}
          onLeave={() => setTVersus(null)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------- app --
function AppShell() {
  // Versão 2.63: assina o idioma — trocar PT/EN renderiza o app
  // inteiro de novo (splash, telas e partida) com os textos traduzidos.
  useLang();
  const queryClient = useQueryClient();
  const [profileId, setProfileId] = useState<number | null>(() => {
    // v4.9: gg-profile corrompido virava NaN (≠ null) e o app
    // tentava carregar o perfil NaN para sempre. Parser estrito +
    // limpeza do valor inválido (e do token órfão dele).
    const id = getStoredProfileId();
    if (id === null && localStorage.getItem("gg-profile") !== null) {
      localStorage.removeItem("gg-profile");
      localStorage.removeItem("gg-session");
    }
    return id;
  });
  const [screen, setScreen] = useState<Screen>("lobby");
  const [sessionNotice, setSessionNotice] = useState(false);
  const salaryNoticeRef = useRef<string | null>(null);
  const appRewardTriedRef = useRef(false);
  // v4.9 (auditoria): logout/troca de conta limpa TODO o cache de
  // queries — perfil público (likedByMe), estado, amigos, chat etc.
  // da conta anterior não vazam para a próxima. Roda em efeito
  // (depois do render, já sem o perfil antigo ativo) para não
  // disparar refetch com o token já removido. Catálogo público
  // simplesmente recarrega.
  const prevProfileIdRef = useRef<number | null>(profileId);
  useEffect(() => {
    const prev = prevProfileIdRef.current;
    prevProfileIdRef.current = profileId;
    if (prev !== null && prev !== profileId) {
      queryClient.clear();
      salaryNoticeRef.current = null;
      appRewardTriedRef.current = false;
    }
  }, [profileId, queryClient]);
  // Sessão morta (v2.77): o wrapper da API apaga token/perfil e dispara
  // este evento uma vez; aqui o app sai limpo para a tela de Entrar com
  // "Sua sessão expirou, entre de novo" — sem loop de getState com
  // token morto e sem parecer senha errada.
  useEffect(() => {
    const onExpired = () => {
      setSessionNotice(true);
      setProfileId(null);
      setLaunch(null);
      setScreen("lobby");
      void queryClient.removeQueries({ queryKey: ["state"] });
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [queryClient]);
  // Desafio direto da tela de Amigos (v2.76): nome do amigo desafiado;
  // a tela Online consome e cria o código de convite sozinha.
  const [challengeName, setChallengeName] = useState<string | null>(null);
  const [launch, setLaunch] = useState<LaunchInfo | null>(null);
  const appRootRef = useRef<HTMLDivElement>(null);
  // Versão 2.66: ao trocar de tela, voltar ao topo. A raiz rolável do
  // espaço é um div fixed com overflow auto (o shell do Hatch) — o
  // window nunca rola — então zerar o scroll dos ancestrais do App.
  // Sem isso, abrir a Liga (ou qualquer tela) a partir de uma tela
  // rolada caía no meio da tela nova, escondendo o topo.
  useEffect(() => {
    let el: HTMLElement | null = appRootRef.current;
    while (el) {
      if (el.scrollTop > 0) el.scrollTop = 0;
      el = el.parentElement;
    }
    window.scrollTo(0, 0);
  }, [screen]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  // v5.0: sons de interface (clique curto gerado, sem arquivo) —
  // respeitam o interruptor de som existente (gg-muted).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest("button, a");
      if (el && !(el as HTMLButtonElement).disabled) playUiClick();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  const toastTimer = useRef<number | undefined>(undefined);
  const toast = (m: string) => {
    setToastMsg(m);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 3800);
  };

  const stateQ = useQuery({
    queryKey: ["state", profileId],
    queryFn: () =>
      api.getState({
        profileId: profileId!,
        // Versão 2.47 (A13): o cliente se identifica — o servidor nega
        // leitura de OUTRO perfil sem sessão válida do dono. Sem token
        // (perfil legado), a leitura continua liberada.
        callerProfileId: profileId!,
        sessionToken: localStorage.getItem("gg-session") ?? undefined,
      }),
    enabled: profileId != null,
    // Sessão inválida não se repete: era isso que gerava 3 eventos
    // sessao_invalida_leitura em 3 segundos no registro do Admin.
    retry: (failureCount, error) => !isSessionError(error) && failureCount < 3,
  });

  // Reserva da saída limpa: se o erro de sessão chegar pela query antes
  // do evento do wrapper, limpa do mesmo jeito (uma vez só).
  // v2.78: só se o perfil guardado ainda é este — erro atrasado de um
  // perfil anterior não derruba o login atual.
  useEffect(() => {
    if (
      stateQ.error &&
      isSessionError(stateQ.error) &&
      profileId != null &&
      localStorage.getItem("gg-profile") === String(profileId)
    ) {
      clearExpiredSession(localStorage.getItem("gg-session"));
    }
  }, [stateQ.error, profileId]);

  // Salário de admin (v2.77): quando o salário mensal cai (primeira
  // atividade a partir do dia 1º), o servidor manda o aviso uma vez
  // no estado — aqui vira toast e o saldo já vem atualizado.
  useEffect(() => {
    const notice = stateQ.data?.adminSalaryNotice;
    if (!notice || profileId == null) return;
    const key = `${profileId}:${notice.month}`;
    if (salaryNoticeRef.current === key) return;
    salaryNoticeRef.current = key;
    toast(tr("Salário de admin: +{n} diamantes", { n: fmt(notice.amount) }));
  }, [stateQ.data?.adminSalaryNotice, profileId]);

  // Painel Admin live catalog: edited/new/removed shop items from the server
  // are applied over the built-in catalog, then a tick re-renders the app so
  // the shop, previews and matches all read the updated items.
  const catalogQ = useQuery({ queryKey: ["catalog"], queryFn: () => api.getCatalogSync({}) });
  const [, setCatalogTick] = useState(0);
  useEffect(() => {
    if (catalogQ.data) {
      applyCatalogSync(catalogQ.data.overrides, catalogQ.data.customItems, catalogQ.data.removedIds);
      setCatalogTick((t) => t + 1);
    }
  }, [catalogQ.data]);

  // Roleta de Prêmios (Versão 2.35): play-time heartbeat — while the
  // app is open, every 30s the server banks the REAL elapsed time
  // toward the hourly free spin (it caps each tick, so an idle tab or
  // a script can never bank more than honest play). Runs during
  // matches too: time in a match is time in the game.
  useEffect(() => {
    if (profileId == null) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const r = await api.rouletteTick({ profileId });
        if (!cancelled && r.granted > 0) {
          toast(
            r.granted === 1
              ? tr("Roleta de Prêmios: +1 rodada por 1h de jogo!")
              : tr("Roleta de Prêmios: +{n} rodadas por tempo de jogo!", { n: r.granted }),
          );
          void queryClient.invalidateQueries({ queryKey: ["roulette", profileId] });
        }
      } catch {
        // best-effort heartbeat: a failed tick just delays the credit
      }
    };
    void tick();
    const iv = window.setInterval(() => void tick(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(iv);
    };
  }, [profileId, queryClient]);

  // Bônus do app (Versão 2.44): na primeira abertura do aplicativo
  // (plataforma nativa Capacitor) com um perfil logado, o servidor
  // credita 30 diamantes — uma vez por perfil e por aparelho. Só roda
  // uma vez por sessão; o servidor é quem trava o segundo resgate, e
  // quem já recebeu não vê o aviso de novo.
  useEffect(() => {
    if (profileId == null || appRewardTriedRef.current) return;
    if (!isNativeApp()) return;
    appRewardTriedRef.current = true;
    void api
      .claimAppReward({
        profileId,
        deviceId: getDeviceId(),
        // Versão 2.47 (A10c): o bônus exige sessão válida quando o
        // cliente tem uma — o deviceId sozinho pode ser inventado.
        sessionToken: localStorage.getItem("gg-session") ?? undefined,
      })
      .then((r) => {
        if (r.credited) {
          toast(tr("Você ganhou 30 diamantes por jogar no app!"));
          void queryClient.invalidateQueries({ queryKey: ["state", profileId] });
        }
      })
      .catch(() => {
        // best-effort: o bônus pode ser tentado de novo na próxima abertura
        appRewardTriedRef.current = false;
      });
  }, [profileId, queryClient]);

  const enterProfile = (id: number, sessionToken?: string) => {
    localStorage.setItem("gg-profile", String(id));
    // Sessão de login (Versão 2.46): o token prova que este aparelho
    // entrou com a senha do dono — as ações de Admin exigem ele.
    // v2.78: sem token novo, o token antigo (de outro perfil) nunca
    // fica guardado junto do perfil novo — token de um + perfil de
    // outro = "sessão expirada" na primeira chamada.
    if (sessionToken) localStorage.setItem("gg-session", sessionToken);
    else localStorage.removeItem("gg-session");
    setSessionNotice(false);
    setProfileId(id);
    setScreen("lobby");
  };
  const switchProfile = () => {
    // Logout de verdade (v2.47, M-02): revoga a sessão no servidor
    // ANTES de limpar o aparelho — sem isso o token continuaria válido
    // por 30 dias mesmo depois de "sair". A revogação é best-effort
    // (o servidor pode ainda não oferecer a ação); a limpeza local
    // acontece de todo jeito. O token é lido de forma síncrona dentro
    // de logoutServerSession, então pode ser chamado antes dos
    // removeItem abaixo sem precisar aguardar.
    if (profileId != null) void logoutServerSession(profileId).catch(() => undefined);
    localStorage.removeItem("gg-profile");
    localStorage.removeItem("gg-session");
    setProfileId(null);
    setLaunch(null);
    setScreen("lobby");
  };

  // Versão 2.48 (torneio de evento): SÓ o vencedor avança a chave —
  // o perdedor só vê a chave atualizada no próximo poll da lista, e
  // ninguém decide os outros confrontos (cada vencedor avança o seu
  // quando vence a partida ao vivo dele). fillNext: semi[i].a/b são os
  // vencedores das quartas[2i]/[2i+1]; final.a/b, os das semis[0]/[1].
  // A coroação (champion) paga a premiação configurada.
  const handleTournamentResult = async (won: boolean) => {
    if (!launch?.tournament || profileId == null || !stateQ.data) return;
    const { id, stage } = launch.tournament;
    const playerName = stateQ.data.profile.name;
    if (!won) {
      toast(tr("Eliminado do torneio. Boa sorte no próximo!"));
      void queryClient.invalidateQueries({ queryKey: ["tournaments", profileId] });
      return;
    }
    try {
      const { tournaments } = await api.listTournaments({ profileId });
      const t = tournaments.find((x) => x.id === id);
      if (!t || t.status !== "active") return;
      const bracket: BracketMatch[] = t.bracket.map((m) => ({ ...m }));
      const mine = bracket.find(
        (m) => m.stage === stage && !m.winner && (m.a === playerName || m.b === playerName),
      );
      if (!mine) return; // match already decided (e.g. replay) — never rewrite the bracket
      mine.winner = playerName;
      const fillNext = (from: string, to: string) => {
        const winners = bracket.filter((m) => m.stage === from).map((m) => m.winner);
        const targets = bracket.filter((m) => m.stage === to);
        targets.forEach((m, i) => {
          const wa = winners[i * 2] ?? null;
          const wb = winners[i * 2 + 1] ?? null;
          if (wa && m.a === "A definir") m.a = wa;
          if (wb && m.b === "A definir") m.b = wb;
        });
      };
      if (stage === "quarters") fillNext("quarters", "semis");
      if (stage === "semis") fillNext("semis", "final");
      const res = await api.updateTournament({ profileId, tournamentId: id, bracket });
      if (res.champion) {
        const prizeItem = res.prizePaid.itemId ? getShopItems().find((i) => i.id === res.prizePaid.itemId) : undefined;
        const prizeItemName = res.prizePaid.itemId ? (prizeItem ? itemName(prizeItem) : res.prizePaid.itemId) : null;
        const prizeParts: string[] = [];
        if (res.prizePaid.coins > 0) prizeParts.push(tr("{n} moedas", { n: fmt(res.prizePaid.coins) }));
        if (res.prizePaid.gems > 0) prizeParts.push(tr("{n} diamantes", { n: fmt(res.prizePaid.gems) }));
        if (prizeItemName) prizeParts.push(prizeItemName);
        toast(
          prizeParts.length > 0
            ? tr("CAMPEÃO DO TORNEIO! Você ganhou {prize}.", { prize: prizeParts.join(" + ") })
            : tr("CAMPEÃO DO TORNEIO!"),
        );
      } else {
        toast(tr("Vitória! Você avançou na chave do torneio."));
      }
      void queryClient.invalidateQueries({ queryKey: ["tournaments", profileId] });
      void queryClient.invalidateQueries({ queryKey: ["state", profileId] });
    } catch (e) {
      toast(e instanceof Error ? tr(e.message) : tr("Não foi possível atualizar a chave do torneio."));
    }
  };

  if (profileId == null) {
    return (
      <div className="min-h-dvh" style={{ background: "radial-gradient(120% 90% at 50% 0%, #2a1350 0%, #07030d 60%)" }}>
        <Splash onEnter={enterProfile} sessionNotice={sessionNotice} />
        <Toast msg={toastMsg} />
      </div>
    );
  }

  if (stateQ.isPending || !stateQ.data) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <Logo compact />
        {stateQ.isError ? (
          <>
            <p className="text-sm font-semibold text-[var(--dim)]">
              {tr("Não foi possível carregar seu perfil. Ele pode ter sido removido.")}
            </p>
            <button type="button" className="gg-btn-primary px-4 py-2.5" onClick={switchProfile}>
              {tr("Voltar à tela inicial")}
            </button>
          </>
        ) : (
          <p className="text-sm font-bold text-[var(--dim)]">{tr("Carregando seu jogo…")}</p>
        )}
        <Toast msg={toastMsg} />
      </div>
    );
  }

  const state = stateQ.data;

  if (launch) {
    return (
      <>
        <GameScreen
          key={launch.live ? `live-${launch.live.sessionId}` : "solo"}
          state={state}
          launch={launch}
          toast={toast}
          onTournamentResult={(won) => void handleTournamentResult(won)}
          onRematchAccepted={(sessionId) =>
            setLaunch((prev) => (prev ? { ...prev, live: { sessionId } } : prev))
          }
          onExit={() => {
            const wasTournament = !!launch.tournament;
            setLaunch(null);
            void queryClient.invalidateQueries({ queryKey: ["state", profileId] });
            setScreen(wasTournament ? "tournaments" : "lobby");
          }}
        />
        <Toast msg={toastMsg} />
      </>
    );
  }

  const pendingMissions = state.missions.filter((m) => m.progress >= m.target && !m.claimed).length;

  return (
    <div ref={appRootRef} className="min-h-dvh pb-24" style={{ background: "radial-gradient(120% 70% at 50% 0%, #22104a 0%, #07030d 55%)", overflowX: "clip" }}>
      {screen === "lobby" && (
        <Lobby state={state} go={setScreen} startMatch={setLaunch} toast={toast} switchProfile={switchProfile} />
      )}
      {screen === "shop" && (
        <ShopScreen
          state={state}
          back={() => setScreen("lobby")}
          toast={toast}
          goAds={() => setScreen("ads")}
          goPass={() => setScreen("passe")}
          goRecharge={() => setScreen("recarga")}
          goFragments={() => setScreen("fragmentos")}
        />
      )}
      {screen === "colecao" && (
        <CollectionScreen state={state} back={() => setScreen("lobby")} go={setScreen} />
      )}
      {screen === "fragmentos" && (
        <FragmentsScreen state={state} back={() => setScreen("lobby")} toast={toast} goRecharge={() => setScreen("recarga")} go={setScreen} />
      )}
      {screen === "recarga" && (
        <RechargeScreen state={state} back={() => setScreen("lobby")} toast={toast} go={setScreen} />
      )}
      {screen === "passe" && (
        <PassScreen state={state} back={() => setScreen("lobby")} toast={toast} goRecharge={() => setScreen("recarga")} />
      )}
      {screen === "ads" && <AdsScreen state={state} back={() => setScreen("lobby")} toast={toast} goRecharge={() => setScreen("recarga")} />}
      {screen === "roleta" && (
        <RouletteScreen state={state} back={() => setScreen("lobby")} toast={toast} goRecharge={() => setScreen("recarga")} />
      )}
      {screen === "online" && (
        <OnlineScreen
          state={state}
          back={() => setScreen("lobby")}
          toast={toast}
          startMatch={setLaunch}
          challengeName={challengeName}
          onChallengeConsumed={() => setChallengeName(null)}
        />
      )}
      {screen === "friends" && (
        <FriendsScreen
          state={state}
          back={() => setScreen("lobby")}
          go={setScreen}
          toast={toast}
          onChallenge={(name) => {
            setChallengeName(name);
            setScreen("online");
          }}
        />
      )}
      {screen === "profile" && <ProfileScreen state={state} back={() => setScreen("lobby")} go={setScreen} toast={toast} />}
      {screen === "ranking" && <RankingScreen state={state} back={() => setScreen("lobby")} go={setScreen} toast={toast} />}
      {screen === "liga" && <LeagueScreen state={state} back={() => setScreen("lobby")} />}
      {screen === "natal" && (
        <ChristmasScreen state={state} back={() => setScreen("lobby")} toast={toast} go={setScreen} />
      )}
      {screen === "missions" && <MissionsScreen state={state} back={() => setScreen("lobby")} toast={toast} />}
      {screen === "achievements" && <AchievementsScreen state={state} back={() => setScreen("lobby")} />}
      {screen === "tournaments" && (
        <TournamentsScreen state={state} back={() => setScreen("lobby")} startMatch={setLaunch} toast={toast} />
      )}
      {screen === "admin" && (
        <Suspense fallback={<p className="p-6 text-center font-black">{tr("Carregando painel…")}</p>}>
          <AdminScreen back={() => setScreen("lobby")} toast={toast} currentProfileId={state.profile.id} />
        </Suspense>
      )}
      <BottomNav screen={screen} go={setScreen} missionsBadge={pendingMissions} />
      <HomeNoticesOverlay profileId={profileId} toast={toast} hidden={screen === "admin"} />
      <Toast msg={toastMsg} />
    </div>
  );
}

// Versão 2.63: o provedor de idioma envolve o app inteiro — a troca
// PT/EN re-renderiza splash, telas e partida com os textos traduzidos.
export function App() {
  return (
    <LangProvider>
      <Suspense fallback={<p className="p-6 text-center font-black">GG Bilhar…</p>}>
        <AppShell />
      </Suspense>
    </LangProvider>
  );
}
