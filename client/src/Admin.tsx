// GG Bilhar — Painel Admin: the owner controls the whole game from here.
// Players (coins, gems, level, stats, inventory, reset, delete), the shop
// catalog (edit any item, create new ones, remove items — all live in the
// shop and in matches) and the economy settings. Everything is backed by
// server actions; nothing here is local-only.

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Banknote,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Search,
  Clapperboard,
  Coins,
  Crown,
  Database,
  Gem,
  Gift,
  Medal,
  Megaphone,
  Package,
  Play,
  Plus,
  Puzzle,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  SlidersHorizontal,
  Trash2,
  Trophy,
  Undo2,
  Users,
  Wallet,
  X,
  Zap,
  MessageCircle,
} from "lucide-react";
import { api, type ApiResponse } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import {
  AVATARS,
  FRAGMENT_CUE_IDS,
  RARITY_COLORS,
  RARITY_LABELS,
  SHOP_ITEMS,
  avatarByKey,
  getShopItems,
  itemById,
  type AbilityKind,
  type CueDesign,
  type CueShape,
  type Rarity,
  type ShopItem,
  type SkinRank,
} from "./game/catalog";
import { BallSetDots, ItemPreview } from "./game/ItemPreview";
import { PlayerName, badgeRoleOfProfile } from "./game/PlayerName";
import { fmtCompact } from "./game/compactNumber";

const FIELDS = actionFields<typeof Actions>();

type AdminProfile = ApiResponse<typeof api, "adminListProfiles">["profiles"][number];
type CatalogSync = ApiResponse<typeof api, "getCatalogSync">;
type SupabaseStatus = ApiResponse<typeof api, "getSupabaseStatus">;

// Admin: fmt = valor EXATO (conferência, edição, toasts de saldo).
// Versão 2.88: exibição resumida (painel de totais, lista de
// jogadores) usa fmtCompact — 1K, 1,5M, 1B — com o exato no title.
const fmt = (n: number) => n.toLocaleString("pt-BR");

// Sessão de login (Versão 2.46): o token guardado no login prova que
// quem chama é o dono — o id do perfil sozinho não basta mais, porque
// qualquer um pode adivinhar um id. Todas as chamadas de Admin passam
// por aqui.
// PIN de segurança (Versão 2.47): segunda camada — o PIN é pedido toda
// vez que o Admin abre e vai em TODA ação de Admin; o servidor valida
// dono + sessão + PIN. O PIN vive só na memória enquanto o painel está
// aberto (nunca no localStorage) e é limpo ao sair do painel.
let adminPin = "";
function setAdminPin(pin: string) {
  adminPin = pin;
}

function adminAuth(callerId: number, pinOverride?: string) {
  const pin = pinOverride ?? adminPin;
  return {
    callerProfileId: callerId,
    sessionToken: localStorage.getItem("gg-session") ?? "",
    // Staff (v2.77) não tem PIN: sem PIN o campo nem vai — o servidor
    // autoriza pelo cargo + sessão. O dono manda o PIN como sempre.
    ...(pin ? { pin } : {}),
  };
}

const intOf = (s: string) => {
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) ? n : 0;
};

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-black/40 px-3 py-2 text-sm font-bold text-[var(--text)] outline-none focus:border-[var(--accent)]";
const labelCls = "mb-1 block text-[11px] font-black tracking-wide text-[var(--dim)] uppercase";

function AvatarMini({ avatarKey, size = 40 }: { avatarKey: string; size?: number }) {
  const a = avatarByKey(avatarKey);
  const Icon = a.icon;
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full text-white"
      style={{ width: size, height: size, background: a.bg }}
      aria-hidden
    >
      <Icon size={Math.round(size * 0.58)} strokeWidth={2.2} />
    </span>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const hex = /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000";
  return (
    <div>
      <span className={labelCls}>{label}</span>
      <span className="flex items-center gap-2">
        <input
          type="color"
          value={hex}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-[var(--border)] bg-black/40 p-1"
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${label} (código da cor)`}
          className={inputCls}
        />
        <span className="h-8 w-8 shrink-0 rounded-lg border border-white/20" style={{ background: value }} aria-hidden />
      </span>
    </div>
  );
}

function NumField({
  label,
  value,
  onChange,
  min,
  max,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  min?: number;
  max?: number;
}) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value)}
        className={inputCls}
        aria-label={label}
      />
    </label>
  );
}

// ------------------------------------------------------------- players tab --
function ProfileEditor({
  profile,
  toast,
  isCurrent,
  onDeleted,
  callerId,
}: {
  profile: AdminProfile;
  toast: (m: string) => void;
  isCurrent: boolean;
  onDeleted: () => void;
  callerId: number;
}) {
  const queryClient = useQueryClient();
  const [coinsSet, setCoinsSet] = useState(String(profile.coins));
  const [gemsSet, setGemsSet] = useState(String(profile.gems));
  const [adjCoins, setAdjCoins] = useState("1000");
  const [adjGems, setAdjGems] = useState("50");
  const [name, setName] = useState(profile.name);
  const [level, setLevel] = useState(String(profile.level));
  const [xp, setXp] = useState(String(profile.xp));
  const [wins, setWins] = useState(String(profile.wins));
  const [losses, setLosses] = useState(String(profile.losses));
  const [matches, setMatches] = useState(String(profile.matches));
  const [balls, setBalls] = useState(String(profile.ballsPotted));
  const [grantId, setGrantId] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const stateQ = useQuery({
    // Chave própria: ["state", id] é o estado do jogador logado no
    // AppShell — reusar aqui misturava o cache do alvo com o do dono.
    queryKey: ["admin-state", profile.id],
    queryFn: () =>
      api.getState({
        profileId: profile.id,
        // v2.78 (sessão do dono expirando): quem chama é o DONO
        // (callerId), não o jogador editado. Antes ia
        // callerProfileId = profile.id com o token do dono: o servidor
        // conferia a sessão DO ALVO com o token do dono, recusava com
        // "Sessão expirada" e a saída limpa apagava a sessão do dono
        // — abrir um jogador no Admin derrubava o login dele.
        callerProfileId: callerId,
        sessionToken: localStorage.getItem("gg-session") ?? undefined,
      }),
  });
  const owned = new Set(stateQ.data?.ownedItems ?? []);
  const grantable = getShopItems().filter((i) => !owned.has(i.id));

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-profiles"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-state", profile.id] });
    void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });
    void queryClient.invalidateQueries({ queryKey: ["profiles"] });
  };
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Erro no Painel Admin.");

  const setWallet = useMutation({
    mutationFn: async () =>
      api.adminSetWallet({ ...adminAuth(callerId), profileId: profile.id, coins: intOf(coinsSet), gems: intOf(gemsSet) }),
    onSuccess: (r) => {
      toast(`Saldo de ${profile.name} definido: ${fmt(r.coins)} moedas e ${fmt(r.gems)} diamantes.`);
      refresh();
    },
    onError: fail,
  });
  const adjust = useMutation({
    mutationFn: async (sign: 1 | -1) =>
      api.adminAdjustWallet({
        ...adminAuth(callerId),
        profileId: profile.id,
        coinsDelta: sign * Math.abs(intOf(adjCoins)),
        gemsDelta: sign * Math.abs(intOf(adjGems)),
      }),
    onSuccess: (r) => {
      toast(`Saldo atualizado: ${fmt(r.coins)} moedas e ${fmt(r.gems)} diamantes.`);
      refresh();
    },
    onError: fail,
  });
  // v4.9 (auditoria): botões rápidos de saldo viraram mutation —
  // antes eram chamadas soltas sem pending, e clique duplo (ou
  // clique durante outra gravação de saldo) creditava em dobro /
  // disputava com o "definir saldo exato" de valor velho.
  const quickAdjust = useMutation({
    mutationFn: async (v: { coinsDelta: number; gemsDelta: number; label: string }) =>
      api.adminAdjustWallet({ ...adminAuth(callerId), profileId: profile.id, coinsDelta: v.coinsDelta, gemsDelta: v.gemsDelta }),
    onSuccess: (_r, v) => {
      toast(`${v.label} para ${profile.name}.`);
      refresh();
    },
    onError: fail,
  });
  const walletPending = setWallet.isPending || adjust.isPending || quickAdjust.isPending;
  const updateProfile = useMutation({
    mutationFn: async () =>
      api.adminUpdateProfile({
        ...adminAuth(callerId),
        profileId: profile.id,
        name: name.trim(),
        level: intOf(level),
        xp: intOf(xp),
        wins: intOf(wins),
        losses: intOf(losses),
        matches: intOf(matches),
        ballsPotted: intOf(balls),
      }),
    onSuccess: () => {
      toast(`Perfil de ${name.trim()} salvo.`);
      refresh();
    },
    onError: fail,
  });
  const grant = useMutation({
    mutationFn: async (itemId: string) => api.adminGrantItem({ ...adminAuth(callerId), profileId: profile.id, itemId }),
    onSuccess: (_r, itemId) => {
      toast(`Item entregue para ${profile.name}.`);
      setGrantId("");
      void itemId;
      refresh();
    },
    onError: fail,
  });
  const revoke = useMutation({
    mutationFn: async (itemId: string) => api.adminRevokeItem({ ...adminAuth(callerId), profileId: profile.id, itemId }),
    onSuccess: () => {
      toast("Item removido do inventário.");
      refresh();
    },
    onError: fail,
  });
  const reset = useMutation({
    mutationFn: async () => api.adminResetProfile({ ...adminAuth(callerId), profileId: profile.id }),
    onSuccess: () => {
      toast(`${profile.name} foi reiniciado do zero.`);
      setConfirmReset(false);
      refresh();
    },
    onError: fail,
  });
  const del = useMutation({
    mutationFn: async () => api.adminDeleteProfile({ ...adminAuth(callerId), profileId: profile.id }),
    onSuccess: () => {
      toast(`Perfil ${profile.name} excluído.`);
      refresh();
      onDeleted();
    },
    onError: fail,
  });

  return (
    <div className="gg-panel gg-pop mt-3 p-4">
      <div className="flex items-center gap-3">
        <AvatarMini avatarKey={profile.avatar} size={46} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-black">
            {profile.name}
            {isCurrent && <span className="ml-2 rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-black">VOCÊ</span>}
          </p>
          <p className="text-xs font-bold text-[var(--dim)]">
            Nv. {profile.level} • {fmt(profile.wins)}V / {fmt(profile.losses)}D • {fmt(profile.matches)} partidas
          </p>
        </div>
      </div>

      {/* wallet */}
      <p className="mt-4 flex items-center gap-1.5 text-sm font-black">
        <Wallet size={15} className="text-[var(--gold)]" aria-hidden /> Carteira — moedas e diamantes
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="block">
          <span className={labelCls}>Moedas (definir)</span>
          <input {...FIELDS.adminSetWallet.coins} type="number" inputMode="numeric" value={coinsSet} onChange={(e) => setCoinsSet(e.target.value)} className={inputCls} aria-label="Definir moedas" />
        </label>
        <label className="block">
          <span className={labelCls}>Diamantes (definir)</span>
          <input {...FIELDS.adminSetWallet.gems} type="number" inputMode="numeric" value={gemsSet} onChange={(e) => setGemsSet(e.target.value)} className={inputCls} aria-label="Definir diamantes" />
        </label>
      </div>
      <button type="button" className="gg-btn-gold mt-2 w-full px-3 py-2 text-sm" onClick={() => setWallet.mutate()} disabled={walletPending}>
        Definir saldo exato
      </button>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <NumField label="Adicionar/remover moedas" value={adjCoins} onChange={setAdjCoins} />
        <NumField label="Adicionar/remover diamantes" value={adjGems} onChange={setAdjGems} />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" className="gg-btn-primary px-3 py-2 text-sm" onClick={() => adjust.mutate(1)} disabled={walletPending}>
          + Adicionar
        </button>
        <button type="button" className="gg-btn-ghost px-3 py-2 text-sm" onClick={() => adjust.mutate(-1)} disabled={walletPending}>
          − Remover
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {[1000, 10000, 100000].map((v) => (
          <button
            key={v}
            type="button"
            className="gg-btn-ghost px-2.5 py-1.5 text-xs disabled:opacity-45"
            disabled={walletPending}
            onClick={() => quickAdjust.mutate({ coinsDelta: v, gemsDelta: 0, label: `+${fmt(v)} moedas` })}
          >
            <Coins size={12} className="mr-1 inline text-[var(--gold)]" aria-hidden />+{fmt(v)}
          </button>
        ))}
        {[100, 1000].map((v) => (
          <button
            key={v}
            type="button"
            className="gg-btn-ghost px-2.5 py-1.5 text-xs disabled:opacity-45"
            disabled={walletPending}
            onClick={() => quickAdjust.mutate({ coinsDelta: 0, gemsDelta: v, label: `+${fmt(v)} diamantes` })}
          >
            <Gem size={12} className="mr-1 inline text-sky-300" aria-hidden />+{fmt(v)}
          </button>
        ))}
      </div>

      {/* profile stats */}
      <p className="mt-5 flex items-center gap-1.5 text-sm font-black">
        <SlidersHorizontal size={15} className="text-[var(--gold)]" aria-hidden /> Perfil e estatísticas
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="block">
          <span className={labelCls}>Nome</span>
          <input {...FIELDS.adminUpdateProfile.name} type="text" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} aria-label="Nome do jogador" />
        </label>
        <NumField label="Nível" value={level} onChange={setLevel} min={1} max={999} />
        <NumField label="XP no nível" value={xp} onChange={setXp} min={0} />
        <NumField label="Vitórias" value={wins} onChange={setWins} min={0} />
        <NumField label="Derrotas" value={losses} onChange={setLosses} min={0} />
        <NumField label="Partidas" value={matches} onChange={setMatches} min={0} />
        <NumField label="Bolas encaçapadas" value={balls} onChange={setBalls} min={0} />
      </div>
      <button type="button" className="gg-btn-primary mt-2 flex w-full items-center justify-center gap-1.5 px-3 py-2 text-sm" onClick={() => updateProfile.mutate()} disabled={updateProfile.isPending}>
        <Save size={15} aria-hidden /> Salvar perfil
      </button>

      {/* inventory */}
      <p className="mt-5 flex items-center gap-1.5 text-sm font-black">
        <Gift size={15} className="text-[var(--gold)]" aria-hidden /> Inventário — dar e tirar itens
      </p>
      <div className="mt-2 flex gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Item para entregar</span>
          <select value={grantId} onChange={(e) => setGrantId(e.target.value)} className={inputCls} aria-label="Item para entregar de graça" disabled={stateQ.isPending || stateQ.isError}>
            <option value="">Escolha um item para dar de graça…</option>
            {grantable.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="gg-btn-gold shrink-0 px-3 py-2 text-sm" disabled={!grantId || grant.isPending || stateQ.isPending || stateQ.isError} onClick={() => grantId && grant.mutate(grantId)}>
          Dar item
        </button>
      </div>
      <ul className="mt-2 space-y-1.5">
        {[...owned].map((id) => {
          const item = getShopItems().find((i) => i.id === id) ?? SHOP_ITEMS.find((i) => i.id === id);
          return (
            <li key={id} className="flex items-center gap-2 rounded-lg bg-black/30 px-3 py-2 text-sm font-bold">
              <span className="min-w-0 flex-1 truncate">{item?.name ?? id}</span>
              <button
                type="button"
                className="gg-btn-ghost flex shrink-0 items-center gap-1 px-2 py-1 text-xs"
                onClick={() => revoke.mutate(id)}
                disabled={revoke.isPending}
                aria-label={`Tirar ${item?.name ?? id} do inventário`}
              >
                <X size={13} aria-hidden /> Tirar
              </button>
            </li>
          );
        })}
        {/* v4.9: carregando, erro e vazio são estados diferentes —
            antes tudo virava "Carregando inventário…" para sempre */}
        {stateQ.isPending && <li className="text-xs font-semibold text-[var(--dim)]">Carregando inventário…</li>}
        {stateQ.isError && (
          <li className="flex items-center gap-2 text-xs font-semibold text-red-300">
            Não foi possível carregar o inventário.
            <button type="button" className="gg-btn-ghost px-2 py-1 text-xs" onClick={() => void stateQ.refetch()} disabled={stateQ.isFetching}>
              Tentar de novo
            </button>
          </li>
        )}
        {!stateQ.isPending && !stateQ.isError && owned.size === 0 && (
          <li className="text-xs font-semibold text-[var(--dim)]">Nenhum item no inventário.</li>
        )}
      </ul>

      {/* danger zone */}
      <div className="mt-5 grid grid-cols-2 gap-2">
        {confirmReset ? (
          <button type="button" className="rounded-xl bg-red-600 px-3 py-2 text-sm font-black text-white" onClick={() => reset.mutate()} disabled={reset.isPending}>
            Confirmar reinício?
          </button>
        ) : (
          <button type="button" className="gg-btn-ghost flex items-center justify-center gap-1.5 px-3 py-2 text-sm" onClick={() => setConfirmReset(true)}>
            <RotateCcw size={15} aria-hidden /> Reiniciar perfil
          </button>
        )}
        {confirmDelete ? (
          <button type="button" className="rounded-xl bg-red-600 px-3 py-2 text-sm font-black text-white" onClick={() => del.mutate()} disabled={del.isPending}>
            Confirmar exclusão?
          </button>
        ) : (
          <button type="button" className="gg-btn-ghost flex items-center justify-center gap-1.5 px-3 py-2 text-sm text-red-300" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={15} aria-hidden /> Excluir perfil
          </button>
        )}
      </div>
    </div>
  );
}

// --------------------------------------------------------------- items tab --
const ABILITY_KINDS: Array<{ kind: AbilityKind; label: string }> = [
  { kind: "mira-firme", label: "Mira Firme — linha de mira estendida" },
  { kind: "tacada-ouro", label: "Tacada Forte — mais força na próxima tacada" },
  { kind: "mira-neon", label: "Mira Neon — trajetória completa por alguns segundos" },
  { kind: "efeito-perfeito", label: "Efeito Perfeito — spin máximo" },
  { kind: "corte-luz", label: "Corte de Luz — linha de desvio por alguns segundos" },
  { kind: "assinatura-ouro", label: "Assinatura de Ouro — guias estendidas por alguns segundos" },
  { kind: "furia-dragao", label: "Fúria do Dragão — força máxima com chamas" },
  { kind: "chama-tripla", label: "Chama Tripla — efeito multiplicado" },
  { kind: "sorte-aipo", label: "Sorte do Aipo — bola na boca da caçapa cai" },
  { kind: "renascimento-fenix", label: "Renascimento da Fênix — bola 8 volta à mesa 1x por partida" },
];

const SHAPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Nenhuma (taco normal)" },
  { value: "trident", label: "Tridente (3 pontas)" },
  { value: "glove", label: "Luva de boxe" },
  { value: "umbrella", label: "Guarda-chuva" },
  { value: "rocket", label: "Foguete" },
  { value: "racket", label: "Raquete" },
  { value: "celery", label: "Aipo com folhas" },
  { value: "saber", label: "Sabre de luz — guarda dourada + lâmina ciano" },
  { value: "pen", label: "Caneta-tinteiro (pena dourada)" },
  { value: "dragon", label: "Cabeça de dragão dourada" },
  { value: "ice", label: "Cristais de gelo" },
  { value: "prism", label: "Cristal prismático" },
  { value: "inferno", label: "Inferno — chamas e gema de lava" },
  { value: "frostbite", label: "Frostbite — cristais de gelo azuis" },
  { value: "thunder", label: "Thunder — raio dourado" },
  { value: "phantom", label: "Phantom — gema fantasma roxa" },
  { value: "dragonking", label: "Dragon King — cabeça de dragão esmeralda" },
  { value: "phoenix", label: "Phoenix — penas de fogo" },
  { value: "divine", label: "Divine — auréola e estrela celestial" },
  { value: "venom", label: "Venom — caveira tóxica verde" },
  { value: "skullbat", label: "Venom — taco de beisebol com caveira (modelo 3D)" },
  { value: "gohanstaff", label: "Passe Dragon — bastão do Gohan (modelo 3D)" },
  { value: "bloodmoon", label: "Blood Moon — lua vermelha" },
  { value: "arcane", label: "Arcane — gema e anéis arcanos" },
  { value: "ocean", label: "Ocean Soul — gota e onda azuis" },
  { value: "diamond", label: "Diamond — cristal prismático grande" },
  { value: "reindeer", label: "Rena do Noel — chifres, nariz vermelho e sino" },
  { value: "broom", label: "Vassoura — cerdas de palha amarradas" },
  { value: "rocketship", label: "Foguete Espacial — janelinha, aletas e chama" },
  { value: "katana", label: "Katana — lâmina de aço e tsuba dourada" },
  { value: "blackanime", label: "Black Anime — textura do dono, asa para cima e fogo discreto" },
];

const DESIGN_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Nenhuma (cor lisa)" },
  { value: "wood", label: "Madeira com veios" },
  { value: "carbon-pro", label: "Carbono fosco profissional" },
  { value: "gold-engraved", label: "Ouro entalhado (Dourado)" },
  { value: "silver-engraved", label: "Prata entalhada (Prata)" },
  { value: "red-flames", label: "Chamas vermelhas (Vermelho)" },
  { value: "neon-circuit", label: "Circuitos neon roxos (Roxo Neon)" },
  { value: "crystal", label: "Cristal facetado transparente" },
  { value: "legend", label: "Lendário GG — ouro e violeta" },
  { value: "elite", label: "Elite GG — violeta e ouro" },
  { value: "trident-regal", label: "Tridente — branco, negro e ouro" },
  { value: "dragon-scales", label: "Escamas de dragão douradas" },
  { value: "pen-gold", label: "Caneta — ouro polido" },
  { value: "saber-energy", label: "Sabre — lâmina de energia ciano" },
  { value: "rocket-art", label: "Foguete — amarelo e painéis vermelhos" },
  { value: "glove-art", label: "Luva — negro, ouro e roxo" },
  { value: "umbrella-art", label: "Guarda-chuva — negro e roxo" },
  { value: "racket-art", label: "Raquete — carbono negro e roxo" },
  { value: "celery-art", label: "Aipo — talo verde com faixas de ouro" },
  { value: "lava", label: "Inferno — lava rachada" },
  { value: "ice-crystal", label: "Frostbite — cristal de gelo azul" },
  { value: "lightning", label: "Thunder — raios dourados em espiral" },
  { value: "phantom-art", label: "Phantom — espiral roxa e gema" },
  { value: "dragonking-art", label: "Dragon King — escamas verdes e ouro" },
  { value: "phoenix-art", label: "Phoenix — penas de ouro e fogo" },
  { value: "divine-art", label: "Divine — branco, ouro e estrelas" },
  { value: "venom-art", label: "Venom — caveira tóxica" },
  { value: "dragon-stars", label: "Passe Dragon — estrelas laranjas e runas (taco grátis)" },
  { value: "bloodmoon-art", label: "Blood Moon — lua de sangue" },
  { value: "arcane-art", label: "Arcane — runas roxas" },
  { value: "ocean-art", label: "Ocean Soul — ondas prateadas" },
  { value: "diamond-art", label: "Diamond — cristal prismático" },
  { value: "ice-eternal", label: "Gelo Eterno — cristal de gelo claro" },
  { value: "aurora-art", label: "Aurora Boreal — ondas verde-azuladas e violetas" },
  { value: "eclipse-art", label: "Eclipse Dourado — preto e filigranas de ouro" },
  { value: "prism-art", label: "Prisma — cristal violeta e ciano" },
  { value: "christmas-art", label: "Natal — vermelho, verde, neve e ouro" },
  { value: "broom-art", label: "Vassoura — madeira, corda e faixa vermelha" },
  { value: "rocketship-art", label: "Foguete Espacial — branco, vermelho e azul" },
  { value: "katana-art", label: "Katana — ondas de aço e cabo vermelho" },
  { value: "coroa-gg-art", label: "Coroa GG — filigrana dourada, espiral neon roxo e gema violeta" },
  { value: "madeira-nobre-art", label: "Madeira Nobre — veios nobres com filete dourado" },
  { value: "carnaval-art", label: "Carnaval GG — penas verde/rosa e confete dourado" },
];

const FRAME_ART_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Nenhuma (só a cor do anel)" },
  { value: "none", label: "Sem moldura (limpa)" },
  { value: "neon", label: "Neon rosa" },
  { value: "gold", label: "Ouro metálico" },
  { value: "diamond", label: "Diamantes" },
  { value: "vip", label: "VIP GG — anel fino dourado, coroa e placa VIP" },
  { value: "crown", label: "Coroa dourada" },
  { value: "prism", label: "Prisma ciano/violeta/rosa" },
  { value: "elite", label: "Elite violeta e ouro" },
  { value: "gems", label: "Dragon de diamantes" },
  { value: "medal", label: "Medalha Super Saiyajin" },
  { value: "christmas", label: "Natal — guirlanda com bolinhas" },
  { value: "neon-gg", label: "Neon Roxo GG — anel dourado, neon roxo, coroa e placa GG" },
];

const CATEGORY_LABELS: Record<ShopItem["category"], string> = {
  tacos: "Tacos",
  peles: "Skins",
  mesas: "Mesas",
  bolas: "Bolas",
  avatares: "Avatares",
  fotos: "Fotos",
  efeitos: "Efeitos",
  molduras: "Molduras",
};

function ItemEditor({
  initial,
  isNew,
  toast,
  onClose,
  callerId,
}: {
  initial: ShopItem;
  isNew: boolean;
  toast: (m: string) => void;
  onClose: () => void;
  callerId: number;
}) {
  const queryClient = useQueryClient();
  const [item, setItem] = useState<ShopItem>(initial);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const set = (patch: Partial<ShopItem>) => setItem((prev) => ({ ...prev, ...patch }));
  const isCue = item.category === "tacos" || item.category === "peles";
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Erro ao salvar o item.");
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["catalog"] });
    void queryClient.invalidateQueries({ queryKey: ["state"] });
  };

  const save = useMutation({
    mutationFn: async () => {
      const payload: ShopItem = {
        id: item.id.trim(),
        name: item.name.trim(),
        category: item.category,
        rarity: item.rarity,
        price: Math.max(0, Math.round(item.price) || 0),
        blurb: item.blurb,
      };
      if (item.category === "peles" && item.rank) payload.rank = item.rank;
      // v4.9 (auditoria): as três flags valem para QUALQUER categoria
      // (Moldura VIP é rewardOnly, tacos/molduras do passe são
      // passOnly) e vão EXPLÍCITAS, inclusive false — omitir apagava
      // a flag ao salvar e o item exclusivo entrava à venda; false
      // explícito distingue "desliguei de propósito" de override
      // antigo sem o campo (que herda do embutido no catálogo).
      payload.passOnly = !!item.passOnly;
      payload.eventOnly = !!item.eventOnly;
      payload.rewardOnly = !!item.rewardOnly;
      // A moeda valia só para tacos/peles — editar um item em gemas de
      // outra categoria (ex.: Mesa Diamante, Bolas Douradas) virava o
      // preço para moedas sem avisar. Agora vale para todas.
      if (item.currency) payload.currency = "gems";
      if (isCue) {
        payload.cueColors = item.cueColors ?? { shaft: "#c89b62", wrap: "#5b3a1e", tip: "#3b82f6" };
        if (item.cueGlow) payload.cueGlow = item.cueGlow;
        if (item.cueShape) payload.cueShape = item.cueShape;
        if (item.cueDesign) payload.cueDesign = item.cueDesign;
        if (item.stats) payload.stats = item.stats;
        if (item.ability) payload.ability = item.ability;
      }
      if (item.category === "mesas") {
        payload.felt = item.felt ?? "#1577d2";
        payload.rail = item.rail ?? "#3a2a1c";
        if (item.feltPattern) payload.feltPattern = item.feltPattern;
      }
      if (item.category === "bolas") {
        payload.ballColors = item.ballColors ?? {};
        if (item.ballDisc) payload.ballDisc = item.ballDisc;
        if (item.ballGlow) payload.ballGlow = true;
      }
      // selo/arte de Natal sobrevive à edição (mesa, bolas, moldura...)
      if (item.christmas) payload.christmas = true;
      if (item.carnival) payload.carnival = true;
      if (item.category === "avatares") payload.avatarKey = item.avatarKey ?? "astro";
      if (item.category === "efeitos") payload.fxColor = item.fxColor ?? "";
      if (item.category === "molduras") {
        payload.frameCss = item.frameCss ?? "transparent";
        if (item.crown) payload.crown = true;
        if (item.modelKey) payload.modelKey = item.modelKey;
        // arte desenhada da moldura (anel de diamantes, medalha, neon):
        // sem mandar, salvar no Admin apagava a arte dela na loja
        if (item.frameArt) payload.frameArt = item.frameArt;
      }
      return api.adminUpsertItem({ ...adminAuth(callerId), item: payload });
    },
    onSuccess: () => {
      toast(`"${item.name}" salvo — já está valendo na loja e nas partidas.`);
      refresh();
      onClose();
    },
    onError: fail,
  });

  const remove = useMutation({
    mutationFn: async () => api.adminRemoveItem({ ...adminAuth(callerId), itemId: item.id }),
    onSuccess: () => {
      toast(`"${item.name}" saiu da loja. Quem já tinha, mantém no inventário.`);
      refresh();
      onClose();
    },
    onError: fail,
  });

  const stats = item.stats;
  const ability = item.ability;
  const setStat = (key: keyof NonNullable<ShopItem["stats"]>, v: string) => {
    if (!stats) return;
    set({ stats: { ...stats, [key]: Math.max(0, Math.min(100, intOf(v))) } });
  };
  const setAbility = (patch: Partial<NonNullable<ShopItem["ability"]>>) => {
    if (!ability) return;
    set({ ability: { ...ability, ...patch } });
  };

  return (
    <div className="gg-panel gg-pop mt-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-base font-black">{isNew ? "Novo item" : `Editar: ${initial.name}`}</p>
        <button type="button" className="gg-btn-ghost flex h-9 w-9 items-center justify-center" onClick={onClose} aria-label="Fechar editor de item">
          <X size={17} />
        </button>
      </div>

      {(item.category === "tacos" || item.category === "peles" || item.category === "mesas") && (
        <div className="mt-3 overflow-hidden rounded-xl">
          {/* skins never spin — only Tacos-tab cues rotate */}
          <ItemPreview item={item} height={150} spin={item.category !== "peles"} />
        </div>
      )}
      {item.category === "avatares" && (
        <div className="mt-3 flex justify-center">
          <AvatarMini avatarKey={item.avatarKey ?? "astro"} size={76} />
        </div>
      )}
      {item.category === "efeitos" && (
        <div className="mt-3 flex justify-center">
          {item.fxColor ? (
            <span className="h-14 w-14 rounded-full" style={{ background: `radial-gradient(circle at 34% 30%, #fff, ${item.fxColor})`, boxShadow: `0 0 24px ${item.fxColor}` }} aria-hidden />
          ) : (
            <span className="h-14 w-14 rounded-full" style={{ background: "radial-gradient(circle at 34% 30%, #fff, #cfcfd6)" }} aria-hidden />
          )}
        </div>
      )}
      {item.category === "bolas" && (
        <div className="mt-3 flex justify-center" style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}>
          <BallSetDots item={item} size={26} />
        </div>
      )}
      {item.category === "molduras" && (
        <div className="mt-3 flex flex-col items-center justify-center">
          {item.crown && <Crown size={26} className="text-[#f5c542]" fill="#f5c542" aria-label="Moldura com coroa" />}
          <AvatarMini avatarKey="astro" size={76} />
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="block col-span-2">
          <span className={labelCls}>Nome do item</span>
          <input {...FIELDS.adminUpsertItem.item.name} type="text" value={item.name} onChange={(e) => set({ name: e.target.value })} className={inputCls} aria-label="Nome do item" />
        </label>
        <label className="block col-span-2">
          <span className={labelCls}>Descrição (aparece na loja)</span>
          <textarea {...FIELDS.adminUpsertItem.item.blurb} value={item.blurb} onChange={(e) => set({ blurb: e.target.value })} className={inputCls} rows={2} aria-label="Descrição do item" />
        </label>
        {isNew ? (
          <>
            <label className="block">
              <span className={labelCls}>Código (id único)</span>
              <input {...FIELDS.adminRemoveItem.itemId} type="text" value={item.id} onChange={(e) => set({ id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} className={inputCls} aria-label="Código único do item" />
            </label>
            <label className="block">
              <span className={labelCls}>Categoria</span>
              <select
                value={item.category}
                onChange={(e) => {
                  const category = e.target.value as ShopItem["category"];
                  const patch: Partial<ShopItem> = { category };
                  if ((category === "tacos" || category === "peles") && !item.cueColors) {
                    patch.cueColors = { shaft: "#c89b62", wrap: "#5b3a1e", tip: "#3b82f6" };
                    patch.stats = { precisao: 70, forca: 70, efeito: 70, controle: 70 };
                  }
                  if (category === "mesas" && !item.felt) {
                    patch.felt = "#1577d2";
                    patch.rail = "#3a2a1c";
                  }
                  if (category === "bolas" && !item.ballColors) {
                    patch.ballColors = { 1: "#f6c90e", 2: "#1d4ed8", 3: "#dc2626", 4: "#7c3aed", 5: "#f97316", 6: "#16a34a", 7: "#991b1b", 8: "#111114", 9: "#f6c90e", 10: "#1d4ed8", 11: "#dc2626", 12: "#7c3aed", 13: "#f97316", 14: "#16a34a", 15: "#991b1b" };
                  }
                  if (category === "avatares" && !item.avatarKey) patch.avatarKey = "astro";
                  set(patch);
                }}
                className={inputCls}
                aria-label="Categoria do item"
              >
                {(Object.keys(CATEGORY_LABELS) as Array<ShopItem["category"]>).map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <p className="col-span-2 text-xs font-bold text-[var(--dim)]">
            Categoria: {CATEGORY_LABELS[item.category]} • Código: {item.id}
          </p>
        )}
        <label className="block">
          <span className={labelCls}>Raridade</span>
          <select value={item.rarity} onChange={(e) => set({ rarity: e.target.value as Rarity })} className={inputCls} aria-label="Raridade">
            {(Object.keys(RARITY_LABELS) as Rarity[]).map((r) => (
              <option key={r} value={r}>
                {RARITY_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        {item.category === "peles" && (
          <label className="block">
            <span className={labelCls}>Rank da skin</span>
            <select value={item.rank ?? ""} onChange={(e) => set({ rank: (e.target.value || undefined) as SkinRank | undefined })} className={inputCls} aria-label="Rank da skin">
              <option value="">Sem rank</option>
              {(["S", "A", "B", "C"] as SkinRank[]).map((r) => (
                <option key={r} value={r}>
                  Rank {r}
                </option>
              ))}
            </select>
          </label>
        )}
        <NumField label="Preço" value={String(item.price)} onChange={(v) => set({ price: intOf(v) })} min={0} />
        <label className="block">
          <span className={labelCls}>Moeda do preço</span>
          <select value={item.currency ?? "coins"} onChange={(e) => set({ currency: e.target.value === "gems" ? "gems" : undefined })} className={inputCls} aria-label="Moeda do preço">
            <option value="coins">Moedas</option>
            <option value="gems">Diamantes</option>
          </select>
        </label>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        <label className="flex items-center gap-2 text-sm font-bold">
          <input type="checkbox" className="h-5 w-5 accent-red-500" checked={item.christmas ?? false} onChange={(e) => set({ christmas: e.target.checked || undefined })} aria-label="Item de Natal" />
          Item de Natal (selo + só vende no evento de Natal)
        </label>
        <label className="flex items-center gap-2 text-sm font-bold">
          <input type="checkbox" className="h-5 w-5 accent-pink-500" checked={item.carnival ?? false} onChange={(e) => set({ carnival: e.target.checked || undefined })} aria-label="Item de Carnaval" />
          Item de Carnaval (selo + só vende no evento de Carnaval)
        </label>
      </div>

      {item.category === "peles" && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            className={item.eventOnly ? "gg-btn-primary px-3 py-2 text-sm" : "gg-btn-ghost px-3 py-2 text-sm"}
            onClick={() => set({ eventOnly: !item.eventOnly, rewardOnly: false })}
            aria-pressed={!!item.eventOnly}
          >
            Apenas em eventos {item.eventOnly ? "✓" : ""}
          </button>
          <button
            type="button"
            className={item.rewardOnly ? "gg-btn-primary px-3 py-2 text-sm" : "gg-btn-ghost px-3 py-2 text-sm"}
            onClick={() => set({ rewardOnly: !item.rewardOnly, eventOnly: false })}
            aria-pressed={!!item.rewardOnly}
          >
            Recompensa de anúncios {item.rewardOnly ? "✓" : ""}
          </button>
        </div>
      )}

      {isCue && (
        <>
          <p className="mt-5 text-sm font-black">Atributos do taco (0–100)</p>
          {stats ? (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <NumField label="Precisão" value={String(stats.precisao)} onChange={(v) => setStat("precisao", v)} min={0} max={100} />
              <NumField label="Força" value={String(stats.forca)} onChange={(v) => setStat("forca", v)} min={0} max={100} />
              <NumField label="Efeito" value={String(stats.efeito)} onChange={(v) => setStat("efeito", v)} min={0} max={100} />
              <NumField label="Controle" value={String(stats.controle)} onChange={(v) => setStat("controle", v)} min={0} max={100} />
              <NumField label="Sorte (opcional)" value={String(stats.sorte ?? 0)} onChange={(v) => setStat("sorte", v)} min={0} max={100} />
            </div>
          ) : (
            <button type="button" className="gg-btn-ghost mt-2 px-3 py-2 text-sm" onClick={() => set({ stats: { precisao: 70, forca: 70, efeito: 70, controle: 70 } })}>
              Adicionar status
            </button>
          )}

          <p className="mt-5 flex items-center gap-1.5 text-sm font-black">
            <Zap size={15} className="text-[var(--gold)]" aria-hidden /> Habilidade ativa
          </p>
          {ability ? (
            <div className="mt-2 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <label className="block col-span-2">
                  <span className={labelCls}>Tipo de habilidade</span>
                  <select value={ability.kind} onChange={(e) => setAbility({ kind: e.target.value as AbilityKind })} className={inputCls} aria-label="Tipo de habilidade">
                    {ABILITY_KINDS.map((k) => (
                      <option key={k.kind} value={k.kind}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className={labelCls}>Nome da habilidade</span>
                  <input {...FIELDS.adminUpsertItem.item.ability.name} type="text" value={ability.name} onChange={(e) => setAbility({ name: e.target.value })} className={inputCls} aria-label="Nome da habilidade" />
                </label>
                <ColorField label="Cor da habilidade" value={ability.color} onChange={(v) => setAbility({ color: v })} />
                <label className="block col-span-2">
                  <span className={labelCls}>Descrição da habilidade</span>
                  <textarea {...FIELDS.adminUpsertItem.item.ability.desc} value={ability.desc} onChange={(e) => setAbility({ desc: e.target.value })} className={inputCls} rows={2} aria-label="Descrição da habilidade" />
                </label>
                <NumField label="Usos por partida" value={String(ability.uses)} onChange={(v) => setAbility({ uses: Math.max(1, Math.min(9, intOf(v))) })} min={1} max={9} />
                <NumField label="Recarga (segundos)" value={String(ability.cooldownSec)} onChange={(v) => setAbility({ cooldownSec: Math.max(0, intOf(v)) })} min={0} />
                <NumField label="Duração (s, 0 = sem duração)" value={String(ability.durationSec ?? 0)} onChange={(v) => setAbility({ durationSec: intOf(v) > 0 ? intOf(v) : undefined })} min={0} />
                <NumField label="Multiplicador de força (ex.: 130 = +30%)" value={String(Math.round((ability.powerMult ?? 1) * 100))} onChange={(v) => setAbility({ powerMult: intOf(v) > 100 ? intOf(v) / 100 : undefined })} min={100} max={300} />
                <NumField label="Multiplicador de efeito (100 = normal)" value={String(Math.round((ability.spinMult ?? 1) * 100))} onChange={(v) => setAbility({ spinMult: intOf(v) > 100 ? intOf(v) / 100 : undefined })} min={100} max={500} />
              </div>
              <button type="button" className="gg-btn-ghost px-3 py-2 text-xs" onClick={() => set({ ability: undefined })}>
                Remover habilidade
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="gg-btn-ghost mt-2 px-3 py-2 text-sm"
              onClick={() =>
                set({
                  ability: { kind: "mira-firme", name: "Mira Firme", desc: "Próxima tacada com a linha de mira estendida.", uses: 1, cooldownSec: 12, color: "#e9d5ff" },
                })
              }
            >
              Adicionar habilidade ativa
            </button>
          )}

          <p className="mt-5 text-sm font-black">Visual do taco na partida</p>
          <div className="mt-2 grid grid-cols-1 gap-2">
            <ColorField label="Cor do cabo (frente)" value={item.cueColors?.shaft ?? "#c89b62"} onChange={(v) => set({ cueColors: { shaft: v, wrap: item.cueColors?.wrap ?? "#5b3a1e", tip: item.cueColors?.tip ?? "#3b82f6" } })} />
            <ColorField label="Cor da empunhadura" value={item.cueColors?.wrap ?? "#5b3a1e"} onChange={(v) => set({ cueColors: { shaft: item.cueColors?.shaft ?? "#c89b62", wrap: v, tip: item.cueColors?.tip ?? "#3b82f6" } })} />
            <ColorField label="Cor da ponta" value={item.cueColors?.tip ?? "#3b82f6"} onChange={(v) => set({ cueColors: { shaft: item.cueColors?.shaft ?? "#c89b62", wrap: item.cueColors?.wrap ?? "#5b3a1e", tip: v } })} />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="block">
              <span className={labelCls}>Forma especial 3D</span>
              <select value={item.cueShape ?? ""} onChange={(e) => set({ cueShape: (e.target.value || undefined) as CueShape | undefined })} className={inputCls} aria-label="Forma especial 3D do taco">
                {SHAPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <span className={labelCls}>Brilho neon</span>
              {item.cueGlow ? (
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <ColorField label="Cor do brilho" value={item.cueGlow} onChange={(v) => set({ cueGlow: v })} />
                  </div>
                  <button type="button" className="gg-btn-ghost shrink-0 px-2.5 py-2 text-xs" onClick={() => set({ cueGlow: undefined })}>
                    Sem brilho
                  </button>
                </div>
              ) : (
                <button type="button" className="gg-btn-ghost px-3 py-2 text-sm" onClick={() => set({ cueGlow: "#a855f7" })}>
                  Adicionar brilho
                </button>
              )}
            </div>
          </div>
          <label className="mt-3 block">
            <span className={labelCls}>Arte da superfície 3D (pintura do taco na partida)</span>
            <select value={item.cueDesign ?? ""} onChange={(e) => set({ cueDesign: (e.target.value || undefined) as CueDesign | undefined })} className={inputCls} aria-label="Arte da superfície 3D do taco">
              {DESIGN_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </>
      )}

      {item.category === "mesas" && (
        <div className="mt-4 grid grid-cols-1 gap-2">
          <ColorField label="Cor do feltro" value={item.felt ?? "#1577d2"} onChange={(v) => set({ felt: v })} />
          <ColorField label="Cor da madeira (bordas)" value={item.rail ?? "#3a2a1c"} onChange={(v) => set({ rail: v })} />
        </div>
      )}
      {item.category === "avatares" && (
        <label className="mt-4 block">
          <span className={labelCls}>Personagem do avatar</span>
          <select value={item.avatarKey ?? "astro"} onChange={(e) => set({ avatarKey: e.target.value })} className={inputCls} aria-label="Personagem do avatar">
            {AVATARS.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {item.category === "efeitos" && (
        <div className="mt-4">
          <ColorField label="Cor do rastro (vazio = sem efeito)" value={item.fxColor ?? ""} onChange={(v) => set({ fxColor: v })} />
        </div>
      )}
      {item.category === "molduras" && (
        <div className="mt-4 space-y-3">
          <ColorField label="Cor do anel da moldura" value={item.frameCss ?? "transparent"} onChange={(v) => set({ frameCss: v })} />
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={item.crown ?? false} onChange={(e) => set({ crown: e.target.checked })} aria-label="Moldura com coroa" />
            <Crown size={16} className="text-[#f5c542]" aria-hidden /> Coroa dourada sobre o anel
          </label>
          <label className="block">
            <span className={labelCls}>Arte desenhada da moldura</span>
            <select
              className={inputCls}
              value={item.frameArt ?? ""}
              onChange={(e) => set({ frameArt: (e.target.value || undefined) as ShopItem["frameArt"] })}
              aria-label="Arte desenhada da moldura"
            >
              {FRAME_ART_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelCls}>Modelo 3D da prévia</span>
            <select
              className={inputCls}
              value={item.modelKey ?? ""}
              onChange={(e) => set({ modelKey: (e.target.value || undefined) as ShopItem["modelKey"] })}
              aria-label="Modelo 3D da prévia da moldura"
            >
              <option value="">Nenhum (só a cor do anel)</option>
              <option value="gemframe">Moldura de diamantes do Passe Dragon (modelo 3D)</option>
              <option value="saiyanicon">Medalha Super Saiyajin do Passe Dragon (modelo 3D)</option>
            </select>
          </label>
        </div>
      )}

      <button type="button" className="gg-btn-gold mt-5 flex w-full items-center justify-center gap-1.5 px-3 py-2.5 text-sm" onClick={() => save.mutate()} disabled={save.isPending || !item.name.trim()}>
        <Save size={16} aria-hidden /> {isNew ? "Criar item na loja" : "Salvar alterações"}
      </button>
      {!isNew && (
        confirmRemove ? (
          <button type="button" className="mt-2 w-full rounded-xl bg-red-600 px-3 py-2.5 text-sm font-black text-white" onClick={() => remove.mutate()} disabled={remove.isPending}>
            Confirmar: tirar "{item.name}" da loja?
          </button>
        ) : (
          <button type="button" className="gg-btn-ghost mt-2 flex w-full items-center justify-center gap-1.5 px-3 py-2.5 text-sm text-red-300" onClick={() => setConfirmRemove(true)}>
            <Trash2 size={15} aria-hidden /> Remover da loja
          </button>
        )
      )}
    </div>
  );
}

function ItemsTab({ toast, catalog, callerId }: { toast: (m: string) => void; catalog: CatalogSync | undefined; callerId: number }) {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<"todos" | ShopItem["category"]>("todos");
  const [editing, setEditing] = useState<{ item: ShopItem; isNew: boolean } | null>(null);
  const items = getShopItems().filter((i) => category === "todos" || i.category === category);
  const removedBuiltins = SHOP_ITEMS.filter((i) => (catalog?.removedIds ?? []).includes(i.id));
  const customIds = new Set((catalog?.customItems ?? []).map((i) => i.id));
  const overrideIds = new Set((catalog?.overrides ?? []).map((i) => i.id));

  const restore = useMutation({
    mutationFn: async (item: ShopItem) => api.adminUpsertItem({ ...adminAuth(callerId), item }),
    onSuccess: (_r, item) => {
      toast(`"${item.name}" voltou para a loja.`);
      void queryClient.invalidateQueries({ queryKey: ["catalog"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao restaurar."),
  });

  const newDraft = (): ShopItem => ({
    id: `custom-${Date.now().toString(36)}`,
    name: "Novo taco",
    category: "tacos",
    rarity: "comum",
    price: 1000,
    blurb: "Criado no Painel Admin.",
    cueColors: { shaft: "#c89b62", wrap: "#5b3a1e", tip: "#3b82f6" },
    stats: { precisao: 70, forca: 70, efeito: 70, controle: 70 },
    ability: { kind: "mira-firme", name: "Mira Firme", desc: "Próxima tacada com a linha de mira estendida.", uses: 1, cooldownSec: 12, color: "#e9d5ff" },
  });

  return (
    <div>
      <button type="button" className="gg-btn-gold flex w-full items-center justify-center gap-1.5 px-3 py-2.5 text-sm" onClick={() => setEditing({ item: newDraft(), isNew: true })}>
        <Plus size={16} aria-hidden /> Criar item novo
      </button>
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Categorias de itens">
        {(["todos", "tacos", "peles", "mesas", "bolas", "avatares", "efeitos", "molduras"] as const).map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={category === c}
            className={category === c ? "gg-btn-primary shrink-0 px-3 py-1.5 text-xs" : "gg-btn-ghost shrink-0 px-3 py-1.5 text-xs"}
            onClick={() => setCategory(c)}
          >
            {c === "todos" ? "Todos" : CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>

      {editing && (
        <ItemEditor
          key={`${editing.item.id}-${editing.isNew ? "new" : "edit"}`}
          initial={editing.item}
          isNew={editing.isNew}
          toast={toast}
          onClose={() => setEditing(null)}
          callerId={callerId}
        />
      )}

      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="gg-panel flex w-full items-center gap-3 p-3 text-left"
              onClick={() => setEditing({ item, isNew: false })}
              aria-label={`Editar ${item.name}`}
            >
              {item.category === "avatares" ? (
                <AvatarMini avatarKey={item.avatarKey ?? "astro"} size={40} />
              ) : (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg font-black" style={{ background: "rgba(0,0,0,0.4)", color: RARITY_COLORS[item.rarity], border: `1px solid ${RARITY_COLORS[item.rarity]}` }} aria-hidden>
                  {item.name.slice(0, 1)}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block leading-tight font-black break-words [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] overflow-hidden">{item.name}</span>
                <span className="block text-xs font-bold text-[var(--dim)]">
                  {CATEGORY_LABELS[item.category]} • {RARITY_LABELS[item.rarity]}
                  {item.price > 0 ? ` • ${fmt(item.price)} ${item.currency === "gems" ? "diamantes" : "moedas"}` : " • grátis"}
                  {item.eventOnly ? " • só em eventos" : ""}
                  {item.rewardOnly ? " • recompensa de anúncios" : ""}
                </span>
              </span>
              {customIds.has(item.id) && <span className="shrink-0 rounded bg-green-600 px-1.5 py-0.5 text-[10px] font-black text-white">NOVO</span>}
              {overrideIds.has(item.id) && <span className="shrink-0 rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-black">EDITADO</span>}
              <span className="shrink-0 text-xs font-black text-[var(--gold)]">Editar</span>
            </button>
          </li>
        ))}
      </ul>

      {removedBuiltins.length > 0 && (
        <div className="mt-5">
          <p className="text-sm font-black text-[var(--dim)]">Removidos da loja</p>
          <ul className="mt-2 space-y-2">
            {removedBuiltins.map((item) => (
              <li key={item.id} className="gg-panel flex items-center gap-3 p-3 opacity-70">
                <span className="min-w-0 flex-1">
                  <span className="block leading-tight font-black break-words [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] overflow-hidden">{item.name}</span>
                  <span className="block text-xs font-bold text-[var(--dim)]">{CATEGORY_LABELS[item.category]}</span>
                </span>
                <button type="button" className="gg-btn-ghost flex shrink-0 items-center gap-1 px-2.5 py-1.5 text-xs" onClick={() => restore.mutate(item)} disabled={restore.isPending}>
                  <Undo2 size={13} aria-hidden /> Restaurar
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------- recarga tab --
// Real-money recharge control: the owner prices every BRL pack and the
// Elite Pass here, and confirms/cancels purchase orders. Confirming an
// order is what credits the player — it stands in for the payment
// provider's webhook until the owner connects the payment API keys, at
// which point confirmations arrive automatically and this stays as the
// manual override.
type RechargePackRow = {
  id: string;
  kind: "gemas" | "moedas";
  amount: string;
  bonus: string;
  priceReais: string;
  tag: string;
  payLink: string;
};

const centsToReais = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
const reaisToCents = (s: string) => {
  const n = Number.parseFloat(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
const fmtBrl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type PassConfigData = ApiResponse<typeof api, "adminGetSettings">["passConfig"];
type PassRewardData = PassConfigData["tiers"][number]["free"];

/** Passe de Elite editor (Versão 2.30): the owner renames the pass,
 * swaps its banner and rewrites every tier's rewards (coins, gems or
 * any catalog item, per track) — the pass screen and the reward claims
 * read the saved configuration, never a hardcoded copy. */
// ------------------------------------------------------------ Liga GG --
// Versão 2.66: o dono edita os pontos necessários por divisão, o bônus %
// por vitória online e o prêmio de fim de temporada de cada divisão. A
// primeira divisão sempre começa em 0 pontos; os pontos precisam subir
// de divisão em divisão (o servidor valida na hora de salvar).
const LEAGUE_DIVISION_NAMES_ADMIN = ["Iniciante", "Amador I", "Amador II", "Profissional I", "Profissional II", "Mestre I", "Mestre II", "Lenda GG"];
type LeagueConfigData = ApiResponse<typeof api, "adminGetSettings">["leagueConfig"];
type LeagueDivisionData = LeagueConfigData["divisions"][number];

function LeagueEditor({ toast, callerId }: { toast: (m: string) => void; callerId: number }) {
  const queryClient = useQueryClient();
  const settingsQ = useQuery({ queryKey: ["admin-settings"], queryFn: () => api.adminGetSettings({ ...adminAuth(callerId) }) });
  const [draft, setDraft] = useState<LeagueConfigData | null>(null);
  const config = draft ?? settingsQ.data?.leagueConfig ?? null;

  const save = useMutation({
    mutationFn: async () => api.adminUpdateLeagueConfig({ ...adminAuth(callerId), config: config! }),
    onSuccess: () => {
      toast("Liga salva — pontos, bônus e prêmios já estão valendo.");
      setDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["league"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao salvar a liga."),
  });

  if (!config) {
    return (
      <div className="gg-panel p-4">
        <p className="font-black">Editar a Liga GG</p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">Carregando a configuração da liga…</p>
      </div>
    );
  }

  const setDivision = (i: number, patch: Partial<LeagueDivisionData>) =>
    setDraft({ ...config, divisions: config.divisions.map((d, j) => (j === i ? { ...d, ...patch } : d)) });

  return (
    <div className="gg-panel p-4">
      <p className="font-black">Editar a Liga GG — divisões, bônus e prêmios</p>
      <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
        Temporada de 30 dias: vitória online vale +10 pontos, derrota tira 3 (mínimo 0). O bônus % é pago
        em moedas a mais na vitória online, e o prêmio é pago no fim da temporada conforme a divisão
        alcançada. A primeira divisão sempre começa em 0 pontos e os pontos precisam subir de divisão
        em divisão.
      </p>
      <div className="mt-3 space-y-3">
        {config.divisions.map((d, i) => (
          <div key={i} className="rounded-xl border border-[var(--border)] bg-black/30 p-3">
            <p className="font-black">{LEAGUE_DIVISION_NAMES_ADMIN[i] ?? `Divisão ${i + 1}`}</p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <NumField
                label="Pontos necessários"
                value={String(d.points)}
                onChange={(v) => setDivision(i, { points: Math.max(0, intOf(v)) })}
                min={0}
              />
              <NumField
                label="Bônus % por vitória"
                value={String(d.bonusPct)}
                onChange={(v) => setDivision(i, { bonusPct: Math.max(0, Math.min(500, intOf(v))) })}
                min={0}
                max={500}
              />
              <NumField
                label="Prêmio — moedas"
                value={String(d.prizeCoins)}
                onChange={(v) => setDivision(i, { prizeCoins: Math.max(0, intOf(v)) })}
                min={0}
              />
              <NumField
                label="Prêmio — diamantes"
                value={String(d.prizeGems)}
                onChange={(v) => setDivision(i, { prizeGems: Math.max(0, intOf(v)) })}
                min={0}
              />
            </div>
            {i === 0 && <p className="mt-1 text-[11px] font-semibold text-[var(--dim)]">A primeira divisão sempre começa em 0 pontos.</p>}
          </div>
        ))}
      </div>
      <button
        type="button"
        className="gg-btn-primary mt-4 w-full py-3"
        disabled={save.isPending || !draft}
        onClick={() => save.mutate()}
      >
        {save.isPending ? "Salvando…" : "Salvar Liga"}
      </button>
    </div>
  );
}

// ------------------------------------------------------ Loja Premium --
// Versão 2.91: o dono edita VIP GG, Pacote Iniciante e Baú GG —
// preços, benefícios, chances e conversões de duplicado. Vale na hora.
type PremiumConfigData = ApiResponse<typeof api, "adminGetSettings">["premiumConfig"];

function PremiumEditor({ toast, callerId }: { toast: (m: string) => void; callerId: number }) {
  const queryClient = useQueryClient();
  const settingsQ = useQuery({ queryKey: ["admin-settings"], queryFn: () => api.adminGetSettings({ ...adminAuth(callerId) }) });
  const [draft, setDraft] = useState<PremiumConfigData | null>(null);
  const [grantId, setGrantId] = useState("");
  const [grantQty, setGrantQty] = useState("1");
  const config = draft ?? settingsQ.data?.premiumConfig ?? null;

  const save = useMutation({
    mutationFn: async () => api.adminUpdatePremiumShop({ ...adminAuth(callerId), config: config! }),
    onSuccess: () => {
      toast("Loja Premium salva — preços, benefícios e chances já estão valendo.");
      setDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["premium-shop"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao salvar a Loja Premium."),
  });
  const grant = useMutation({
    mutationFn: async () => api.adminGrantChest({ ...adminAuth(callerId), profileId: intOf(grantId), quantity: Math.max(1, intOf(grantQty)) }),
    onSuccess: (r) => toast(`Baús entregues — o jogador agora tem ${r.chestCount} guardado(s).`),
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao entregar baús."),
  });

  if (!config) {
    return (
      <div className="gg-panel p-4">
        <p className="font-black">Loja Premium — VIP, Pacote Iniciante e Baú GG</p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">Carregando a configuração…</p>
      </div>
    );
  }
  const setVip = (patch: Partial<PremiumConfigData["vip"]>) => setDraft({ ...config, vip: { ...config.vip, ...patch } });
  const setStarter = (patch: Partial<PremiumConfigData["starter"]>) => setDraft({ ...config, starter: { ...config.starter, ...patch } });
  const setChest = (patch: Partial<PremiumConfigData["chest"]>) => setDraft({ ...config, chest: { ...config.chest, ...patch } });
  const setPrize = (i: number, patch: Partial<PremiumConfigData["chest"]["prizes"][number]>) =>
    setChest({ prizes: config.chest.prizes.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const totalChance = config.chest.prizes.reduce((s, p) => s + p.chance, 0);
  const prizeLabel = (kind: string) =>
    kind === "coins" ? "Moedas" : kind === "gems" ? "Diamantes" : kind === "fragment" ? "Fragmentos de taco" : kind === "item-raro" ? "Item raro" : kind === "item-epico" ? "Item épico" : "Item lendário";
  const addPrize = () => setChest({ prizes: [...config.chest.prizes, { kind: "fragment", amount: 2, chance: 5 }] });
  const removePrize = (i: number) => setChest({ prizes: config.chest.prizes.filter((_, j) => j !== i) });

  return (
    <div className="gg-panel p-4">
      <p className="font-black">Loja Premium — VIP GG, Pacote Iniciante e Baú GG</p>
      <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
        Preços em R$ são em centavos (1490 = R$ 14,90). O VIP é compra única do período, sem cobrança
        automática. O Pacote Iniciante só aparece até a primeira compra da conta. As chances do baú são
        mostradas ao jogador antes de abrir.
      </p>

      <p className="mt-4 font-black text-[var(--gold)]">VIP GG</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <NumField label="Preço R$ (centavos)" value={String(config.vip.priceCents)} onChange={(v) => setVip({ priceCents: Math.max(50, intOf(v)) })} min={50} />
        <NumField label="Preço em diamantes" value={String(config.vip.gemsPrice)} onChange={(v) => setVip({ gemsPrice: Math.max(1, intOf(v)) })} min={1} />
        <NumField label="Dias de VIP" value={String(config.vip.days)} onChange={(v) => setVip({ days: Math.max(1, intOf(v)) })} min={1} />
        <NumField label="Diamantes por dia" value={String(config.vip.dailyGems)} onChange={(v) => setVip({ dailyGems: Math.max(0, intOf(v)) })} min={0} />
        <NumField label="Bônus % moedas na vitória" value={String(config.vip.winBonusPct)} onChange={(v) => setVip({ winBonusPct: Math.max(0, intOf(v)) })} min={0} />
        <NumField label="Rodadas extras da roleta/dia" value={String(config.vip.extraSpins)} onChange={(v) => setVip({ extraSpins: Math.max(0, intOf(v)) })} min={0} />
      </div>
      <label className="mt-2 block">
        <span className={labelCls}>Link de pagamento manual do VIP (opcional)</span>
        <input className={inputCls} value={config.vip.payLink} onChange={(e) => setVip({ payLink: e.target.value })} placeholder="https://…" />
      </label>

      <p className="mt-4 font-black text-cyan-200">Pacote Iniciante (oferta única)</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <NumField label="Preço R$ (centavos)" value={String(config.starter.priceCents)} onChange={(v) => setStarter({ priceCents: Math.max(50, intOf(v)) })} min={50} />
        <NumField label="Valor riscado (centavos)" value={String(config.starter.compareCents)} onChange={(v) => setStarter({ compareCents: Math.max(0, intOf(v)) })} min={0} />
        <NumField label="Moedas do pacote" value={String(config.starter.coins)} onChange={(v) => setStarter({ coins: Math.max(0, intOf(v)) })} min={0} />
        <NumField label="Diamantes do pacote" value={String(config.starter.gems)} onChange={(v) => setStarter({ gems: Math.max(0, intOf(v)) })} min={0} />
        <label className="block">
          <span className={labelCls}>Item do pacote (id)</span>
          <input className={inputCls} value={config.starter.itemId} onChange={(e) => setStarter({ itemId: e.target.value })} />
        </label>
      </div>
      <label className="mt-2 block">
        <span className={labelCls}>Link de pagamento manual do pacote (opcional)</span>
        <input className={inputCls} value={config.starter.payLink} onChange={(e) => setStarter({ payLink: e.target.value })} placeholder="https://…" />
      </label>

      <p className="mt-4 font-black text-purple-300">Baú GG</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <NumField label="Preço em diamantes" value={String(config.chest.gemsPrice)} onChange={(v) => setChest({ gemsPrice: Math.max(1, intOf(v)) })} min={1} />
        <NumField label="Duplicado raro vira (moedas)" value={String(config.chest.dupCoinsRaro)} onChange={(v) => setChest({ dupCoinsRaro: Math.max(0, intOf(v)) })} min={0} />
        <NumField label="Duplicado épico vira (moedas)" value={String(config.chest.dupCoinsEpico)} onChange={(v) => setChest({ dupCoinsEpico: Math.max(0, intOf(v)) })} min={0} />
        <NumField label="Duplicado lendário vira (diamantes)" value={String(config.chest.dupGemsLendario)} onChange={(v) => setChest({ dupGemsLendario: Math.max(0, intOf(v)) })} min={0} />
      </div>
      <div className="mt-2 space-y-2">
        {config.chest.prizes.map((p, i) => (
          <div key={i} className="grid grid-cols-2 items-end gap-2 rounded-xl border border-[var(--border)] bg-black/30 p-2.5 sm:grid-cols-4">
            <label className="block">
              <span className={labelCls}>Tipo do prêmio</span>
              <select className={inputCls} value={p.kind} onChange={(e) => setPrize(i, { kind: e.target.value as typeof p.kind })} aria-label={`Tipo do prêmio do baú ${i + 1}`}>
                <option value="coins">Moedas</option>
                <option value="gems">Diamantes</option>
                <option value="fragment">Fragmentos de taco</option>
                <option value="item-raro">Item raro</option>
                <option value="item-epico">Item épico</option>
                <option value="item-lendario">Item lendário</option>
              </select>
            </label>
            <NumField label="Quantidade" value={String(p.amount)} onChange={(v) => setPrize(i, { amount: Math.max(0, intOf(v)) })} min={0} />
            <NumField label="Chance %" value={String(p.chance)} onChange={(v) => setPrize(i, { chance: Math.max(0, Math.min(100, Number(v) || 0)) })} min={0} max={100} />
            <button type="button" className="gg-btn-ghost flex items-center justify-center gap-1 px-2 py-2 text-[11px] text-red-300" disabled={config.chest.prizes.length <= 1} onClick={() => removePrize(i)} aria-label={`Remover prêmio do baú ${i + 1}: ${prizeLabel(p.kind)}`}>
              <Trash2 size={13} aria-hidden /> Remover
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="gg-btn-ghost mt-2 flex w-full items-center justify-center gap-1.5 px-3 py-2.5 text-sm" onClick={addPrize}>
        <Plus size={16} aria-hidden /> Adicionar prêmio ao baú (fragmento, moedas, diamantes ou item)
      </button>
      <p className="mt-1 text-[11px] font-semibold text-[var(--dim)]">Prêmio de fragmentos sorteia um taco participante ativo em Admin → Fragmentos. Se o jogador já tiver o taco, converte em moedas.</p>
      <p className="mt-1 text-[11px] font-semibold text-[var(--dim)]">Soma das chances: {totalChance}% (o sorteio normaliza pela soma).</p>

      <button type="button" className="gg-btn-primary mt-4 w-full py-3" disabled={save.isPending || !draft} onClick={() => save.mutate()}>
        {save.isPending ? "Salvando…" : "Salvar Loja Premium"}
      </button>

      <p className="mt-5 font-black">Entregar baús a um jogador</p>
      <p className="mt-1 text-xs font-semibold text-[var(--dim)]">Para evento, missão ou presente: o baú fica guardado na conta e o jogador abre quando quiser.</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <NumField label="Id do jogador" value={grantId} onChange={setGrantId} min={1} />
        <NumField label="Quantidade de baús" value={grantQty} onChange={setGrantQty} min={1} />
        <button type="button" className="gg-btn-gold self-end px-3 py-2 text-sm disabled:opacity-45" disabled={grant.isPending || intOf(grantId) <= 0} onClick={() => grant.mutate()}>
          Entregar baús
        </button>
      </div>
    </div>
  );
}


// ------------------------------------------------------ Frases rápidas --
// Versão 2.93: o dono edita o catálogo de frases do chat rápido —
// texto, preço, moeda/diamante, raridade, grátis ou paga, ativa ou
// desativada, frase nova e remoção. Vale na hora na loja e na partida.
type QuickPhrasesConfigData = ApiResponse<typeof api, "adminGetSettings">["quickPhrasesConfig"];
type QuickPhraseData = QuickPhrasesConfigData["phrases"][number];

function PhrasesEditor({ toast, callerId }: { toast: (m: string) => void; callerId: number }) {
  const queryClient = useQueryClient();
  const settingsQ = useQuery({ queryKey: ["admin-settings"], queryFn: () => api.adminGetSettings({ ...adminAuth(callerId) }) });
  const [draft, setDraft] = useState<QuickPhrasesConfigData | null>(null);
  const config = draft ?? settingsQ.data?.quickPhrasesConfig ?? null;

  const save = useMutation({
    mutationFn: async () => api.adminUpdateQuickPhrases({ ...adminAuth(callerId), config: config! }),
    onSuccess: () => {
      toast("Frases salvas — já estão valendo na loja e na partida.");
      setDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["quick-phrases"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao salvar as frases."),
  });

  if (!config) {
    return (
      <div className="gg-panel p-4">
        <p className="font-black">Frases rápidas — chat da partida</p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">Carregando o catálogo de frases…</p>
      </div>
    );
  }
  const setPhrase = (i: number, patch: Partial<QuickPhraseData>) =>
    setDraft({ phrases: config.phrases.map((ph, j) => (j === i ? { ...ph, ...patch } : ph)) });
  const removePhrase = (i: number) =>
    setDraft({ phrases: config.phrases.filter((_, j) => j !== i) });
  const addPhrase = () =>
    setDraft({
      phrases: [
        ...config.phrases,
        {
          id: `frase-${Date.now().toString(36)}`,
          text: "Nova frase!",
          price: 1000,
          currency: "coins",
          free: false,
          active: true,
          rarity: "raro",
        },
      ],
    });
  const freeActive = config.phrases.filter((ph) => ph.free && ph.active).length;

  return (
    <div className="gg-panel p-4">
      <p className="font-black">Frases rápidas — chat da partida</p>
      <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
        As frases grátis todo mundo tem; as pagas vendem na Loja → Frases em moedas ou diamantes e cada
        jogador equipa no máximo 5. Desativar tira a frase da loja e do menu (quem comprou continua dono).
        Remover apaga do catálogo para sempre. Deixe pelo menos uma grátis ativa.
      </p>
      <p className="mt-2 text-xs font-black text-[var(--gold)]">
        {config.phrases.length} frases no catálogo • {freeActive} grátis ativa(s)
      </p>

      <div className="mt-3 space-y-2">
        {config.phrases.map((ph, i) => (
          <div key={ph.id} className="rounded-xl border border-[var(--border)] bg-black/30 p-3" style={!ph.active ? { opacity: 0.55 } : undefined}>
            <div className="flex items-center gap-2">
              <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-[rgba(168,85,247,0.55)] bg-[rgba(30,16,56,0.92)] px-3 py-1 text-sm font-black break-words text-white">
                {ph.text || "…"}
              </span>
              <span className="ml-auto shrink-0 text-[10px] font-bold text-[var(--dim)]">{ph.id}</span>
            </div>
            <label className="mt-2 block">
              <span className={labelCls}>Texto da frase</span>
              <input
                className={inputCls}
                value={ph.text}
                maxLength={40}
                onChange={(e) => setPhrase(i, { text: e.target.value })}
                aria-label={`Texto da frase ${ph.id}`}
              />
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <NumField label="Preço" value={String(ph.price)} onChange={(v) => setPhrase(i, { price: Math.max(0, intOf(v)) })} min={0} />
              <label className="block">
                <span className={labelCls}>Moeda</span>
                <select
                  className={inputCls}
                  value={ph.currency}
                  onChange={(e) => setPhrase(i, { currency: e.target.value as QuickPhraseData["currency"] })}
                  aria-label={`Moeda da frase ${ph.id}`}
                >
                  <option value="coins">Moedas</option>
                  <option value="gems">Diamantes</option>
                </select>
              </label>
              <label className="block">
                <span className={labelCls}>Raridade</span>
                <select
                  className={inputCls}
                  value={ph.rarity}
                  onChange={(e) => setPhrase(i, { rarity: e.target.value as QuickPhraseData["rarity"] })}
                  aria-label={`Raridade da frase ${ph.id}`}
                >
                  <option value="comum">Comum</option>
                  <option value="raro">Raro</option>
                  <option value="epico">Épico</option>
                  <option value="lendario">Lendário</option>
                </select>
              </label>
              <div className="flex items-end gap-3 pb-2">
                <label className="flex items-center gap-1.5 text-xs font-black">
                  <input type="checkbox" checked={ph.free} onChange={(e) => setPhrase(i, { free: e.target.checked })} />
                  Grátis
                </label>
                <label className="flex items-center gap-1.5 text-xs font-black">
                  <input type="checkbox" checked={ph.active} onChange={(e) => setPhrase(i, { active: e.target.checked })} />
                  Ativa
                </label>
              </div>
            </div>
            <button
              type="button"
              className="mt-2 text-xs font-black text-red-300 underline"
              onClick={() => removePhrase(i)}
            >
              Remover esta frase do catálogo
            </button>
          </div>
        ))}
      </div>

      <button type="button" className="gg-btn-ghost mt-3 w-full py-2.5 text-sm" onClick={addPhrase}>
        + Adicionar frase nova
      </button>
      <button
        type="button"
        className="gg-btn-primary mt-2 w-full py-3"
        disabled={save.isPending || !draft}
        onClick={() => save.mutate()}
      >
        {save.isPending ? "Salvando…" : "Salvar frases"}
      </button>
    </div>
  );
}

const CHRISTMAS_MISSION_LABELS_ADMIN = [
  "Missão 1 — Jogar partidas",
  "Missão 2 — Encaçapar bolas",
  "Missão 3 — Vencer partidas online",
  "Missão 4 — Vencer partidas (item exclusivo configurável abaixo)",
];

/** epoch-ms -> "YYYY-MM-DDTHH:mm" em Brasília (UTC-3 fixo), para o
 * campo datetime-local mostrar a hora que o dono espera. */
function toBrasiliaInput(ms: number): string {
  return new Date(ms - 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
}
/** "YYYY-MM-DDTHH:mm" (Brasília) -> epoch-ms. */
function fromBrasiliaInput(v: string): number | null {
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]) + 3, Number(m[5]));
}

type GameEventData = ApiResponse<typeof api, "adminGetEvents">["events"][number];

// v3.0 templates prontos: tema, presente, missões e item exclusivo já
// preenchidos — "Aplicar agora" cria, salva e torna ativo num toque
// (14 dias a partir de hoje; datas e prêmios editáveis depois), ou
// "Rascunho" abre preenchido para ajustar/agendar antes de salvar.
const EVENT_PRESETS: Array<{
  label: string; name: string; nameEn: string;
  theme: GameEventData["theme"]; giftCoins: number; giftGems: number;
  missions: GameEventData["missions"]; hint: string;
}> = [
  { label: "Natal", name: "Evento de Natal GG", nameEn: "GG Christmas Event", theme: "natal",
    giftCoins: 400, giftGems: 5, hint: "neve, luzinhas, itens de Natal, Rena do Noel na missão 4",
    missions: [
      { target: 5, rewardCoins: 600, rewardGems: 0 },
      { target: 25, rewardCoins: 900, rewardGems: 0 },
      { target: 3, rewardCoins: 0, rewardGems: 15 },
      { target: 10, rewardCoins: 1000, rewardGems: 0, itemId: "skin-rena-noel" },
    ] },
  { label: "Ano Novo", name: "Evento de Ano Novo GG", nameEn: "GG New Year Event", theme: "padrao",
    giftCoins: 500, giftGems: 10, hint: "presente reforçado e missões de virada",
    missions: [
      { target: 5, rewardCoins: 800, rewardGems: 0 },
      { target: 30, rewardCoins: 1200, rewardGems: 0 },
      { target: 3, rewardCoins: 0, rewardGems: 20 },
      { target: 10, rewardCoins: 1500, rewardGems: 10 },
    ] },
  { label: "Carnaval", name: "Evento de Carnaval GG", nameEn: "GG Carnival Event", theme: "carnaval",
    giftCoins: 400, giftGems: 5, hint: "tema verde/rosa, skin Carnaval GG na loja e na missão 4",
    missions: [
      { target: 5, rewardCoins: 600, rewardGems: 0 },
      { target: 25, rewardCoins: 900, rewardGems: 0 },
      { target: 3, rewardCoins: 0, rewardGems: 15 },
      { target: 10, rewardCoins: 1000, rewardGems: 0, itemId: "skin-carnaval" },
    ] },
  { label: "Páscoa", name: "Evento de Páscoa GG", nameEn: "GG Easter Event", theme: "padrao",
    giftCoins: 400, giftGems: 5, hint: "missões leves e presente diário",
    missions: [
      { target: 5, rewardCoins: 600, rewardGems: 0 },
      { target: 25, rewardCoins: 900, rewardGems: 0 },
      { target: 3, rewardCoins: 0, rewardGems: 15 },
      { target: 10, rewardCoins: 1000, rewardGems: 5 },
    ] },
  { label: "Evento novo", name: "Novo Evento GG", nameEn: "New GG Event", theme: "padrao",
    giftCoins: 400, giftGems: 5, hint: "em branco, para montar do seu jeito",
    missions: [
      { target: 5, rewardCoins: 600, rewardGems: 0 },
      { target: 25, rewardCoins: 900, rewardGems: 0 },
      { target: 3, rewardCoins: 0, rewardGems: 15 },
      { target: 10, rewardCoins: 1000, rewardGems: 0 },
    ] },
];

// v2.79: central de eventos do dono (aba Evento). Lista os eventos,
// troca o ativo, cria novo a partir de modelo e edita tudo do evento
// escolhido — com efeito imediato. O Natal continua sendo um evento
// da lista, com progresso e resgates preservados no servidor.
function EventCenterEditor({ toast, callerId }: { toast: (m: string) => void; callerId: number }) {
  const queryClient = useQueryClient();
  const eventsQ = useQuery({ queryKey: ["admin-events"], queryFn: () => api.adminGetEvents({ ...adminAuth(callerId) }) });
  const events = eventsQ.data?.events ?? [];
  const activeEventId = eventsQ.data?.activeEventId ?? "";
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<GameEventData | null>(null);
  const selected = events.find((e) => e.id === (selectedId ?? activeEventId)) ?? events[0] ?? null;
  const config = draft ?? selected;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-events"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
    void queryClient.invalidateQueries({ queryKey: ["state"] });
  };
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Erro no evento.");
  const save = useMutation({
    mutationFn: async () => api.adminSaveEvent({ ...adminAuth(callerId), event: config! }),
    onSuccess: () => {
      toast(`Evento "${config!.name}" salvo — já está valendo no jogo.`);
      setSelectedId(config!.id);
      setDraft(null);
      refresh();
    },
    onError: fail,
  });
  const setActive = useMutation({
    mutationFn: async (eventId: string) => api.adminSetActiveEvent({ ...adminAuth(callerId), eventId }),
    onSuccess: (r) => {
      const ev = r.events.find((e) => e.id === r.activeEventId);
      toast(`Evento ativo agora: ${ev?.name ?? r.activeEventId}.`);
      setSelectedId(r.activeEventId);
      setDraft(null);
      refresh();
    },
    onError: fail,
  });

  const presetEvent = (preset: (typeof EVENT_PRESETS)[number]): GameEventData => {
    const now = Date.now();
    const slug = preset.label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return {
      id: `${slug}-${now.toString(36)}`.slice(0, 41),
      name: preset.name,
      nameEn: preset.nameEn,
      theme: preset.theme,
      enabled: true,
      startsAt: now,
      endsAt: now + 14 * 24 * 60 * 60 * 1000,
      giftCoins: preset.giftCoins,
      giftGems: preset.giftGems,
      giftGemDays: [],
      missions: preset.missions.map((m) => ({ ...m })),
    };
  };
  const createFromPreset = (preset: (typeof EVENT_PRESETS)[number]) => {
    const draftEvent = presetEvent(preset);
    setSelectedId(draftEvent.id);
    setDraft(draftEvent);
    toast(`Template ${preset.label} pronto como rascunho — ajuste as datas (pode agendar para o futuro) e toque em Salvar evento.`);
  };
  // Um toque: cria do template, salva e torna ativo (14 dias).
  const applyPreset = useMutation({
    mutationFn: async (preset: (typeof EVENT_PRESETS)[number]) => {
      const event = presetEvent(preset);
      await api.adminSaveEvent({ ...adminAuth(callerId), event });
      return api.adminSetActiveEvent({ ...adminAuth(callerId), eventId: event.id });
    },
    onSuccess: (r) => {
      const ev = r.events.find((e) => e.id === r.activeEventId);
      toast(`Evento "${ev?.name ?? ""}" no ar por 14 dias — banner, presente e missões já valendo. Edite datas e prêmios quando quiser.`);
      setSelectedId(r.activeEventId);
      setDraft(null);
      refresh();
    },
    onError: fail,
  });

  if (!config) {
    return (
      <div className="gg-panel p-4">
        <p className="font-black">Central de Eventos</p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">Carregando os eventos…</p>
      </div>
    );
  }

  const setMission = (i: number, patch: Partial<GameEventData["missions"][number]>) =>
    setDraft({ ...config, missions: config.missions.map((m, j) => (j === i ? { ...m, ...patch } : m)) });
  const isActive = config.id === activeEventId;
  const dateLabel = (ms: number) => new Date(ms).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

  return (
    <div className="space-y-3">
      <div className="gg-panel p-4">
        <p className="font-black">Central de Eventos</p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
          O evento <strong>ativo</strong> é o que aparece para o jogador: banner na tela inicial, presente
          diário e missões. Troque o ativo quando quiser — os outros eventos ficam guardados com a
          configuração e o progresso deles. Só você (dono) mexe aqui.
        </p>
        <ul className="mt-3 space-y-2">
          {events.map((e) => (
            <li key={e.id} className="rounded-xl bg-black/30 p-3" style={e.id === activeEventId ? { border: "1px solid rgba(245,197,66,0.7)" } : undefined}>
              <p className="font-black break-words">{e.name}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {e.id === activeEventId && (
                  <span className="rounded-md bg-[#f5c542] px-1.5 py-0.5 text-[10px] font-black text-[#5c3d05]">ATIVO</span>
                )}
                <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-black">
                  {e.theme === "natal" ? "Tema Natal" : e.theme === "carnaval" ? "Tema Carnaval" : "Tema GG"}
                </span>
                <span className="text-xs font-bold text-[var(--dim)]">
                  {dateLabel(e.startsAt)} até {dateLabel(e.endsAt)} • {e.enabled ? "ligado" : "desligado"}
                </span>
                <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-black">
                  {!e.enabled ? "DESLIGADO" : Date.now() < e.startsAt ? "AGENDADO" : Date.now() < e.endsAt ? "NO AR" : "ENCERRADO"}
                </span>
              </div>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  className="gg-btn-ghost flex-1 px-3 py-2 text-sm"
                  onClick={() => { setSelectedId(e.id); setDraft(null); }}
                >
                  Editar
                </button>
                {e.id !== activeEventId && (
                  <button
                    type="button"
                    className="gg-btn-gold flex-1 px-3 py-2 text-sm"
                    disabled={setActive.isPending}
                    onClick={() => setActive.mutate(e.id)}
                  >
                    Tornar ativo
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs font-black tracking-wide text-[var(--dim)] uppercase">Templates prontos — aplicar num toque</p>
        <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {EVENT_PRESETS.map((preset) => (
            <div key={preset.label} className="rounded-xl bg-black/30 p-3">
              <p className="font-black">{preset.label}</p>
              <p className="mt-0.5 text-xs font-semibold text-[var(--dim)]">{preset.hint}. Dura 14 dias a partir de hoje.</p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  className="gg-btn-gold flex-1 px-3 py-2 text-sm"
                  disabled={applyPreset.isPending}
                  onClick={() => {
                    if (window.confirm(`Aplicar o template ${preset.label} agora? Ele vira o evento ativo por 14 dias (dá para editar depois).`)) {
                      applyPreset.mutate(preset);
                    }
                  }}
                >
                  Aplicar agora
                </button>
                <button type="button" className="gg-btn-ghost flex-1 px-3 py-2 text-sm" onClick={() => createFromPreset(preset)}>
                  Rascunho
                </button>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs font-semibold text-[var(--dim)]">
          Agendamento: salve um evento ligado com início no futuro e ele entra sozinho quando a janela
          abrir — antes disso não aparece para o jogador. Se dois estiverem na janela, o marcado ATIVO manda.
        </p>
      </div>

      <div className="gg-panel p-4">
        <p className="font-black">
          Editar: {config.name} {isActive && <span className="ml-1 rounded-md bg-[#f5c542] px-1.5 py-0.5 text-[10px] font-black text-[#5c3d05]">ATIVO</span>}
        </p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
          Nome, datas, presente diário e missões valem na hora ao salvar. Datas em horário de Brasília;
          o fim é o primeiro instante fora do evento (ex.: fim 27/12 00:00 = evento até 26/12 23:59).
          {config.theme === "natal"
            ? " Tema Natal: neve, luzinhas e itens de Natal à venda na loja durante o evento."
            : config.theme === "carnaval"
              ? " Tema Carnaval: banner verde/rosa e itens de Carnaval à venda na loja durante o evento."
              : " Tema GG: visual roxo/dourado padrão, sem neve."}
          {" "}Início no futuro = agendado: não aparece antes e entra sozinho na janela.
        </p>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block">
            <span className={labelCls}>Nome do evento (PT)</span>
            <input className={inputCls} value={config.name} maxLength={60}
              onChange={(e) => setDraft({ ...config, name: e.target.value })} />
          </label>
          <label className="block">
            <span className={labelCls}>Nome do evento (EN)</span>
            <input className={inputCls} value={config.nameEn} maxLength={60}
              onChange={(e) => setDraft({ ...config, nameEn: e.target.value })} />
          </label>
          <label className="block">
            <span className={labelCls}>Tema visual</span>
            <select className={inputCls} value={config.theme}
              onChange={(e) => setDraft({ ...config, theme: e.target.value as GameEventData["theme"] })}>
              <option value="padrao">GG padrão (roxo/dourado)</option>
              <option value="natal">Natal (neve, luzinhas, itens de Natal)</option>
              <option value="carnaval">Carnaval (verde/rosa, skin Carnaval GG na loja)</option>
            </select>
          </label>
          <label className="flex items-end gap-2.5 pb-2 font-black">
            <input
              type="checkbox"
              className="h-5 w-5 accent-green-500"
              checked={config.enabled}
              onChange={(e) => setDraft({ ...config, enabled: e.target.checked })}
            />
            Evento ligado
          </label>
          <label className="block">
            <span className={labelCls}>Início (Brasília)</span>
            <input type="datetime-local" className={inputCls} value={toBrasiliaInput(config.startsAt)}
              onChange={(e) => { const ms = fromBrasiliaInput(e.target.value); if (ms !== null) setDraft({ ...config, startsAt: ms }); }} />
          </label>
          <label className="block">
            <span className={labelCls}>Fim — fora do evento a partir daqui (Brasília)</span>
            <input type="datetime-local" className={inputCls} value={toBrasiliaInput(config.endsAt)}
              onChange={(e) => { const ms = fromBrasiliaInput(e.target.value); if (ms !== null) setDraft({ ...config, endsAt: ms }); }} />
          </label>
        </div>

        <p className="mt-4 font-black">Presente diário</p>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <NumField label="Moedas por dia" value={String(config.giftCoins)}
            onChange={(v) => setDraft({ ...config, giftCoins: Math.max(0, intOf(v)) })} min={0} />
          <NumField label="Diamantes (dias especiais)" value={String(config.giftGems)}
            onChange={(v) => setDraft({ ...config, giftGems: Math.max(0, intOf(v)) })} min={0} />
          <label className="block">
            <span className={labelCls}>Dias do mês com diamantes</span>
            <input className={inputCls} value={config.giftGemDays.join(", ")}
              onChange={(e) => setDraft({ ...config, giftGemDays: e.target.value.split(",").map((x) => intOf(x.trim())).filter((d) => d >= 1 && d <= 31) })}
              placeholder="24, 25, 26" />
          </label>
        </div>

        <p className="mt-4 font-black">Missões do evento</p>
        <div className="mt-2 space-y-3">
          {config.missions.map((m, i) => (
            <div key={i} className="rounded-xl border border-[var(--border)] bg-black/30 p-3">
              <p className="font-black">{CHRISTMAS_MISSION_LABELS_ADMIN[i] ?? `Missão ${i + 1}`}</p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <NumField label="Meta" value={String(m.target)}
                  onChange={(v) => setMission(i, { target: Math.max(1, intOf(v)) })} min={1} />
                <NumField label="Prêmio — moedas" value={String(m.rewardCoins)}
                  onChange={(v) => setMission(i, { rewardCoins: Math.max(0, intOf(v)) })} min={0} />
                <NumField label="Prêmio — diamantes" value={String(m.rewardGems)}
                  onChange={(v) => setMission(i, { rewardGems: Math.max(0, intOf(v)) })} min={0} />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <NumField label="Prêmio — fragmentos de taco" value={String(m.rewardFragments ?? 0)}
                  onChange={(v) => setMission(i, { rewardFragments: Math.max(0, Math.min(1000, intOf(v))) })} min={0} max={1000} />
                <label className="block">
                  <span className={labelCls}>Taco do fragmento</span>
                  <select
                    className={inputCls}
                    value={m.fragmentCueId ?? ""}
                    onChange={(e) => setMission(i, { fragmentCueId: e.target.value || undefined })}
                    aria-label={`Taco do fragmento da missão ${i + 1}`}
                  >
                    <option value="">Sortear entre os participantes</option>
                    {FRAGMENT_CUE_IDS.map((id) => (
                      <option key={id} value={id}>{itemById(id).name}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="mt-2 block">
                <span className={labelCls}>Item exclusivo da missão (opcional)</span>
                <select
                  className={inputCls}
                  value={m.itemId ?? ""}
                  onChange={(e) => setMission(i, { itemId: e.target.value || undefined })}
                  aria-label={`Item exclusivo da missão ${i + 1}`}
                >
                  <option value="">Nenhum item</option>
                  {getShopItems().map((it) => (
                    <option key={it.id} value={it.id}>{it.name}</option>
                  ))}
                </select>
              </label>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="gg-btn-primary mt-4 w-full py-3"
          disabled={save.isPending || !draft}
          onClick={() => save.mutate()}
        >
          {save.isPending ? "Salvando…" : "Salvar evento"}
        </button>
        {!isActive && (
          <button
            type="button"
            className="gg-btn-gold mt-2 w-full py-3"
            disabled={setActive.isPending || !!draft}
            onClick={() => setActive.mutate(config.id)}
          >
            {draft ? "Salve antes de tornar ativo" : "Tornar este o evento ativo"}
          </button>
        )}
      </div>
    </div>
  );
}

function PassEditor({ toast, callerId }: { toast: (m: string) => void; callerId: number }) {
  const queryClient = useQueryClient();
  const settingsQ = useQuery({ queryKey: ["admin-settings"], queryFn: () => api.adminGetSettings({ ...adminAuth(callerId) }) });
  const [draft, setDraft] = useState<PassConfigData | null>(null);
  const config = draft ?? settingsQ.data?.passConfig ?? null;
  const items = getShopItems();

  const save = useMutation({
    mutationFn: async () => api.adminUpdatePassConfig({ ...adminAuth(callerId), config: config! }),
    onSuccess: () => {
      toast("Passe salvo — nome, banner e recompensas já estão valendo.");
      setDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["pass"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao salvar o passe."),
  });

  if (!config) {
    return (
      <div className="gg-panel p-4">
        <p className="font-black">Editar o Passe de Elite</p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">Carregando a configuração do passe…</p>
      </div>
    );
  }

  const setTierPoints = (i: number, v: string) =>
    setDraft({ ...config, tiers: config.tiers.map((t, j) => (j === i ? { ...t, points: Math.max(0, intOf(v)) } : t)) });
  const setReward = (i: number, track: "free" | "elite", patch: Partial<PassRewardData>) =>
    setDraft({
      ...config,
      tiers: config.tiers.map((t, j) => (j === i ? { ...t, [track]: { ...t[track], ...patch } } : t)),
    });
  const rewardFields = (i: number, track: "free" | "elite") => {
    const r = config.tiers[i]![track];
    const num = (label: string, key: "coins" | "gems", v: number | undefined) => (
      <label className="block flex-1">
        <span className={labelCls}>{label}</span>
        <input
          type="number"
          inputMode="numeric"
          value={v ?? 0}
          onChange={(e) => setReward(i, track, { [key]: Math.max(0, intOf(e.target.value)) || undefined })}
          className={inputCls}
          aria-label={`${label} — nível ${i + 1}, trilha ${track === "elite" ? "Elite" : "grátis"}`}
        />
      </label>
    );
    return (
      <div className="flex flex-wrap items-end gap-2">
        {num("Moedas", "coins", r.coins)}
        {num("Diamantes", "gems", r.gems)}
        <label className="block min-w-40 flex-1">
          <span className={labelCls}>Item (opcional)</span>
          <select
            className={inputCls}
            value={r.itemId ?? ""}
            onChange={(e) => setReward(i, track, { itemId: e.target.value || undefined })}
            aria-label={`Item — nível ${i + 1}, trilha ${track === "elite" ? "Elite" : "grátis"}`}
          >
            <option value="">Nenhum item</option>
            {items.map((it) => (
              <option key={it.id} value={it.id}>
                {it.name}
              </option>
            ))}
          </select>
        </label>
      </div>
    );
  };

  return (
    <div className="gg-panel p-4">
      <p className="font-black">Editar o Passe de Elite — nome, banner e itens</p>
      <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
        O tema atual é o PASSE DRAGON. Troque o nome, a temporada e o banner, e monte as recompensas de
        cada nível: moedas, diamantes ou qualquer item do catálogo, na trilha grátis e na Elite.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <label className="block">
          <span className={labelCls}>Nome do passe</span>
          <input
            {...FIELDS.adminUpdatePassConfig.config.name}
            type="text"
            value={config.name}
            onChange={(e) => setDraft({ ...config, name: e.target.value })}
            className={inputCls}
            aria-label="Nome do passe"
          />
        </label>
        <label className="block">
          <span className={labelCls}>Temporada</span>
          <input
            {...FIELDS.adminUpdatePassConfig.config.seasonLabel}
            type="text"
            value={config.seasonLabel}
            onChange={(e) => setDraft({ ...config, seasonLabel: e.target.value })}
            className={inputCls}
            aria-label="Rótulo da temporada do passe"
          />
        </label>
        <label className="block">
          <span className={labelCls}>Banner</span>
          <select
            className={inputCls}
            value={config.banner}
            onChange={(e) => setDraft({ ...config, banner: e.target.value as PassConfigData["banner"] })}
            aria-label="Banner do passe"
          >
            <option value="dragon">PASSE DRAGON</option>
            <option value="classico">Clássico (sem banner)</option>
          </select>
        </label>
      </div>
      <div className="mt-3 space-y-3">
        {config.tiers.map((t, i) => (
          <div key={t.tier} className="rounded-xl border border-[var(--border)] bg-black/25 p-3">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-sm font-black">
                {t.tier}
              </span>
              <label className="block w-32">
                <span className={labelCls}>Pontos para desbloquear</span>
                <input
                  type="number"
                  inputMode="numeric"
                  value={t.points}
                  onChange={(e) => setTierPoints(i, e.target.value)}
                  className={inputCls}
                  aria-label={`Pontos do nível ${t.tier}`}
                />
              </label>
            </div>
            <p className="mt-2 text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">Trilha grátis</p>
            {rewardFields(i, "free")}
            <p className="mt-2 text-[11px] font-black tracking-wide text-[var(--gold)] uppercase">Trilha Elite (paga)</p>
            {rewardFields(i, "elite")}
          </div>
        ))}
      </div>
      <button
        type="button"
        className="gg-btn-gold mt-4 flex w-full items-center justify-center gap-1.5 px-3 py-2.5 text-sm disabled:opacity-45"
        onClick={() => save.mutate()}
        disabled={save.isPending || !config.name.trim() || !config.seasonLabel.trim()}
      >
        <Save size={16} aria-hidden /> Salvar o passe
      </button>
    </div>
  );
}

/** InfinitePay automatic delivery (Versão 2.42): status + configuration.
 * The API key itself lives ONLY in the hosting environment
 * (INFINITE_PAY_API_KEY) — this panel never sees it, it only shows
 * whether the server found it, and edits the handle and the optional
 * webhook/redirect URLs sent when each order's checkout link is
 * created. With the key present, every new order gets its own InfinitePay
 * checkout link and paid orders credit automatically (the server always
 * re-confirms with payment_check first, because the webhook has no
 * signature). Without it, the manual links and the manual confirmation
 * below keep working as the fallback. */
function InfinitePayPanel({ toast, callerId }: { toast: (m: string) => void; callerId: number }) {
  const queryClient = useQueryClient();
  const statusQ = useQuery({ queryKey: ["infinitepay-status"], queryFn: () => api.getInfinitePayStatus({ ...adminAuth(callerId) }) });
  const [handle, setHandle] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState<string | null>(null);
  const [redirectUrl, setRedirectUrl] = useState<string | null>(null);
  const data = statusQ.data;

  const save = useMutation({
    mutationFn: async () =>
      api.adminUpdateSettings({
        ...adminAuth(callerId),
        infinitePayHandle: (handle ?? data?.handle ?? "tiago-guilherme-467").trim(),
        infinitePayWebhookUrl: (webhookUrl ?? data?.webhookUrl ?? "").trim(),
        infinitePayRedirectUrl: (redirectUrl ?? data?.redirectUrl ?? "").trim(),
      }),
    onSuccess: () => {
      toast("Configuração da InfinitePay salva — vale para os pedidos novos.");
      setHandle(null);
      setWebhookUrl(null);
      setRedirectUrl(null);
      void queryClient.invalidateQueries({ queryKey: ["infinitepay-status"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao salvar a InfinitePay."),
  });

  return (
    <div className="gg-panel p-4">
      <p className="flex items-center gap-2 font-black">
        <Zap size={18} className="text-green-400" aria-hidden /> InfinitePay — entrega automática
      </p>
      {statusQ.isPending ? (
        <p className="mt-2 text-sm font-bold text-[var(--dim)]">Verificando a ligação com a InfinitePay…</p>
      ) : data ? (
        <>
          <p className="mt-2">
            {data.mode === "automatico" ? (
              <span className="rounded-md bg-green-500/20 px-2 py-0.5 text-[11px] font-black text-green-400">
                AUTOMÁTICO LIGADO — chave da API encontrada no servidor
              </span>
            ) : (
              <span className="rounded-md bg-amber-400/20 px-2 py-0.5 text-[11px] font-black text-amber-300">
                MODO MANUAL — chave da API não encontrada no servidor
              </span>
            )}
          </p>
          <p className="mt-2 text-sm leading-relaxed font-semibold text-[var(--dim)]">
            {data.mode === "automatico"
              ? "Cada pedido novo nasce com um link de checkout próprio da InfinitePay. Quando o jogador paga, ele toca em “Já paguei — verificar” (ou o webhook chama o jogo, quando houver URL pública) e o servidor confirma o pagamento direto na InfinitePay antes de creditar — diamantes, moedas ou o Passe de Elite caem na hora, sem você confirmar nada."
              : "Enquanto a variável INFINITE_PAY_API_KEY não estiver no ambiente da hospedagem, os pedidos usam os seus links manuais de pagamento de cada pacote e a confirmação continua manual, aqui embaixo em Pedidos de recarga. A chave nunca é colada aqui nem em nenhuma tela: ela só existe no ambiente do servidor."}{" "}
            O webhook da InfinitePay não tem assinatura, então o jogo nunca credita só pelo aviso dele — a
            confirmação é sempre refeita na API (payment_check) e o valor precisa bater com o do pedido.
          </p>
          <label className="mt-3 block">
            <span className={labelCls}>Sua InfiniteTag (sem o $)</span>
            <input
              {...FIELDS.adminUpdateSettings.infinitePayHandle}
              type="text"
              className={inputCls}
              value={handle ?? data.handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="tiago-guilherme-467"
              aria-label="InfiniteTag da InfinitePay"
            />
          </label>
          <label className="mt-2 block">
            <span className={labelCls}>URL do webhook (opcional — só quando o jogo tiver endereço público)</span>
            <input
              {...FIELDS.adminUpdateSettings.infinitePayWebhookUrl}
              type="url"
              className={inputCls}
              value={webhookUrl ?? data.webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://…"
              aria-label="URL do webhook da InfinitePay"
            />
          </label>
          <label className="mt-2 block">
            <span className={labelCls}>URL de retorno após o pagamento (opcional)</span>
            <input
              {...FIELDS.adminUpdateSettings.infinitePayRedirectUrl}
              type="url"
              className={inputCls}
              value={redirectUrl ?? data.redirectUrl}
              onChange={(e) => setRedirectUrl(e.target.value)}
              placeholder="https://…"
              aria-label="URL de retorno da InfinitePay"
            />
          </label>
          <button
            type="button"
            className="gg-btn-primary mt-3 flex w-full items-center justify-center gap-1.5 px-4 py-2.5 text-sm disabled:opacity-45"
            onClick={() => save.mutate()}
            disabled={save.isPending}
          >
            <Save size={15} aria-hidden /> Salvar configuração da InfinitePay
          </button>
          <button
            type="button"
            className="gg-btn-ghost mt-2 flex w-full items-center justify-center gap-1.5 px-4 py-2 text-sm"
            onClick={() => void statusQ.refetch()}
          >
            <RefreshCw size={15} aria-hidden /> Testar ligação
          </button>
        </>
      ) : (
        <p className="mt-2 text-sm font-bold text-[var(--dim)]">Não foi possível verificar a ligação agora.</p>
      )}
    </div>
  );
}

function RechargeTab({ toast, callerId }: { toast: (m: string) => void; callerId: number }) {
  const queryClient = useQueryClient();
  const packsQ = useQuery({ queryKey: ["admin-recharge-packs"], queryFn: () => api.adminGetRechargePacks({ ...adminAuth(callerId) }) });
  const settingsQ = useQuery({ queryKey: ["admin-settings"], queryFn: () => api.adminGetSettings({ ...adminAuth(callerId) }) });
  const ordersQ = useQuery({ queryKey: ["admin-orders"], queryFn: () => api.adminListOrders({ ...adminAuth(callerId) }) });
  const [rows, setRows] = useState<RechargePackRow[] | null>(null);
  const [eliteBrl, setEliteBrl] = useState<string | null>(null);
  const [elitePayLink, setElitePayLink] = useState<string | null>(null);
  const [adLink, setAdLink] = useState<string | null>(null);
  const [watchUnitId, setWatchUnitId] = useState<string | null>(null);
  const [watchName, setWatchName] = useState<string | null>(null);
  const [unityGameId, setUnityGameId] = useState<string | null>(null);
  const [unityPlacementId, setUnityPlacementId] = useState<string | null>(null);

  const serverRows: RechargePackRow[] = (packsQ.data?.packs ?? []).map((p) => ({
    id: p.id,
    kind: p.kind,
    amount: String(p.amount),
    bonus: String(p.bonus),
    priceReais: centsToReais(p.priceCents),
    tag: p.tag ?? "",
    payLink: p.payLink ?? "",
  }));
  const packs = rows ?? serverRows;
  const setRow = (i: number, patch: Partial<RechargePackRow>) =>
    setRows(packs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const savePacks = useMutation({
    mutationFn: async () =>
      api.adminSaveRechargePacks({
        ...adminAuth(callerId),
        packs: packs.map((r) => ({
          id: r.id,
          kind: r.kind,
          amount: Math.max(1, intOf(r.amount)),
          bonus: Math.max(0, intOf(r.bonus)),
          priceCents: Math.max(50, reaisToCents(r.priceReais)),
          ...(r.tag.trim() ? { tag: r.tag.trim() } : {}),
          ...(r.payLink.trim() ? { payLink: r.payLink.trim() } : {}),
        })),
      }),
    onSuccess: () => {
      toast("Pacotes de recarga salvos — já estão valendo na Recarga.");
      setRows(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-recharge-packs"] });
      void queryClient.invalidateQueries({ queryKey: ["store-offers"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao salvar os pacotes."),
  });
  const saveEliteBrl = useMutation({
    mutationFn: async () =>
      api.adminUpdateSettings({
        ...adminAuth(callerId),
        elitePassBrl: Math.max(0, reaisToCents(eliteBrl ?? centsToReais(settingsQ.data?.elitePassBrl ?? 2490))),
        elitePassPayLink: (elitePayLink ?? settingsQ.data?.elitePassPayLink ?? "").trim(),
      }),
    onSuccess: () => {
      toast("Preço e link do Passe de Elite salvos.");
      setEliteBrl(null);
      setElitePayLink(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["pass"] });
      void queryClient.invalidateQueries({ queryKey: ["store-offers"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao salvar o preço."),
  });
  const saveAdLink = useMutation({
    mutationFn: async () =>
      api.adminUpdateSettings({
        ...adminAuth(callerId),
        adLink: (adLink ?? settingsQ.data?.adLink ?? "").trim(),
        admobWatchUnitId: (watchUnitId ?? settingsQ.data?.admobWatchUnitId ?? "ca-app-pub-6698872499975353/6614266260").trim(),
        admobWatchName: (watchName ?? settingsQ.data?.admobWatchName ?? "Assistir e Ganhar").trim(),
        unityGameId: (unityGameId ?? settingsQ.data?.unityGameId ?? "800494368").trim(),
        unityPlacementId: (unityPlacementId ?? settingsQ.data?.unityPlacementId ?? "BP_Rewarded_Android").trim(),
      }),
    onSuccess: () => {
      toast("Anúncios salvos — link, bloco AdMob do Assistir e Ganhar e Unity Ads já estão valendo.");
      setAdLink(null);
      setWatchUnitId(null);
      setWatchName(null);
      setUnityGameId(null);
      setUnityPlacementId(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["store-offers"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao salvar os anúncios."),
  });
  const confirmOrder = useMutation({
    mutationFn: async (orderId: number) => api.adminConfirmOrder({ ...adminAuth(callerId), orderId }),
    onSuccess: () => {
      toast("Pagamento confirmado — o pedido foi creditado ao jogador.");
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-profiles"] });
      void queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao confirmar o pedido."),
  });
  const cancelOrder = useMutation({
    mutationFn: async (orderId: number) => api.adminCancelOrder({ ...adminAuth(callerId), orderId }),
    onSuccess: () => {
      toast("Pedido cancelado.");
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao cancelar o pedido."),
  });

  const orders = ordersQ.data?.orders ?? [];
  const statusChip = (status: string) =>
    status === "pago" ? (
      <span className="rounded-md bg-green-500/20 px-2 py-0.5 text-[11px] font-black text-green-400">PAGO</span>
    ) : status === "cancelado" ? (
      <span className="rounded-md bg-black/40 px-2 py-0.5 text-[11px] font-black text-[var(--dim)]">CANCELADO</span>
    ) : (
      <span className="rounded-md bg-amber-400/20 px-2 py-0.5 text-[11px] font-black text-amber-300">AGUARDANDO PAGAMENTO</span>
    );

  return (
    <div className="mt-3 space-y-3">
      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black">
          <Banknote size={18} className="text-green-400" aria-hidden /> Pacotes de recarga (dinheiro real)
        </p>
        <p className="mt-1 text-sm leading-relaxed font-semibold text-[var(--dim)]">
          Estes são os pacotes vendidos na Área de Recarga. Preço em reais, conteúdo em diamantes ou
          moedas virtuais. Ao salvar, os preços novos valem na hora para pedidos novos. Em cada pacote
          você pode colar o seu link de pagamento (InfinitePay, Pix, cartão…): com o link salvo, o
          jogador é levado a ele ao comprar e em “Pagar agora” nos pedidos dele.
        </p>
        {packsQ.isPending ? (
          <p className="mt-3 text-sm font-bold text-[var(--dim)]">Carregando pacotes…</p>
        ) : (
          <>
            <div className="mt-3 space-y-2">
              {packs.map((r, i) => (
                <div key={r.id} className="rounded-xl border border-[var(--border)] bg-black/25 p-3">
                  <div className="flex items-center gap-2">
                    {r.kind === "gemas" ? (
                      <Gem size={18} className="shrink-0 text-sky-300" aria-hidden />
                    ) : (
                      <Coins size={18} className="shrink-0 text-[var(--gold)]" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1 truncate text-xs font-bold text-[var(--dim)]">{r.id}</span>
                    <button
                      type="button"
                      className="gg-btn-ghost flex h-8 w-8 shrink-0 items-center justify-center"
                      onClick={() => setRows(packs.filter((_, j) => j !== i))}
                      aria-label={`Remover pacote ${r.id}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className={labelCls}>Conteúdo</span>
                      <select
                        value={r.kind}
                        onChange={(e) => setRow(i, { kind: e.target.value as "gemas" | "moedas" })}
                        className={inputCls}
                        aria-label={`Conteúdo do pacote ${r.id}`}
                      >
                        <option value="gemas">Diamantes</option>
                        <option value="moedas">Moedas</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className={labelCls}>Preço (R$)</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={r.priceReais}
                        onChange={(e) => setRow(i, { priceReais: e.target.value })}
                        className={inputCls}
                        aria-label={`Preço em reais do pacote ${r.id}`}
                      />
                    </label>
                    <label className="block">
                      <span className={labelCls}>Quantidade</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={r.amount}
                        onChange={(e) => setRow(i, { amount: e.target.value })}
                        className={inputCls}
                        aria-label={`Quantidade do pacote ${r.id}`}
                      />
                    </label>
                    <label className="block">
                      <span className={labelCls}>Bônus (extra grátis)</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={r.bonus}
                        onChange={(e) => setRow(i, { bonus: e.target.value })}
                        className={inputCls}
                        aria-label={`Bônus do pacote ${r.id}`}
                      />
                    </label>
                    <label className="col-span-2 block">
                      <span className={labelCls}>Etiqueta (ex.: Mais popular — vazio = nenhuma)</span>
                      <input
                        type="text"
                        value={r.tag}
                        onChange={(e) => setRow(i, { tag: e.target.value })}
                        className={inputCls}
                        aria-label={`Etiqueta do pacote ${r.id}`}
                      />
                    </label>
                    <label className="col-span-2 block">
                      <span className={labelCls}>Seu link de pagamento deste pacote (vazio = sem link)</span>
                      <input
                        type="url"
                        inputMode="url"
                        placeholder="https://link.infinitepay.io/seu-pacote"
                        value={r.payLink}
                        onChange={(e) => setRow(i, { payLink: e.target.value })}
                        className={inputCls}
                        aria-label={`Link de pagamento do pacote ${r.id}`}
                      />
                    </label>
                  </div>
                  <p className="mt-2 text-xs font-bold text-[var(--dim)]">
                    O jogador paga {fmtBrl(reaisToCents(r.priceReais))} e recebe{" "}
                    {fmt(Math.max(1, intOf(r.amount)) + Math.max(0, intOf(r.bonus)))}{" "}
                    {r.kind === "gemas" ? "diamantes" : "moedas"} ao confirmar o pagamento.
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="gg-btn-ghost flex items-center gap-1.5 px-3 py-2 text-sm"
                onClick={() =>
                  setRows([
                    ...packs,
                    {
                      id: `brl-pacote-${packs.length + 1}`,
                      kind: "gemas",
                      amount: "100",
                      bonus: "0",
                      priceReais: "9,90",
                      tag: "",
                      payLink: "",
                    },
                  ])
                }
              >
                <Plus size={15} aria-hidden /> Novo pacote
              </button>
              <button
                type="button"
                className="gg-btn-gold flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-sm disabled:opacity-45"
                onClick={() => savePacks.mutate()}
                disabled={savePacks.isPending || packs.length === 0}
              >
                <Save size={15} aria-hidden /> Salvar pacotes
              </button>
            </div>
          </>
        )}
      </div>

      <div className="gg-panel p-4">
        <p className="font-black">Passe de Elite — preço em dinheiro real</p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
          Além dos {fmt(settingsQ.data?.elitePassGems ?? 450)} diamantes, o jogador pode comprar o Passe
          de Elite com dinheiro real por este preço:
        </p>
        <div className="mt-2 flex items-end gap-2">
          <label className="block flex-1">
            <span className={labelCls}>Preço do Passe de Elite (R$)</span>
            <input
              type="text"
              inputMode="decimal"
              value={eliteBrl ?? centsToReais(settingsQ.data?.elitePassBrl ?? 2490)}
              onChange={(e) => setEliteBrl(e.target.value)}
              className={inputCls}
              aria-label="Preço do Passe de Elite em reais"
            />
          </label>
          <button
            type="button"
            className="gg-btn-gold flex items-center gap-1.5 px-4 py-2 text-sm disabled:opacity-45"
            onClick={() => saveEliteBrl.mutate()}
            disabled={saveEliteBrl.isPending}
          >
            <Save size={15} aria-hidden /> Salvar
          </button>
        </div>
        <label className="mt-2 block">
          <span className={labelCls}>Seu link de pagamento do Passe de Elite (vazio = sem link)</span>
          <input
            {...FIELDS.adminUpdateSettings.elitePassPayLink}
            type="url"
            inputMode="url"
            placeholder="https://link.infinitepay.io/passe-elite"
            value={elitePayLink ?? settingsQ.data?.elitePassPayLink ?? ""}
            onChange={(e) => setElitePayLink(e.target.value)}
            className={inputCls}
            aria-label="Link de pagamento do Passe de Elite"
          />
        </label>
      </div>

      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black">
          <Clapperboard size={18} className="text-[var(--accent)]" aria-hidden /> Anúncios — Assistir e Ganhar
        </p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
          Cole aqui o link do anunciante (a página que você quer divulgar). Com o link salvo, tocar em
          “Assistir anúncio” no Assistir e Ganhar abre essa página em uma nova guia — e a visualização
          continua contando na trilha de recompensas do jogador.
        </p>
        <div className="mt-2 flex items-end gap-2">
          <label className="block flex-1">
            <span className={labelCls}>Link dos anúncios (vazio = nenhum)</span>
            <input
              {...FIELDS.adminUpdateSettings.adLink}
              type="url"
              inputMode="url"
              placeholder="https://seu-anunciante.com.br/pagina"
              value={adLink ?? settingsQ.data?.adLink ?? ""}
              onChange={(e) => setAdLink(e.target.value)}
              className={inputCls}
              aria-label="Link dos anúncios do Assistir e Ganhar"
            />
          </label>
          <button
            type="button"
            className="gg-btn-gold flex items-center gap-1.5 px-4 py-2 text-sm disabled:opacity-45"
            onClick={() => saveAdLink.mutate()}
            disabled={saveAdLink.isPending}
          >
            <Save size={15} aria-hidden /> Salvar
          </button>
        </div>
        <div className="mt-4 border-t border-[var(--border)] pt-3">
          <p className="text-sm font-black text-[var(--gold)]">AdMob — Premiado do Assistir e Ganhar (ligado)</p>
          <p className="mt-1 text-sm leading-relaxed font-semibold text-[var(--dim)]">
            O segundo bloco Premiado do dono, separado do bloco da roleta. É com este ID que o jogo carrega o
            anúncio recompensado do Assistir e Ganhar; cada visualização assistida até o fim conta 1 na trilha
            (moedas, diamantes, teste do Taco Dourado e a Pele do Dragão do Fogo no final). O ID do app é o
            mesmo dos dois blocos: <span className="font-mono text-xs break-all">ca-app-pub-6698872499975353~9549878804</span> —
            ele mora no AndroidManifest.xml do APK, não aqui.
          </p>
          <label className="mt-2 block">
            <span className={labelCls}>Nome do bloco do Assistir e Ganhar</span>
            <input
              {...FIELDS.adminUpdateSettings.admobWatchName}
              type="text"
              className={inputCls}
              value={watchName ?? settingsQ.data?.admobWatchName ?? "Assistir e Ganhar"}
              onChange={(e) => setWatchName(e.target.value)}
              placeholder="Assistir e Ganhar"
              aria-label="Nome do bloco AdMob do Assistir e Ganhar"
            />
          </label>
          <label className="mt-2 block">
            <span className={labelCls}>ID do bloco Premiado do Assistir e Ganhar (ca-app-pub-…/…)</span>
            <input
              {...FIELDS.adminUpdateSettings.admobWatchUnitId}
              type="text"
              className={inputCls}
              value={watchUnitId ?? settingsQ.data?.admobWatchUnitId ?? "ca-app-pub-6698872499975353/6614266260"}
              onChange={(e) => setWatchUnitId(e.target.value)}
              placeholder="ca-app-pub-6698872499975353/6614266260"
              aria-label="ID do bloco AdMob do Assistir e Ganhar"
            />
          </label>
          <p className="mt-2 text-xs leading-relaxed font-semibold text-[var(--dim)]">
            Conferência: bloco do Assistir e Ganhar{" "}
            <span className="font-mono break-all">ca-app-pub-6698872499975353/6614266260</span> • bloco da roleta{" "}
            <span className="font-mono break-all">ca-app-pub-6698872499975353/5942193320</span> (editável na aba Roleta).
            O botão Salvar acima grava o link e este bloco juntos.
          </p>
        </div>
        <div className="mt-4 border-t border-[var(--border)] pt-3">
          <p className="text-sm font-black text-[var(--gold)]">Unity Ads — Premiado (ligado, segunda rede)</p>
          <p className="mt-1 text-sm leading-relaxed font-semibold text-[var(--dim)]">
            A segunda rede de anúncios premiados do jogo, criada no Unity Cloud Monetization (projeto/app “GG
            Bilhar”). O Unity Ads pode pagar sem a Play Store — por isso ele é a reserva do AdMob: no aplicativo,
            se o vídeo do AdMob não carregar, o jogo tenta o vídeo do Unity Ads com estes IDs; na prévia web o
            anúncio continua simulado. É um só placement Rewarded pros dois fluxos (roleta e Assistir e Ganhar),
            e o crédito continua o mesmo do servidor (2 rodadas por anúncio na roleta, 1 visualização na trilha).
            O botão Salvar acima grava estes IDs junto com o link e o bloco AdMob.
          </p>
          <label className="mt-2 block">
            <span className={labelCls}>Game ID do Unity Ads (Android, só dígitos)</span>
            <input
              {...FIELDS.adminUpdateSettings.unityGameId}
              type="text"
              inputMode="numeric"
              className={inputCls}
              value={unityGameId ?? settingsQ.data?.unityGameId ?? "800494368"}
              onChange={(e) => setUnityGameId(e.target.value)}
              placeholder="800494368"
              aria-label="Game ID do Unity Ads"
            />
          </label>
          <label className="mt-2 block">
            <span className={labelCls}>Placement ID Rewarded do Unity Ads</span>
            <input
              {...FIELDS.adminUpdateSettings.unityPlacementId}
              type="text"
              className={inputCls}
              value={unityPlacementId ?? settingsQ.data?.unityPlacementId ?? "BP_Rewarded_Android"}
              onChange={(e) => setUnityPlacementId(e.target.value)}
              placeholder="BP_Rewarded_Android"
              aria-label="Placement ID Rewarded do Unity Ads"
            />
          </label>
          <p className="mt-2 text-xs leading-relaxed font-semibold text-[var(--dim)]">
            Conferência: Game ID <span className="font-mono break-all">800494368</span> • Placement{" "}
            <span className="font-mono break-all">BP_Rewarded_Android</span>. O vídeo real do Unity Ads só abre
            dentro do aplicativo, depois de instalar o plugin nativo (ver apk/UNITY-ADS.md) e gerar um APK novo.
          </p>
        </div>
      </div>

      <InfinitePayPanel toast={toast} callerId={callerId} />

      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black">
          <Receipt size={18} className="text-[var(--accent)]" aria-hidden /> Pedidos de recarga
        </p>
        <p className="mt-1 text-sm leading-relaxed font-semibold text-[var(--dim)]">
          Pedidos pagos pelo checkout da InfinitePay são creditados automaticamente assim que o
          pagamento é confirmado na API. Esta confirmação manual continua como reserva pros pedidos
          dos links manuais: confirme aqui os pagamentos que você receber (Pix, cartão, boleto) —
          confirmar credita o pacote ou ativa o Passe de Elite do jogador na hora.
        </p>
        {ordersQ.isPending ? (
          <p className="mt-3 text-sm font-bold text-[var(--dim)]">Carregando pedidos…</p>
        ) : orders.length === 0 ? (
          <p className="mt-3 text-sm font-bold text-[var(--dim)]">Nenhum pedido ainda. Os pedidos aparecem aqui quando um jogador toca em comprar na Área de Recarga.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {orders.map((o) => (
              <li key={o.id} className="rounded-xl border border-[var(--border)] bg-black/25 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-black">#{o.id}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-bold">{o.title}</span>
                  {statusChip(o.status)}
                </div>
                <p className="mt-1 text-xs font-bold text-[var(--dim)]">
                  {o.profileName} • {fmtBrl(o.amountCents)} • {new Date(o.createdAt).toLocaleString("pt-BR")}
                  {o.kind === "gemas" ? ` • credita ${fmt(o.gems)} diamantes` : ""}
                  {o.kind === "moedas" ? ` • credita ${fmt(o.coins)} moedas` : ""}
                  {o.kind === "passe-elite" ? " • ativa o Passe de Elite" : ""}
                  {o.autoCheckout ? " • checkout InfinitePay (automático)" : " • link manual"}
                  {o.captureMethod ? ` • pago via ${o.captureMethod}` : ""}
                </p>
                {o.status === "aguardando_pagamento" && (
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      className="gg-btn-gold flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-sm disabled:opacity-45"
                      onClick={() => confirmOrder.mutate(o.id)}
                      disabled={confirmOrder.isPending}
                    >
                      <Check size={15} aria-hidden /> Confirmar pagamento
                    </button>
                    <button
                      type="button"
                      className="gg-btn-ghost flex items-center justify-center gap-1.5 px-3 py-2 text-sm disabled:opacity-45"
                      onClick={() => cancelOrder.mutate(o.id)}
                      disabled={cancelOrder.isPending}
                    >
                      <X size={15} aria-hidden /> Cancelar
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ economy tab --
function EconomyTab({ toast, callerId }: { toast: (m: string) => void; callerId: number }) {
  const queryClient = useQueryClient();
  const settingsQ = useQuery({ queryKey: ["admin-settings"], queryFn: () => api.adminGetSettings({ ...adminAuth(callerId) }) });
  const [startingCoins, setStartingCoins] = useState<string | null>(null);
  const [dailyReward, setDailyReward] = useState<string | null>(null);
  const [winCoins, setWinCoins] = useState<string | null>(null);
  const [levelUpGems, setLevelUpGems] = useState<string | null>(null);
  const [elitePassGems, setElitePassGems] = useState<string | null>(null);
  const data = settingsQ.data;
  const v = (local: string | null, server: number | undefined) => local ?? String(server ?? 0);

  const save = useMutation({
    mutationFn: async () =>
      api.adminUpdateSettings({
        ...adminAuth(callerId),
        startingCoins: intOf(v(startingCoins, data?.startingCoins)),
        dailyReward: intOf(v(dailyReward, data?.dailyReward)),
        winCoins: intOf(v(winCoins, data?.winCoins)),
        levelUpGems: intOf(v(levelUpGems, data?.levelUpGems)),
        elitePassGems: intOf(v(elitePassGems, data?.elitePassGems)),
      }),
    onSuccess: () => {
      toast("Economia do jogo salva — já está valendo.");
      setStartingCoins(null);
      setDailyReward(null);
      setWinCoins(null);
      setLevelUpGems(null);
      setElitePassGems(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao salvar a economia."),
  });

  if (settingsQ.isPending) return <p className="mt-4 text-sm font-bold text-[var(--dim)]">Carregando economia…</p>;
  if (!data) return <p className="mt-4 text-sm font-bold text-[var(--dim)]">Não foi possível carregar a economia.</p>;

  return (
    <div className="gg-panel mt-3 p-4">
      <p className="text-sm leading-relaxed font-semibold text-[var(--dim)]">
        Estes números valem para o jogo inteiro: bônus de perfil novo, recompensa diária, prêmio base de
        vitória (antes dos bônus de dificuldade) e diamantes pagos a cada nível novo.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="block">
          <span className={labelCls}>Moedas iniciais (perfil novo)</span>
          <input {...FIELDS.adminUpdateSettings.startingCoins} type="number" inputMode="numeric" value={v(startingCoins, data.startingCoins)} onChange={(e) => setStartingCoins(e.target.value)} className={inputCls} aria-label="Moedas iniciais de perfil novo" />
        </label>
        <label className="block">
          <span className={labelCls}>Recompensa diária (moedas)</span>
          <input {...FIELDS.adminUpdateSettings.dailyReward} type="number" inputMode="numeric" value={v(dailyReward, data.dailyReward)} onChange={(e) => setDailyReward(e.target.value)} className={inputCls} aria-label="Recompensa diária em moedas" />
        </label>
        <label className="block">
          <span className={labelCls}>Prêmio base da vitória (moedas)</span>
          <input {...FIELDS.adminUpdateSettings.winCoins} type="number" inputMode="numeric" value={v(winCoins, data.winCoins)} onChange={(e) => setWinCoins(e.target.value)} className={inputCls} aria-label="Prêmio base da vitória em moedas" />
        </label>
        <label className="block">
          <span className={labelCls}>Diamantes por nível novo</span>
          <input {...FIELDS.adminUpdateSettings.levelUpGems} type="number" inputMode="numeric" value={v(levelUpGems, data.levelUpGems)} onChange={(e) => setLevelUpGems(e.target.value)} className={inputCls} aria-label="Diamantes por nível novo" />
        </label>
        <label className="block">
          <span className={labelCls}>Preço do Passe de Elite (diamantes)</span>
          <input {...FIELDS.adminUpdateSettings.elitePassGems} type="number" inputMode="numeric" value={v(elitePassGems, data.elitePassGems)} onChange={(e) => setElitePassGems(e.target.value)} className={inputCls} aria-label="Preço do Passe de Elite em diamantes" />
        </label>
      </div>
      <button type="button" className="gg-btn-gold mt-3 flex w-full items-center justify-center gap-1.5 px-3 py-2.5 text-sm" onClick={() => save.mutate()} disabled={save.isPending}>
        <Save size={16} aria-hidden /> Salvar economia
      </button>
    </div>
  );
}

// ------------------------------------------------------------ roleta tab --
// Roleta de Prêmios (Versão 2.35): the owner edits the whole wheel
// here — each prize's kind (moedas/diamantes), amount, chance
// percentage and segment color — plus the advertiser link the roulette
// ads open. The earning rules are fixed by the game (1 free spin/day,
// 1 per hour of play, 2 per ad, 15 ads per 12h window); the prizes and
// their odds are fully the owner's.
// ------------------------------------------------------ Fragmentos --
// v3.2: só o dono edita metas, conversão, participação, drop online e
// fragmento de missão. Staff é bloqueado no servidor (requireAdmin).
type FragmentsConfigData = ApiResponse<typeof api, "adminGetFragments">;

// Avisos e Drops (pedido do dono): painel de aviso global + baú drop
// flutuante. Só o dono (aba escondida do staff e servidor bloqueia).
// O aviso aparece para todos até expirar/encerrar; quem fecha não vê
// de novo. O baú fica flutuando na home pelo tempo definido, um
// resgate por jogador, quantidade total ou ilimitado.
type NoticesData = ApiResponse<typeof api, "adminGetNotices">;
type DropKind = NoticesData["drops"][number]["rewardKind"];

const DROP_KIND_LABELS: Record<DropKind, string> = {
  coins: "Moedas",
  gems: "Diamantes",
  item: "Item do catálogo",
  fragment: "Fragmentos de taco",
  "vip-days": "Dias de VIP GG",
  phrase: "Frase rápida",
  chest: "Baú GG guardado",
};
const DURATION_PRESETS = [
  { label: "10 min", minutes: 10 },
  { label: "30 min", minutes: 30 },
  { label: "1 hora", minutes: 60 },
  { label: "6 horas", minutes: 360 },
  { label: "24 horas", minutes: 1440 },
  { label: "3 dias", minutes: 4320 },
  { label: "7 dias", minutes: 10080 },
] as const;

function NoticesTab({ toast, callerId }: { toast: (m: string) => void; callerId: number }) {
  const queryClient = useQueryClient();
  const noticesQ = useQuery({
    queryKey: ["admin-notices"],
    queryFn: () => api.adminGetNotices({ ...adminAuth(callerId) }),
    refetchInterval: 15_000,
  });
  const settingsQ = useQuery({
    queryKey: ["admin-settings"],
    queryFn: () => api.adminGetSettings({ ...adminAuth(callerId) }),
  });
  const phrases = (settingsQ.data?.quickPhrasesConfig.phrases ?? []).filter((ph) => ph.active && !ph.free);
  const dropItems = getShopItems().filter((i) => !i.locked && !i.fragmentOnly);

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [broadcastMinutes, setBroadcastMinutes] = useState("1440");
  const [kind, setKind] = useState<DropKind>("coins");
  const [amount, setAmount] = useState("1000");
  const [itemId, setItemId] = useState("");
  const [cueId, setCueId] = useState<string>(FRAGMENT_CUE_IDS[0]);
  const [phraseId, setPhraseId] = useState("");
  const [unlimited, setUnlimited] = useState(true);
  const [quantity, setQuantity] = useState("50");
  const [dropMinutes, setDropMinutes] = useState("30");

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-notices"] });
    void queryClient.invalidateQueries({ queryKey: ["home-notices"] });
  };
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Algo deu errado. Tente de novo.");

  const sendBroadcast = useMutation({
    mutationFn: () => api.adminSendBroadcast({
      ...adminAuth(callerId),
      title: title.trim(),
      message: message.trim(),
      durationMinutes: Math.max(1, Math.min(10080, intOf(broadcastMinutes) || 60)),
    }),
    onSuccess: () => {
      toast("Aviso enviado — já está aparecendo para todos.");
      setTitle("");
      setMessage("");
      refresh();
    },
    onError: fail,
  });
  const endBroadcast = useMutation({
    mutationFn: (broadcastId: number) => api.adminEndBroadcast({ ...adminAuth(callerId), broadcastId }),
    onSuccess: () => { toast("Aviso encerrado — sumiu da tela de todos."); refresh(); },
    onError: fail,
  });
  const createDrop = useMutation({
    mutationFn: () => api.adminCreateChestDrop({
      ...adminAuth(callerId),
      rewardKind: kind,
      rewardAmount: Math.max(0, intOf(amount)),
      rewardItemId: kind === "item" ? itemId : kind === "fragment" ? cueId : kind === "phrase" ? phraseId : "",
      totalQuantity: unlimited ? 0 : Math.max(1, intOf(quantity) || 1),
      durationMinutes: Math.max(1, Math.min(10080, intOf(dropMinutes) || 30)),
    }),
    onSuccess: () => {
      toast("Baú drop no ar — já está flutuando na home dos jogadores.");
      refresh();
    },
    onError: fail,
  });
  const endDrop = useMutation({
    mutationFn: (dropId: number) => api.adminEndChestDrop({ ...adminAuth(callerId), dropId }),
    onSuccess: () => { toast("Baú drop encerrado — sumiu da tela de todos."); refresh(); },
    onError: fail,
  });

  const now = noticesQ.data?.serverNow ?? Date.now();
  const statusOf = (expiresAt: number, endedAt: number) =>
    endedAt !== 0 ? "Encerrado" : expiresAt > now ? "No ar" : "Expirado";
  const untilLabel = (expiresAt: number) =>
    new Date(expiresAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const dropPrizeLabel = (d: NoticesData["drops"][number]) => {
    switch (d.rewardKind) {
      case "coins": return `${fmt(d.rewardAmount)} moedas`;
      case "gems": return `${fmt(d.rewardAmount)} diamantes`;
      case "item": return itemById(d.rewardItemId).name;
      case "fragment": return `${fmt(d.rewardAmount)} fragmentos — ${itemById(d.rewardItemId).name}`;
      case "vip-days": return `${fmt(d.rewardAmount)} dia(s) de VIP GG`;
      case "phrase": return `Frase: “${phrases.find((ph) => ph.id === d.rewardItemId)?.text ?? d.rewardItemId}”`;
      case "chest": return `${fmt(d.rewardAmount)} Baú GG guardado`;
    }
  };
  const durationChips = (value: string, set: (v: string) => void) => (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {DURATION_PRESETS.map((p) => (
        <button
          key={p.minutes}
          type="button"
          onClick={() => set(String(p.minutes))}
          aria-pressed={intOf(value) === p.minutes}
          className={intOf(value) === p.minutes
            ? "gg-btn-primary px-2.5 py-1.5 text-xs whitespace-nowrap"
            : "gg-btn-ghost px-2.5 py-1.5 text-xs whitespace-nowrap"}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
  const amountLabel = kind === "coins" ? "Moedas por baú"
    : kind === "gems" ? "Diamantes por baú"
    : kind === "fragment" ? "Fragmentos por baú"
    : kind === "vip-days" ? "Dias de VIP por baú"
    : "Baús GG guardados por resgate";

  return (
    <div className="space-y-3">
      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black text-[var(--gold)]">
          <Megaphone size={18} aria-hidden /> Painel de aviso para todos
        </p>
        <p className="mt-1.5 text-sm leading-relaxed font-semibold text-[var(--dim)]">
          Escreva o título e a mensagem, escolha quanto tempo fica no ar e envie: aparece para quem está online e para quem entrar depois, até expirar ou você encerrar. Quem fechar não vê de novo.
        </p>
        <div className="mt-3 space-y-2">
          <label className="block">
            <span className={labelCls}>Título do aviso</span>
            <input className={inputCls} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Evento hoje às 20h!" />
          </label>
          <label className="block">
            <span className={labelCls}>Mensagem</span>
            <textarea className={inputCls} value={message} maxLength={600} rows={3} onChange={(e) => setMessage(e.target.value)} placeholder="Ex.: Hoje tem torneio valendo prêmio especial. Entra lá e boa sorte!" />
          </label>
          <div>
            <NumField label="Tempo no ar (minutos)" value={broadcastMinutes} onChange={setBroadcastMinutes} min={1} max={10080} />
            {durationChips(broadcastMinutes, setBroadcastMinutes)}
          </div>
          <button
            type="button"
            className="gg-btn-gold w-full py-3 disabled:opacity-45"
            disabled={sendBroadcast.isPending || !title.trim() || !message.trim()}
            onClick={() => sendBroadcast.mutate()}
          >
            {sendBroadcast.isPending ? "Enviando…" : "Enviar aviso para todos"}
          </button>
        </div>
        {(noticesQ.data?.broadcasts.length ?? 0) > 0 && (
          <ul className="mt-3 space-y-2">
            {noticesQ.data!.broadcasts.map((b) => {
              const status = statusOf(b.expiresAt, b.endedAt);
              return (
                <li key={b.id} className="rounded-xl border border-[var(--border)] bg-black/30 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 flex-1 font-black break-words">{b.title}</p>
                    <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase ${status === "No ar" ? "bg-green-500/25 text-green-300" : "bg-black/40 text-[var(--dim)]"}`}>{status}</span>
                  </div>
                  <p className="mt-0.5 text-sm font-semibold break-words text-[var(--dim)]">{b.message}</p>
                  <p className="mt-1 text-xs font-bold text-[var(--dim)]">
                    {status === "No ar" ? `No ar até ${untilLabel(b.expiresAt)}` : `Prazo era ${untilLabel(b.expiresAt)}`}
                    {" · "}{fmt(b.dismissedCount)} jogador(es) já fecharam
                  </p>
                  {status === "No ar" && (
                    <button type="button" className="mt-2 rounded-xl border border-red-400/50 bg-red-500/15 px-3 py-2 text-sm font-black text-red-200 disabled:opacity-45" disabled={endBroadcast.isPending} onClick={() => endBroadcast.mutate(b.id)}>
                      Encerrar aviso agora
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black text-[var(--gold)]">
          <Gift size={18} aria-hidden /> Baú drop flutuante
        </p>
        <p className="mt-1.5 text-sm leading-relaxed font-semibold text-[var(--dim)]">
          Monte o prêmio e solte: um baú pequeno e bonito fica flutuando na home dos jogadores pelo tempo que você colocar, com contagem regressiva. A pessoa toca, abre, pega o prêmio e o baú some para ela. Um resgate por jogador — quem está em partida vê ao voltar ao lobby.
        </p>
        <div className="mt-3 space-y-2">
          <label className="block">
            <span className={labelCls}>Prêmio do baú</span>
            <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as DropKind)}>
              {(Object.keys(DROP_KIND_LABELS) as DropKind[]).map((k) => (
                <option key={k} value={k}>{DROP_KIND_LABELS[k]}</option>
              ))}
            </select>
          </label>
          {kind === "item" && (
            <label className="block">
              <span className={labelCls}>Item do catálogo</span>
              <select className={inputCls} value={itemId} onChange={(e) => setItemId(e.target.value)}>
                <option value="">Escolha o item…</option>
                {dropItems.map((i) => (
                  <option key={i.id} value={i.id}>{i.name}</option>
                ))}
              </select>
              <span className="mt-1 block text-xs font-semibold text-[var(--dim)]">Fotos travadas/exclusivas e tacos de fragmentos não entram (têm desbloqueio próprio). Item repetido vira moedas/diamantes para quem já tem.</span>
            </label>
          )}
          {kind === "fragment" && (
            <label className="block">
              <span className={labelCls}>Fragmentos de qual taco</span>
              <select className={inputCls} value={cueId} onChange={(e) => setCueId(e.target.value)}>
                {FRAGMENT_CUE_IDS.map((id) => (
                  <option key={id} value={id}>{itemById(id).name}</option>
                ))}
              </select>
            </label>
          )}
          {kind === "phrase" && (
            <label className="block">
              <span className={labelCls}>Frase rápida</span>
              <select className={inputCls} value={phraseId} onChange={(e) => setPhraseId(e.target.value)}>
                <option value="">Escolha a frase…</option>
                {phrases.map((ph) => (
                  <option key={ph.id} value={ph.id}>{ph.text}</option>
                ))}
              </select>
            </label>
          )}
          {kind !== "item" && kind !== "phrase" && (
            <NumField label={amountLabel} value={amount} onChange={setAmount} min={1} />
          )}
          <label className="flex items-center gap-2.5 font-black">
            <input type="checkbox" className="h-5 w-5 accent-green-500" checked={unlimited} onChange={(e) => setUnlimited(e.target.checked)} />
            Baús ilimitados (todo mundo pode pegar)
          </label>
          {!unlimited && (
            <NumField label="Quantidade total de baús" value={quantity} onChange={setQuantity} min={1} />
          )}
          <div>
            <NumField label="Tempo no ar (minutos)" value={dropMinutes} onChange={setDropMinutes} min={1} max={10080} />
            {durationChips(dropMinutes, setDropMinutes)}
          </div>
          <button
            type="button"
            className="gg-btn-gold w-full py-3 disabled:opacity-45"
            disabled={createDrop.isPending || (kind === "item" && !itemId) || (kind === "phrase" && !phraseId) || (kind !== "item" && kind !== "phrase" && intOf(amount) < 1)}
            onClick={() => createDrop.mutate()}
          >
            {createDrop.isPending ? "Soltando…" : "Soltar baú drop agora"}
          </button>
        </div>
        {(noticesQ.data?.drops.length ?? 0) > 0 && (
          <ul className="mt-3 space-y-2">
            {noticesQ.data!.drops.map((d) => {
              const status = statusOf(d.expiresAt, d.endedAt);
              const soldOut = d.totalQuantity > 0 && d.claimedCount >= d.totalQuantity;
              return (
                <li key={d.id} className="rounded-xl border border-[var(--border)] bg-black/30 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 flex-1 font-black break-words">{dropPrizeLabel(d)}</p>
                    <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase ${status === "No ar" && !soldOut ? "bg-green-500/25 text-green-300" : "bg-black/40 text-[var(--dim)]"}`}>
                      {soldOut && status === "No ar" ? "Esgotado" : status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-bold text-[var(--dim)]">
                    {fmt(d.claimedCount)} resgate(s)
                    {d.totalQuantity > 0 ? ` de ${fmt(d.totalQuantity)} baús` : " · ilimitado"}
                    {" · "}{status === "No ar" ? `no ar até ${untilLabel(d.expiresAt)}` : `prazo era ${untilLabel(d.expiresAt)}`}
                  </p>
                  {status === "No ar" && !soldOut && (
                    <button type="button" className="mt-2 rounded-xl border border-red-400/50 bg-red-500/15 px-3 py-2 text-sm font-black text-red-200 disabled:opacity-45" disabled={endDrop.isPending} onClick={() => endDrop.mutate(d.id)}>
                      Encerrar baú agora
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {noticesQ.isError && (
          <p className="mt-2 text-sm font-bold text-red-300">Não foi possível carregar avisos e drops.</p>
        )}
      </div>
    </div>
  );
}

function FragmentsTab({ toast, callerId }: { toast: (m: string) => void; callerId: number }) {
  const queryClient = useQueryClient();
  const configQ = useQuery({ queryKey: ["admin-fragments"], queryFn: () => api.adminGetFragments({ ...adminAuth(callerId) }) });
  const [draft, setDraft] = useState<FragmentsConfigData | null>(null);
  const config = draft ?? configQ.data ?? null;
  const save = useMutation({
    mutationFn: async () => api.adminUpdateFragments({ ...adminAuth(callerId), config: config! }),
    onSuccess: () => {
      toast("Fragmentos salvos — metas, drop e missões já estão valendo.");
      setDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-fragments"] });
      void queryClient.invalidateQueries({ queryKey: ["fragments"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao salvar os fragmentos."),
  });
  if (!config) {
    return (
      <div className="gg-panel p-4">
        <p className="font-black">Fragmentos de Tacos</p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">{configQ.isError ? "Não foi possível carregar a configuração." : "Carregando a configuração…"}</p>
      </div>
    );
  }
  const setCue = (i: number, patch: Partial<FragmentsConfigData["cues"][number]>) =>
    setDraft({ ...config, cues: config.cues.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const setDrop = (patch: Partial<FragmentsConfigData["onlineDrop"]>) =>
    setDraft({ ...config, onlineDrop: { ...config.onlineDrop, ...patch } });
  const setMission = (patch: Partial<FragmentsConfigData["mission"]>) =>
    setDraft({ ...config, mission: { ...config.mission, ...patch } });
  const toggleCueId = (list: string[], cueId: string, checked: boolean) =>
    (checked ? [...list, cueId] : list.filter((id) => id !== cueId)) as FragmentsConfigData["onlineDrop"]["cueIds"];
  const cueCheckboxes = (list: string[], onChange: (next: FragmentsConfigData["onlineDrop"]["cueIds"]) => void, label: string) => (
    <fieldset className="mt-2 rounded-xl border border-[var(--border)] bg-black/25 p-3">
      <legend className="px-1 text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">{label}</legend>
      <div className="grid grid-cols-1 gap-1.5 min-[560px]:grid-cols-3">
        {FRAGMENT_CUE_IDS.map((cueId) => (
          <label key={cueId} className="flex min-w-0 items-center gap-2 rounded-lg bg-black/30 px-2.5 py-2 text-[13px] font-bold">
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-purple-500" checked={list.includes(cueId)} onChange={(e) => onChange(toggleCueId(list, cueId, e.target.checked))} />
            <span className="min-w-0 break-words">{itemById(cueId).name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
  return (
    <div className="space-y-3">
      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black text-[var(--gold)]"><Puzzle size={18} aria-hidden /> Fragmentos de Tacos — metas e conversão</p>
        <p className="mt-1.5 text-sm leading-relaxed font-semibold text-[var(--dim)]">
          Cada taco exclusivo é forjado com fragmentos. “Participa” liga/desliga o taco nas fontes (roleta, drop online, baú e missões). Fragmento de taco já possuído vira moedas pelo valor de conversão. Valores exatos, sem K/M/B.
        </p>
        <div className="mt-3 space-y-2">
          {config.cues.map((cue, i) => {
            const item = itemById(cue.cueId);
            return (
              <div key={cue.cueId} className="rounded-xl border border-[var(--border)] bg-black/30 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="min-w-0 flex-1 font-black break-words">{item.name}</p>
                  <span className="rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase" style={{ color: RARITY_COLORS[item.rarity], border: `1px solid ${RARITY_COLORS[item.rarity]}` }}>{RARITY_LABELS[item.rarity]}</span>
                  <label className="flex items-center gap-2 text-sm font-black">
                    <input type="checkbox" className="h-5 w-5 accent-green-500" checked={cue.active} onChange={(e) => setCue(i, { active: e.target.checked })} />
                    Participa
                  </label>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <NumField label="Fragmentos para forjar" value={String(cue.required)} onChange={(v) => setCue(i, { required: Math.max(1, intOf(v)) })} min={1} />
                  <NumField label="Repetido vira (moedas/fragmento)" value={String(cue.dupCoins)} onChange={(v) => setCue(i, { dupCoins: Math.max(0, intOf(v)) })} min={0} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="gg-panel p-4">
        <p className="font-black text-sky-200">Drop ao vencer online</p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">Só vitória online contra jogador real. Contra a IA não dropa. O jogador nunca vê a chance %.</p>
        <label className="mt-3 flex items-center gap-2.5 font-black">
          <input type="checkbox" className="h-5 w-5 accent-green-500" checked={config.onlineDrop.enabled} onChange={(e) => setDrop({ enabled: e.target.checked })} />
          Drop online ligado
        </label>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <NumField label="Chance % ao vencer" value={String(config.onlineDrop.chancePct)} onChange={(v) => setDrop({ chancePct: Math.max(0, Math.min(100, Number(v) || 0)) })} min={0} max={100} />
          <NumField label="Quantidade mínima" value={String(config.onlineDrop.min)} onChange={(v) => setDrop({ min: Math.max(1, intOf(v)) })} min={1} />
          <NumField label="Quantidade máxima" value={String(config.onlineDrop.max)} onChange={(v) => setDrop({ max: Math.max(1, intOf(v)) })} min={1} />
        </div>
        {cueCheckboxes(config.onlineDrop.cueIds, (cueIds) => setDrop({ cueIds }), "Tacos que podem cair no drop online")}
      </div>

      <div className="gg-panel p-4">
        <p className="font-black text-green-300">Fragmento ao coletar missão</p>
        <p className="mt-1 text-sm font-semibold text-[var(--dim)]">Vale para missões diárias/semanais ao coletar. Missões de evento têm campo próprio na aba Evento; o Baú GG é editado em Premium e a Roleta na aba Roleta.</p>
        <label className="mt-3 flex items-center gap-2.5 font-black">
          <input type="checkbox" className="h-5 w-5 accent-green-500" checked={config.mission.enabled} onChange={(e) => setMission({ enabled: e.target.checked })} />
          Fragmento de missão ligado
        </label>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <NumField label="Fragmentos por missão coletada" value={String(config.mission.amount)} onChange={(v) => setMission({ amount: Math.max(1, intOf(v)) })} min={1} />
        </div>
        {cueCheckboxes(config.mission.cueIds, (cueIds) => setMission({ cueIds }), "Tacos que podem cair nas missões")}
      </div>

      <button type="button" className="gg-btn-primary w-full py-3 disabled:opacity-45" disabled={save.isPending || !draft} onClick={() => save.mutate()}>
        {save.isPending ? "Salvando…" : "Salvar Fragmentos"}
      </button>
    </div>
  );
}

type RoulettePrizeRow = ApiResponse<typeof api, "adminGetRoulette">["prizes"][number];

function RouletteTab({ toast, callerId }: { toast: (m: string) => void; callerId: number }) {
  const queryClient = useQueryClient();
  const configQ = useQuery({ queryKey: ["admin-roulette"], queryFn: () => api.adminGetRoulette({ ...adminAuth(callerId) }) });
  // Unity Ads (Versão 2.43): só leitura nesta aba — os IDs são
  // editados na aba Recarga; aqui o dono confere que a segunda rede
  // está com os IDs certos para o anúncio da roleta.
  const unityQ = useQuery({ queryKey: ["admin-settings"], queryFn: () => api.adminGetSettings({ ...adminAuth(callerId) }) });
  const unityGameId = unityQ.data?.unityGameId ?? "800494368";
  const unityPlacementId = unityQ.data?.unityPlacementId ?? "BP_Rewarded_Android";
  const [prizes, setPrizes] = useState<RoulettePrizeRow[] | null>(null);
  const [adLink, setAdLink] = useState<string | null>(null);
  const [admobAppId, setAdmobAppId] = useState<string | null>(null);
  const [admobUnitId, setAdmobUnitId] = useState<string | null>(null);
  const [admobName, setAdmobName] = useState<string | null>(null);
  const rows = prizes ?? configQ.data?.prizes ?? [];
  const link = adLink ?? configQ.data?.adLink ?? "";
  const appId = admobAppId ?? configQ.data?.admobAppId ?? "ca-app-pub-6698872499975353~9549878804";
  const unitId = admobUnitId ?? configQ.data?.admobRewardedUnitId ?? "ca-app-pub-6698872499975353/5942193320";
  const unitName = admobName ?? configQ.data?.admobRewardedName ?? "Roleta Premiada";
  const totalChance = rows.reduce((s, p) => s + (Number.isFinite(p.chance) ? p.chance : 0), 0);

  const update = (i: number, patch: Partial<RoulettePrizeRow>) =>
    setPrizes(rows.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const remove = (i: number) => setPrizes(rows.filter((_, j) => j !== i));
  const add = () => {
    let n = rows.length + 1;
    let id = `premio-${n}`;
    while (rows.some((p) => p.id === id)) {
      n += 1;
      id = `premio-${n}`;
    }
    setPrizes([...rows, { id, kind: "coins", amount: 100, chance: 5, color: "#7c3aed" }]);
  };
  const addFragment = () => {
    let n = rows.length + 1;
    let id = `fragmento-${n}`;
    while (rows.some((p) => p.id === id)) {
      n += 1;
      id = `fragmento-${n}`;
    }
    setPrizes([...rows, { id, kind: "fragment", amount: 1, chance: 5, color: "#a855f7", cueIds: [...FRAGMENT_CUE_IDS] }]);
  };

  const save = useMutation({
    mutationFn: async () =>
      api.adminUpdateRoulette({
        ...adminAuth(callerId),
        prizes: rows,
        adLink: link,
        admobAppId: appId.trim(),
        admobRewardedUnitId: unitId.trim(),
        admobRewardedName: unitName.trim(),
      }),
    onSuccess: () => {
      toast("Roleta salva — prêmios, chances e AdMob já estão valendo.");
      setPrizes(null);
      setAdLink(null);
      setAdmobAppId(null);
      setAdmobUnitId(null);
      setAdmobName(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-roulette"] });
      void queryClient.invalidateQueries({ queryKey: ["roulette"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Erro ao salvar a roleta."),
  });

  if (configQ.isPending) return <p className="mt-4 text-sm font-bold text-[var(--dim)]">Carregando a roleta…</p>;
  if (!configQ.data) return <p className="mt-4 text-sm font-bold text-[var(--dim)]">Não foi possível carregar a roleta.</p>;

  return (
    <div className="mt-3 space-y-3">
      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black text-[var(--gold)]">
          <Gift size={18} aria-hidden /> Roleta de Prêmios — prêmios e chances
        </p>
        <p className="mt-1.5 text-sm leading-relaxed font-semibold text-[var(--dim)]">
          Cada linha é um pedaço da roleta: o que paga (moedas, diamantes ou fragmentos de taco), quanto paga e a chance
          percentual de sair. O sorteio é feito no servidor com essas chances — se a soma passar ou
          faltar de 100%, as proporções são mantidas. As regras de rodadas são fixas: 1 grátis por
          dia, 1 a cada 1h de jogo e 2 por anúncio assistido, com no máximo 15 anúncios por conta a
          cada 12h.
        </p>
        <p className="mt-2 text-sm font-black">
          Soma das chances:{" "}
          <span className={totalChance === 100 ? "text-green-400" : "text-[var(--gold)]"}>
            {totalChance}%{totalChance === 100 ? " — perfeita" : " (o sorteio usa as proporções)"}
          </span>
        </p>
      </div>

      {rows.map((p, i) => {
        const share = totalChance > 0 ? Math.round((p.chance / totalChance) * 1000) / 10 : 0;
        return (
          <div key={p.id} className="gg-panel gg-kpi p-3">
            <div className="flex items-center gap-2">
              <span className="h-6 w-6 shrink-0 rounded-full border border-white/30" style={{ background: p.color }} aria-hidden />
              <p className="min-w-0 flex-1 truncate text-sm font-black">
                {p.kind === "coins" ? `${p.amount} ${p.amount === 1 ? "moeda" : "moedas"}` : p.kind === "fragment" ? `${p.amount} ${p.amount === 1 ? "fragmento de taco" : "fragmentos de taco"}` : `${p.amount} ${p.amount === 1 ? "diamante" : "diamantes"}`}
                <span className="ml-2 text-xs font-bold text-[var(--dim)]">chance real ≈ {share}%</span>
              </p>
              <button
                type="button"
                className="gg-btn-ghost flex shrink-0 items-center gap-1 px-2 py-1.5 text-[11px] text-red-300"
                onClick={() => remove(i)}
                disabled={rows.length <= 2}
                aria-label={`Remover o prêmio ${p.id}`}
              >
                <Trash2 size={13} aria-hidden /> Remover
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="block">
                <span className={labelCls}>Tipo do prêmio</span>
                <select
                  className={inputCls}
                  value={p.kind}
                  onChange={(e) => {
                    const kind = e.target.value as RoulettePrizeRow["kind"];
                    update(i, kind === "fragment" ? { kind, cueIds: p.cueIds?.length ? p.cueIds : [...FRAGMENT_CUE_IDS] } : { kind });
                  }}
                  aria-label={`Tipo do prêmio ${i + 1}`}
                >
                  <option value="coins">Moedas</option>
                  <option value="gems">Diamantes</option>
                  <option value="fragment">Fragmentos de taco</option>
                </select>
              </label>
              <label className="block">
                <span className={labelCls}>Quantidade</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1000000}
                  className={inputCls}
                  value={p.amount}
                  onChange={(e) => update(i, { amount: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                  aria-label={`Quantidade do prêmio ${i + 1}`}
                />
              </label>
              <label className="block">
                <span className={labelCls}>Chance (%)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={100}
                  step="0.5"
                  className={inputCls}
                  value={p.chance}
                  onChange={(e) => update(i, { chance: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                  aria-label={`Chance percentual do prêmio ${i + 1}`}
                />
              </label>
              <label className="block">
                <span className={labelCls}>Cor da fatia</span>
                <span className="flex items-center gap-2">
                  <input
                    type="color"
                    className="h-9 w-11 shrink-0 cursor-pointer rounded-lg border border-[var(--border)] bg-black/30 p-0.5"
                    value={/^#[0-9a-fA-F]{6}$/.test(p.color) ? p.color : "#7c3aed"}
                    onChange={(e) => update(i, { color: e.target.value })}
                    aria-label={`Cor do prêmio ${i + 1}`}
                  />
                  <input
                    type="text"
                    className={inputCls}
                    value={p.color}
                    onChange={(e) => update(i, { color: e.target.value })}
                    aria-label={`Cor hexadecimal do prêmio ${i + 1}`}
                  />
                </span>
              </label>
            </div>
            {p.kind === "fragment" && (
              <fieldset className="mt-3 rounded-xl border border-[rgba(168,85,247,0.5)] bg-[rgba(124,58,237,0.12)] p-3">
                <legend className="px-1 text-[11px] font-black tracking-wide text-purple-200 uppercase">Quais tacos podem cair neste prêmio</legend>
                <div className="grid grid-cols-1 gap-1.5 min-[520px]:grid-cols-3">
                  {FRAGMENT_CUE_IDS.map((cueId) => {
                    const checked = (p.cueIds ?? []).includes(cueId);
                    return (
                      <label key={cueId} className="flex min-w-0 items-center gap-2 rounded-lg bg-black/30 px-2.5 py-2 text-[13px] font-bold">
                        <input
                          type="checkbox"
                          className="h-5 w-5 shrink-0 accent-purple-500"
                          checked={checked}
                          onChange={(e) => {
                            const current = p.cueIds ?? [];
                            update(i, { cueIds: e.target.checked ? [...current, cueId] : current.filter((id) => id !== cueId) });
                          }}
                        />
                        <span className="min-w-0 break-words">{itemById(cueId).name}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11px] font-semibold text-[var(--dim)]">O jogador vê o segmento FRAGMENTO na roleta, mas nunca a chance %. O taco é sorteado no servidor entre os marcados e ativos.</p>
              </fieldset>
            )}
          </div>
        );
      })}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          className="gg-btn-ghost flex w-full items-center justify-center gap-1.5 px-3 py-2.5 text-sm"
          onClick={add}
          disabled={rows.length >= 12}
        >
          <Plus size={16} aria-hidden /> Adicionar prêmio (máx. 12)
        </button>
        <button
          type="button"
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[rgba(168,85,247,0.65)] bg-[rgba(124,58,237,0.22)] px-3 py-2.5 text-sm font-black text-purple-100 disabled:opacity-45"
          onClick={addFragment}
          disabled={rows.length >= 12}
        >
          <Puzzle size={16} aria-hidden /> Adicionar prêmio de fragmento
        </button>
      </div>

      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black text-[var(--gold)]">
          <Clapperboard size={18} aria-hidden /> AdMob — Premiado “Roleta Premiada” (ligado)
        </p>
        <p className="mt-1.5 text-sm leading-relaxed font-semibold text-[var(--dim)]">
          IDs reais do Google AdMob do GG Bilhar. O ID do app vai também no AndroidManifest.xml do
          APK (meta-data <span className="font-mono text-xs">com.google.android.gms.ads.APPLICATION_ID</span>) —
          é o mesmo arquivo para o APK de teste e para a publicação na Play Store. O ID do bloco é o que o
          jogo usa para carregar o anúncio premiado da roleta. Prêmio do bloco: 2 rodadas por anúncio
          assistido até o fim (igual ao crédito do servidor), com limite de 15 anúncios a cada 12h por conta.
        </p>
        <label className="mt-3 block">
          <span className={labelCls}>ID do app AdMob (ca-app-pub-…~…)</span>
          <input
            type="text"
            className={inputCls}
            value={appId}
            onChange={(e) => setAdmobAppId(e.target.value)}
            placeholder="ca-app-pub-6698872499975353~9549878804"
            aria-label="ID do app AdMob"
          />
        </label>
        <label className="mt-2 block">
          <span className={labelCls}>Nome do bloco de anúncios</span>
          <input
            {...FIELDS.adminUpdateRoulette.admobRewardedName}
            type="text"
            className={inputCls}
            value={unitName}
            onChange={(e) => setAdmobName(e.target.value)}
            placeholder="Roleta Premiada"
            aria-label="Nome do bloco de anúncios AdMob"
          />
        </label>
        <label className="mt-2 block">
          <span className={labelCls}>ID do bloco Premiado (ca-app-pub-…/…)</span>
          <input
            type="text"
            className={inputCls}
            value={unitId}
            onChange={(e) => setAdmobUnitId(e.target.value)}
            placeholder="ca-app-pub-6698872499975353/5942193320"
            aria-label="ID do bloco de anúncios Premiado do AdMob"
          />
        </label>
        <p className="mt-2 text-xs leading-relaxed font-semibold text-[var(--dim)]">
          Conferência: App <span className="font-mono break-all">ca-app-pub-6698872499975353~9549878804</span> •
          Bloco <span className="font-mono break-all">ca-app-pub-6698872499975353/5942193320</span>. Se trocar de bloco no
          AdMob, atualize aqui e no manifesto do APK antes de gerar a próxima versão.
        </p>
        <p className="mt-2 text-xs leading-relaxed font-semibold text-[var(--dim)]">
          Unity Ads (segunda rede, reserva do AdMob no aplicativo): Game ID{" "}
          <span className="font-mono break-all">{unityGameId}</span> • Placement{" "}
          <span className="font-mono break-all">{unityPlacementId}</span> — para editar, vá na aba Recarga →
          Unity Ads.
        </p>
      </div>

      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black text-[var(--gold)]">
          <Clapperboard size={18} aria-hidden /> Link dos anúncios da roleta
        </p>
        <p className="mt-1.5 text-sm leading-relaxed font-semibold text-[var(--dim)]">
          A página do anunciante que abre quando o jogador toca em "Assistir" na roleta. Deixe vazio
          para usar o link de anúncios da Recarga (Assistir e Ganhar) — e vazio nos dois lugares
          mantém os anúncios simulados dentro do jogo.
        </p>
        <label className="mt-2 block">
          <span className={labelCls}>Link dos anúncios da roleta (https://…)</span>
          <input
            {...FIELDS.adminUpdateRoulette.adLink}
            type="url"
            className={inputCls}
            value={link}
            onChange={(e) => setAdLink(e.target.value)}
            placeholder="https://…"
            aria-label="Link dos anúncios da roleta"
          />
        </label>
      </div>

      <button
        type="button"
        className="gg-btn-gold flex w-full items-center justify-center gap-1.5 px-3 py-2.5 text-sm"
        onClick={() => save.mutate()}
        disabled={save.isPending || rows.length < 2}
      >
        <Save size={16} aria-hidden /> Salvar roleta
      </button>
    </div>
  );
}

// ------------------------------------------------------------ antixit tab --
// GG AntiXit V2 (V1 na Versão 2.19; V2 na Versão 2.21): the game's own
// server-side anti-cheat. The protections run in the server actions
// (prices, balances and progress are always validated server-side;
// AntiXit adds the atomic rate-limit reservation, the pure validation
// rules, one-payment-per-tournament-stage and a champion check) and
// every blocked attempt lands in this log with its risk score.
const ANTIXIT_KIND_LABELS: Record<string, string> = {
  partida_rapida_ou_concorrente: "Partida rápida demais ou registro concorrente",
  partida_rapida_demais: "Partida registrada rápida demais",
  bolas_impossiveis: "Bolas impossíveis para o modo",
  tacada_invalida: "Tacada com parâmetros impossíveis para o motor",
  bonus_torneio_invalido: "Bônus de torneio inválido",
  anuncio_rapido_demais: "Anúncio registrado rápido demais",
  diario_repetido: "Recompensa diária repetida",
  campeao_sem_final: "Campeão sem vencer a final",
  chave_torneio_invalida: "Chave de torneio fora do formato",
  roleta_diaria_repetida: "Rodada grátis da roleta repetida no mesmo dia",
  roleta_anuncio_rapido: "Anúncio da roleta registrado rápido demais",
  roleta_giro_rapido: "Giro da roleta rápido demais",
};

function AntiXitTab({ callerId, isOwner }: { callerId: number; isOwner: boolean }) {
  const eventsQ = useQuery({ queryKey: ["admin-security"], queryFn: () => api.adminSecurityEvents({ ...adminAuth(callerId) }) });
  const events = eventsQ.data?.events ?? [];
  // Invasion simulation battery (Versão 2.22): synthetic cheat payloads
  // judged by the same pure AntiXit rules the live guards call. The
  // action is read-only — running it never touches real data.
  const sim = useMutation({
    mutationFn: async () => api.adminAntiXitSimulations({ ...adminAuth(callerId) }),
  });
  return (
    <div className="mt-3 space-y-3">
      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black text-[var(--gold)]">
          <Shield size={18} aria-hidden /> GG AntiXit V2 — ativo
        </p>
        <p className="mt-1.5 text-sm leading-relaxed font-semibold text-[var(--dim)]">
          Proteção própria do GG Bilhar, rodando no servidor: preços e saldos são sempre conferidos no
          servidor, o intervalo mínimo entre partidas agora é reservado de forma atômica no banco
          (dois registros simultâneos nunca passam juntos), as regras puras da V2 conferem bolas por
          modo e parâmetros, anúncios têm intervalo mínimo, o bônus de cada fase do torneio só é pago
          uma vez e o título de campeão exige a vitória na final gravada no chaveamento. Desde a
          Versão 2.22, cada partida registrada traz a telemetria das tacadas do jogador e os
          parâmetros de cada tacada são julgados pela regra evaluateShot: força, ângulo ou efeito
          impossíveis para o motor viram o alerta "Tacada com parâmetros impossíveis" abaixo. Toda
          tentativa bloqueada aparece no registro, com a pontuação de risco dos sinais —
          a pontuação só marca para revisão, nunca bane sozinha.
        </p>
        <p className="mt-2 text-sm font-black">
          Tentativas bloqueadas até agora: <span className="text-[var(--gold)]">{eventsQ.data?.total ?? 0}</span>
        </p>
      </div>

      {isOwner && (
      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black text-[var(--gold)]">
          <Play size={17} aria-hidden /> Simulações de invasão
        </p>
        <p className="mt-1.5 text-sm leading-relaxed font-semibold text-[var(--dim)]">
          Roda uma bateria de ataques sintéticos — bolas impossíveis, força e efeito fora do motor,
          registros rápidos demais, sinais de fraude combinados — contra as regras do AntiXit e mostra
          o veredito de cada um, com dois controles honestos que precisam passar. É só leitura: nada é
          registrado, pago ou bloqueado nos dados reais.
        </p>
        <button
          type="button"
          className="gg-btn-primary mt-3 flex items-center gap-2 px-4 py-2.5 text-sm"
          disabled={sim.isPending}
          onClick={() => sim.mutate()}
        >
          <Shield size={16} aria-hidden /> {sim.isPending ? "Rodando simulações…" : "Rodar simulações de invasão"}
        </button>
        {sim.isError && (
          <p className="mt-2 text-sm font-bold text-red-400">Não foi possível rodar as simulações. Tente de novo.</p>
        )}
        {sim.data && (
          <div className="mt-3">
            <p className="text-sm font-black">
              Resultado:{" "}
              <span className={sim.data.passed === sim.data.total ? "text-green-400" : "text-red-400"}>
                {sim.data.passed}/{sim.data.total} comportamentos corretos
              </span>
            </p>
            <ul className="mt-2 space-y-1.5">
              {sim.data.results.map((r) => (
                <li key={r.name} className="flex items-start gap-2 text-sm">
                  {r.ok ? (
                    <Check size={15} className="mt-0.5 shrink-0 text-green-400" aria-hidden />
                  ) : (
                    <X size={15} className="mt-0.5 shrink-0 text-red-400" aria-hidden />
                  )}
                  <span>
                    <span className="font-bold">{r.name}</span>{" "}
                    <span className="font-semibold text-[var(--dim)]">
                      — esperado: {r.expected} · veredito: {r.blocked ? "bloqueado/marcado" : "liberado"} · {r.detail}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      )}
      {eventsQ.isPending && <p className="text-sm font-bold text-[var(--dim)]">Carregando registro de segurança…</p>}
      {!eventsQ.isPending && events.length === 0 && (
        <p className="gg-panel p-4 text-sm font-bold text-[var(--dim)]">
          Nenhuma tentativa bloqueada ainda. Se alguém tentar burlar a loja, as compras ou as partidas, o
          bloqueio aparece aqui.
        </p>
      )}
      <ul className="space-y-2">
        {events.map((e) => (
          <li key={e.id} className="gg-panel gg-kpi p-3">
            <p className="flex flex-wrap items-center gap-x-2 text-sm font-black">
              <Shield size={14} className="text-red-400" aria-hidden />
              {ANTIXIT_KIND_LABELS[e.kind] ?? e.kind}
              <span className="text-xs font-bold text-[var(--dim)]">
                {e.profileName} • {new Date(e.createdAt).toLocaleString("pt-BR")}
              </span>
            </p>
            <p className="mt-0.5 text-xs leading-relaxed font-semibold text-[var(--dim)]">{e.detail}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------- banco de dados --
// Versão 2.39: the owner's Supabase project is wired into the game — this
// tab shows the live status (project health checked with the publishable
// key on every open/test) and the real database mode read from the
// server. The connection string (DATABASE_URL) is a hosting environment
// variable: it is never typed, shown or stored here — only whether the
// environment carries it. The database is already live in Postgres mode
// (the server applies the migrations itself on boot), so there are no
// manual SQL steps left to show here.
function BancoTab({ callerId }: { callerId: number }) {
  const statusQ = useQuery({ queryKey: ["supabase-status"], queryFn: () => api.getSupabaseStatus({ ...adminAuth(callerId) }) });
  const s: SupabaseStatus | undefined = statusQ.data;

  const statusCard = (label: string, value: string, ok: boolean | null, hint?: string) => (
    <div className="gg-panel gg-kpi p-3">
      <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">{label}</p>
      <p className={`mt-1 flex items-center gap-1.5 text-sm font-black ${ok === null ? "" : ok ? "text-green-300" : "text-amber-300"}`}>
        <span className={`h-2 w-2 shrink-0 rounded-full ${ok === null ? "bg-[var(--dim)]" : ok ? "bg-green-400" : "bg-amber-400"}`} aria-hidden />
        {value}
      </p>
      {hint && <p className="mt-1 text-xs leading-relaxed font-semibold text-[var(--dim)]">{hint}</p>}
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="flex flex-1 items-center gap-2 text-base font-black">
          <Database size={18} className="text-[var(--gold)]" aria-hidden /> Banco de dados — Supabase
        </h2>
        <button
          type="button"
          className="gg-btn-ghost flex items-center gap-1.5 px-3 py-2 text-sm"
          onClick={() => void statusQ.refetch()}
          disabled={statusQ.isFetching}
        >
          <RefreshCw size={15} aria-hidden /> {statusQ.isFetching ? "Testando…" : "Testar conexão"}
        </button>
      </div>

      {statusQ.isPending && <p className="text-sm font-bold text-[var(--dim)]">Conferindo o projeto Supabase…</p>}
      {statusQ.isError && (
        <div className="gg-panel gg-kpi p-3">
          <p className="text-sm font-black text-red-300">Não foi possível conferir o status agora.</p>
          <p className="mt-1 text-xs leading-relaxed font-semibold text-[var(--dim)]">
            {statusQ.error instanceof Error ? statusQ.error.message : "Erro desconhecido."} Toque em "Testar
            conexão" para tentar de novo.
          </p>
        </div>
      )}

      {s && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {statusCard(
              "Modo do banco",
              s.mode === "supabase" ? "Supabase (Postgres)" : "Local / de teste",
              s.mode === "supabase",
              s.mode === "supabase"
                ? "A hospedagem já tem a DATABASE_URL e o servidor usa o Postgres do Supabase."
                : "O jogo segue no banco local até a hospedagem receber a DATABASE_URL — nada quebra e nenhum dado se perde.",
            )}
            {statusCard(
              "Projeto Supabase",
              s.authOk ? `No ar (HTTP ${s.authStatus})` : s.authStatus > 0 ? `Respondeu HTTP ${s.authStatus}` : "Sem resposta",
              s.authOk,
              "Checagem ao vivo do serviço de autenticação do projeto, com a chave publicável.",
            )}
            {statusCard(
              "API REST (PostgREST)",
              s.restReachable ? `Respondendo (HTTP ${s.restStatus})` : "Sem resposta",
              s.restReachable,
              "A raiz da API pede a chave secreta por design — responder já prova que a API está de pé. O jogo usa o Postgres direto.",
            )}
            {statusCard(
              "DATABASE_URL",
              s.databaseUrlConfigured ? "Configurada na hospedagem" : "Aguardando a hospedagem",
              s.databaseUrlConfigured,
              "A string de conexão (com a senha do banco) fica só nas variáveis da hospedagem — nunca no código e nunca aqui.",
            )}
          </div>

          <div className="gg-panel space-y-2 p-3">
            <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">Projeto configurado no jogo</p>
            <p className="text-xs font-bold text-[var(--dim)]">URL do projeto</p>
            <p className="-mt-1 font-mono text-sm break-all">{s.supabaseUrl}</p>
            <p className="text-xs font-bold text-[var(--dim)]">Chave publicável (publishable key)</p>
            <p className="-mt-1 font-mono text-sm break-all">{s.publishableKey}</p>
            <p className="flex items-start gap-1.5 text-xs leading-relaxed font-semibold text-[var(--dim)]">
              <Check size={14} className="mt-0.5 shrink-0 text-green-400" aria-hidden />
              A chave publicável é pública por design — ela só identifica o projeto e pode ficar no código
              do app. A senha do banco e a chave secreta (service role) nunca entram no código.
            </p>
          </div>

          <div className="gg-panel space-y-2 p-3">
            <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">Banco conectado</p>
            {s.mode === "supabase" ? (
              <>
                <p className="flex items-center gap-1.5 text-sm font-black text-green-300">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-green-400" aria-hidden />
                  Postgres conectado (Supabase)
                </p>
                <p className="text-xs leading-relaxed font-semibold text-[var(--dim)]">
                  O banco de verdade já está ligado: {s.postgresTables} tabelas no ar e o servidor
                  aplica as migrations sozinho a cada subida — não precisa de SQL manual nem de
                  passo na hospedagem. Conferido às {new Date(s.checkedAt).toLocaleTimeString("pt-BR")} de{" "}
                  {new Date(s.checkedAt).toLocaleDateString("pt-BR")}.
                </p>
              </>
            ) : (
              <>
                <p className="flex items-center gap-1.5 text-sm font-black text-amber-300">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-hidden />
                  Banco local / de teste
                </p>
                <p className="text-xs leading-relaxed font-semibold text-[var(--dim)]">
                  O jogo está no banco local neste servidor. No ao vivo o modo é Postgres (Supabase),
                  ligado sozinho pela hospedagem.
                </p>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// --------------------------------------------------------------- the screen --
// Troca do PIN de segurança do Painel Admin (Versão 2.47): pede o PIN
// atual e o novo (4–8 dígitos). O servidor valida o atual e guarda só
// o hash do novo — o PIN em texto claro nunca é salvo.
// ---------------------------------------------------------- tournaments tab --
// Torneios de evento (Versão 2.48): o dono cria o torneio como
// rascunho (fechado), edita tudo (nome, premiação, rank mínimo,
// convidados, data), libera com "Liberar torneio" (draft → open) e
// encerra quando precisar. O prêmio pode ser só moedas, só diamantes,
// só item ou a combinação — e só é pago na coroação do campeão, nunca
// por aqui. Torneio terminado (finished/cancelled) não é editável.
type AdminTournament = ApiResponse<typeof api, "adminListTournaments">["tournaments"][number];

const ADMIN_TOURNAMENT_STATUS: Record<string, string> = {
  draft: "Rascunho",
  open: "Inscrições abertas",
  active: "Em andamento",
  finished: "Encerrado",
  cancelled: "Encerrado",
};

function adminPrizeText(t: { prizeCoins: number; prizeGems: number; prizeItemId: string | null }): string {
  const parts: string[] = [];
  if (t.prizeCoins > 0) parts.push(`${fmt(t.prizeCoins)} moedas`);
  if (t.prizeGems > 0) parts.push(`${fmt(t.prizeGems)} diamantes`);
  if (t.prizeItemId) {
    const item = getShopItems().find((i) => i.id === t.prizeItemId);
    parts.push(item ? item.name : t.prizeItemId);
  }
  return parts.length > 0 ? parts.join(" + ") : "Sem prêmio configurado";
}

function TournamentsTab({ toast, callerId, isOwner }: { toast: (m: string) => void; callerId: number; isOwner: boolean }) {
  const queryClient = useQueryClient();
  const listQ = useQuery({
    queryKey: ["admin-tournaments"],
    queryFn: () => api.adminListTournaments({ ...adminAuth(callerId) }),
  });
  const playersQ = useQuery({
    queryKey: ["admin-profiles"],
    queryFn: () => api.adminListProfiles({ ...adminAuth(callerId) }),
  });
  const tournaments = listQ.data?.tournaments ?? [];
  const players = playersQ.data?.profiles ?? [];
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [prizeCoins, setPrizeCoins] = useState("5000");
  const [prizeGems, setPrizeGems] = useState("0");
  const [prizeItemId, setPrizeItemId] = useState("");
  const [minLevel, setMinLevel] = useState("");
  const [invitedIds, setInvitedIds] = useState<number[]>([]);
  const [eventDate, setEventDate] = useState("");
  const [inviteSearch, setInviteSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setPrizeCoins("5000");
    setPrizeGems("0");
    setPrizeItemId("");
    setMinLevel("");
    setInvitedIds([]);
    setEventDate("");
    setInviteSearch("");
  };
  const openCreate = () => {
    resetForm();
    setFormOpen(true);
  };
  const openEdit = (t: AdminTournament) => {
    setEditingId(t.id);
    setName(t.name);
    setPrizeCoins(String(t.prizeCoins));
    setPrizeGems(String(t.prizeGems));
    setPrizeItemId(t.prizeItemId ?? "");
    setMinLevel(t.minLevel !== null ? String(t.minLevel) : "");
    setInvitedIds([...t.invitedIds]);
    setEventDate(t.eventDate ?? "");
    setInviteSearch("");
    setFormOpen(true);
  };
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin-tournaments"] });

  const save = async () => {
    if (!name.trim()) {
      toast("Dê um nome ao torneio.");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        ...adminAuth(callerId),
        prizeCoins: Math.max(0, intOf(prizeCoins)),
        prizeGems: Math.max(0, intOf(prizeGems)),
        prizeItemId: prizeItemId || null,
        minLevel: minLevel.trim() ? Math.max(1, intOf(minLevel)) : null,
        invitedIds,
        eventDate: eventDate || null,
      };
      if (editingId === null) {
        await api.adminCreateTournament({ ...payload, name: name.trim() });
        toast(`Torneio criado como rascunho — libere quando quiser abrir as inscrições.`);
      } else {
        await api.adminUpdateTournament({ ...payload, tournamentId: editingId, name: name.trim() });
        toast("Torneio atualizado.");
      }
      setFormOpen(false);
      refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Não foi possível salvar o torneio.");
    } finally {
      setBusy(false);
    }
  };

  const release = async (t: AdminTournament) => {
    setBusyId(t.id);
    try {
      await api.adminReleaseTournament({ ...adminAuth(callerId), tournamentId: t.id });
      toast(`Torneio "${t.name}" liberado — inscrições abertas!`);
      refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Não foi possível liberar o torneio.");
    } finally {
      setBusyId(null);
    }
  };
  const setStatus = async (t: AdminTournament, status: "draft" | "cancelled") => {
    setBusyId(t.id);
    try {
      await api.adminUpdateTournament({ ...adminAuth(callerId), tournamentId: t.id, status });
      toast(status === "cancelled" ? `Torneio "${t.name}" encerrado.` : `Torneio "${t.name}" voltou a rascunho.`);
      refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Não foi possível mudar o status do torneio.");
    } finally {
      setBusyId(null);
    }
  };

  const toggleInvite = (id: number) =>
    setInvitedIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const invitedPlayers = players.filter((p) => invitedIds.includes(p.id));
  const inviteCandidates = players.filter(
    (p) =>
      !invitedIds.includes(p.id) &&
      (inviteSearch.trim() === "" || p.name.toLowerCase().includes(inviteSearch.trim().toLowerCase())),
  );
  const shopItems = getShopItems();
  const itemCategories = [...new Set(shopItems.map((i) => i.category))];
  const categoryLabel: Record<string, string> = {
    tacos: "Tacos",
    mesas: "Mesas",
    avatares: "Avatares",
    efeitos: "Efeitos",
    molduras: "Molduras",
    peles: "Skins",
    bolas: "Bolas",
  };

  if (listQ.isPending) return <p className="mt-4 text-sm font-bold text-[var(--dim)]">Carregando torneios…</p>;
  if (listQ.isError)
    return <p className="mt-4 text-sm font-bold text-red-300">Não foi possível carregar os torneios.</p>;

  return (
    <div className="mt-3 space-y-2">
      <div className="gg-panel p-4">
        <p className="text-sm leading-relaxed font-semibold text-[var(--dim)]">
          {isOwner
            ? "Torneios de evento com jogadores de verdade — sem bots. Crie como rascunho, libere para abrir as inscrições e o torneio começa sozinho quando as 8 vagas fecharem. A premiação só é paga na coroação do campeão."
            : "Você pode liberar ou fechar os torneios já criados pelo dono. Criar e editar premiação é só do dono."}
        </p>
        {isOwner && !formOpen && (
          <button type="button" className="gg-btn-gold mt-3 flex items-center gap-1.5 px-4 py-2.5 text-sm" onClick={openCreate}>
            <Plus size={16} aria-hidden /> Criar torneio
          </button>
        )}
      </div>

      {formOpen && (
        <div className="gg-panel space-y-3 p-4">
          <p className="font-black">{editingId === null ? "Novo torneio" : `Editar torneio #${editingId}`}</p>
          <label className="block">
            <span className={labelCls}>Nome do torneio</span>
            <input
              type="text"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputCls}
              placeholder="Ex.: Torneio Semanal GG"
              aria-label="Nome do torneio"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <NumField label="Prêmio em moedas" value={prizeCoins} onChange={setPrizeCoins} min={0} />
            <NumField label="Prêmio em diamantes" value={prizeGems} onChange={setPrizeGems} min={0} />
          </div>
          <label className="block">
            <span className={labelCls}>Item do prêmio (opcional — do catálogo da loja)</span>
            <select
              value={prizeItemId}
              onChange={(e) => setPrizeItemId(e.target.value)}
              className={inputCls}
              aria-label="Item do prêmio"
            >
              <option value="">Sem item — só moedas/diamantes</option>
              {itemCategories.map((cat) => (
                <optgroup key={cat} label={categoryLabel[cat] ?? cat}>
                  {shopItems
                    .filter((i) => i.category === cat)
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <NumField label="Rank mínimo (vazio = sem mínimo)" value={minLevel} onChange={setMinLevel} min={1} />
            <label className="block">
              <span className={labelCls}>Data do evento</span>
              <input
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className={inputCls}
                aria-label="Data do evento"
              />
            </label>
          </div>
          <div>
            <span className={labelCls}>Convidados (vazio = aberto a todos que cumprem o rank)</span>
            {invitedPlayers.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {invitedPlayers.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="flex items-center gap-1 rounded-full bg-[var(--accent)] px-2.5 py-1 text-xs font-black text-white"
                    onClick={() => toggleInvite(p.id)}
                    aria-label={`Remover ${p.name} dos convidados`}
                  >
                    {p.name} <X size={12} aria-hidden />
                  </button>
                ))}
              </div>
            )}
            <input
              type="text"
              value={inviteSearch}
              onChange={(e) => setInviteSearch(e.target.value)}
              className={inputCls}
              placeholder="Buscar jogador pelo nome…"
              aria-label="Buscar jogador para convidar"
            />
            {inviteCandidates.length > 0 && (
              <div className="mt-1 max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[var(--border)] bg-black/30 p-1.5">
                {inviteCandidates.slice(0, 30).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm font-bold hover:bg-white/5"
                    onClick={() => toggleInvite(p.id)}
                  >
                    <span className="min-w-0 truncate">{p.name}</span>
                    <span className="shrink-0 text-xs font-bold text-[var(--dim)]">Nv. {p.level}</span>
                  </button>
                ))}
              </div>
            )}
            {players.length === 0 && (
              <p className="mt-1 text-xs font-semibold text-[var(--dim)]">Nenhum jogador cadastrado ainda.</p>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="gg-btn-gold flex flex-1 items-center justify-center gap-1.5 px-4 py-2.5 text-sm disabled:opacity-45"
              onClick={() => void save()}
              disabled={busy}
            >
              <Save size={16} aria-hidden /> {busy ? "Salvando…" : editingId === null ? "Criar rascunho" : "Salvar"}
            </button>
            <button
              type="button"
              className="gg-btn-ghost px-4 py-2.5 text-sm"
              onClick={() => setFormOpen(false)}
              disabled={busy}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {tournaments.length === 0 && (
        <p className="text-sm font-bold text-[var(--dim)]">Nenhum torneio criado ainda. Crie o primeiro acima.</p>
      )}
      {tournaments.map((t) => {
        const finished = t.status === "finished" || t.status === "cancelled";
        const champion = t.bracket.find((m) => m.stage === "final")?.winner ?? null;
        const invitedNames = t.invitedIds.map((id) => players.find((p) => p.id === id)?.name ?? `#${id}`);
        return (
          <div key={t.id} className="gg-panel p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 flex-1 text-base leading-snug font-black break-words">{t.name}</p>
              <span
                className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-black whitespace-nowrap ${
                  t.status === "draft"
                    ? "bg-black/40 text-[var(--dim)]"
                    : t.status === "open"
                      ? "bg-green-500/20 text-green-300"
                      : t.status === "active"
                        ? "bg-[rgba(245,197,66,0.2)] text-[var(--gold)]"
                        : "bg-black/40 text-[var(--dim)]"
                }`}
              >
                {ADMIN_TOURNAMENT_STATUS[t.status] ?? t.status}
              </span>
            </div>
            <div className="mt-2 space-y-1 text-sm font-bold">
              <p className="flex items-center gap-1.5 text-[var(--dim)]">
                <Trophy size={15} className="shrink-0 text-[var(--gold)]" aria-hidden /> Prêmio:{" "}
                <span className="text-[var(--gold)]">{adminPrizeText(t)}</span>
              </p>
              <p className="flex items-center gap-1.5 text-[var(--dim)]">
                <Users size={15} className="shrink-0" aria-hidden /> Vagas:{" "}
                <span className="text-white">{t.slotsFilled}/8</span>
                {t.minLevel !== null && (
                  <>
                    {" • "}
                    <Medal size={15} className="shrink-0" aria-hidden /> Rank mínimo:{" "}
                    <span className="text-white">nível {t.minLevel}</span>
                  </>
                )}
              </p>
              {t.eventDate && (
                <p className="flex items-center gap-1.5 text-[var(--dim)]">
                  <Calendar size={15} className="shrink-0 text-[var(--gold)]" aria-hidden /> Data do evento:{" "}
                  <span className="text-white">
                    {(() => {
                      const [y, m, d] = t.eventDate.split("-");
                      return d && m && y ? `${d}/${m}/${y}` : t.eventDate;
                    })()}
                  </span>
                </p>
              )}
              {invitedNames.length > 0 && (
                <p className="text-xs leading-relaxed font-semibold text-[var(--dim)]">
                  Só para convidados ({invitedNames.length}): {invitedNames.join(", ")}
                </p>
              )}
              {champion && (
                <p className="flex items-center gap-1.5 text-[var(--gold)]">
                  <Crown size={15} className="shrink-0" aria-hidden /> Campeão: {champion}
                </p>
              )}
            </div>
            {finished && (
              <p className="mt-2 rounded-lg bg-black/30 px-2.5 py-1.5 text-xs font-semibold text-[var(--dim)]">
                Torneio terminado — não pode ser editado.
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {isOwner && !finished && (
                <button
                  type="button"
                  className="gg-btn-ghost px-3 py-2 text-xs disabled:opacity-45"
                  onClick={() => openEdit(t)}
                >
                  Editar
                </button>
              )}
              {t.status === "draft" && (
                <button
                  type="button"
                  className="gg-btn-gold px-3 py-2 text-xs disabled:opacity-45"
                  onClick={() => void release(t)}
                  disabled={busyId === t.id}
                >
                  {busyId === t.id ? "Liberando…" : "Liberar torneio"}
                </button>
              )}
              {t.status === "open" && (
                <button
                  type="button"
                  className="gg-btn-ghost px-3 py-2 text-xs disabled:opacity-45"
                  onClick={() => void setStatus(t, "draft")}
                  disabled={busyId === t.id}
                >
                  Voltar a rascunho
                </button>
              )}
              {!finished && (
                <button
                  type="button"
                  className="gg-btn-ghost px-3 py-2 text-xs text-red-300 disabled:opacity-45"
                  onClick={() => void setStatus(t, "cancelled")}
                  disabled={busyId === t.id}
                >
                  Encerrar
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PinChangeSection({ callerId, toast, forceOpen = false, onChanged }: { callerId: number; toast: (m: string) => void; forceOpen?: boolean; onChanged?: () => void }) {
  const [open, setOpen] = useState(forceOpen);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const changePin = async () => {
    if (!/^\d{4,8}$/.test(currentPin) || !/^\d{4,8}$/.test(newPin)) {
      setMsg("O PIN precisa ter de 4 a 8 dígitos.");
      return;
    }
    if (newPin !== confirmPin) {
      setMsg("O novo PIN e a confirmação não são iguais.");
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      await api.adminChangePin({ ...adminAuth(callerId), pin: currentPin, newPin });
      setAdminPin(newPin);
      setCurrentPin("");
      setNewPin("");
      setConfirmPin("");
      setOpen(false);
      toast("PIN de segurança trocado!");
      onChanged?.();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Não foi possível trocar o PIN.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="gg-panel mt-3 p-3">
      <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => { if (!forceOpen) setOpen(!open); }} aria-expanded={open}>
        <Shield size={17} className="shrink-0 text-[var(--gold)]" aria-hidden />
        <span className="flex-1 text-sm font-black">{forceOpen ? "Troque o PIN para continuar" : "PIN de segurança do Painel Admin"}</span>
        {!forceOpen && <span className="text-xs font-black text-[var(--dim)]">{open ? "Fechar" : "Trocar PIN"}</span>}
      </button>
      {forceOpen && (
        <p className="mt-2 rounded-xl border border-amber-300/50 bg-amber-400/10 px-3 py-2 text-xs leading-relaxed font-bold text-amber-200">
          Este PIN ainda é o inicial de fábrica. Por segurança, crie um PIN novo agora — o painel só abre depois da troca.
        </p>
      )}
      {open && (
        <div className="mt-3 space-y-2">
          <p className="text-xs leading-relaxed font-semibold text-[var(--dim)]">
            O PIN é pedido toda vez que o painel abre. Se você nunca trocou o PIN, troque agora — o PIN inicial não é seguro.
          </p>
          <div>
            <span className={labelCls}>PIN atual</span>
            <input type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={currentPin} onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ""))} className={inputCls} placeholder="••••" aria-label="PIN atual" />
          </div>
          <div>
            <span className={labelCls}>Novo PIN (4 a 8 dígitos)</span>
            <input type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))} className={inputCls} placeholder="••••" aria-label="Novo PIN" />
          </div>
          <div>
            <span className={labelCls}>Confirmar novo PIN</span>
            <input type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={confirmPin} onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))} className={inputCls} placeholder="••••" aria-label="Confirmar novo PIN" />
          </div>
          {msg && <p className="text-xs font-black text-red-300">{msg}</p>}
          <button type="button" className="gg-btn-primary px-4 py-2 text-sm" onClick={() => void changePin()} disabled={saving}>
            {saving ? "Trocando…" : "Trocar PIN"}
          </button>
        </div>
      )}
    </div>
  );
}


// ------------------------------------------------------- moderação ------
// Versão 2.77: banir/desbanir é a função central do staff. O dono usa
// o mesmo bloco. Toda ação entra no registro de auditoria no servidor.
function ModerationPanel({
  profile,
  toast,
  callerId,
}: {
  profile: AdminProfile;
  toast: (m: string) => void;
  callerId: number;
}) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [confirmPerm, setConfirmPerm] = useState(false);
  const banned =
    profile.bannedPermanent > 0 || (profile.bannedUntil > 0 && profile.bannedUntil > Date.now());
  const historyQ = useQuery({
    queryKey: ["admin-punishments", profile.id],
    queryFn: () => api.adminListPunishments({ ...adminAuth(callerId), profileId: profile.id, limit: 20 }),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-profiles"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-punishments", profile.id] });
    void queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
  };
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Erro na moderação.");
  const ban = useMutation({
    mutationFn: async (type: "temporario" | "permanente") =>
      api.adminBanProfile({
        ...adminAuth(callerId),
        profileId: profile.id,
        type,
        reason: reason.trim() || "Moderação GG Bilhar",
        days: 7,
      }),
    onSuccess: (_r, type) => {
      toast(type === "permanente" ? `${profile.name} banido permanentemente.` : `${profile.name} banido por 7 dias.`);
      setReason("");
      setConfirmPerm(false);
      refresh();
    },
    onError: fail,
  });
  const unban = useMutation({
    mutationFn: async () =>
      api.adminUnbanProfile({ ...adminAuth(callerId), profileId: profile.id, reason: reason.trim() || undefined }),
    onSuccess: () => {
      toast(`${profile.name} desbanido.`);
      setReason("");
      refresh();
    },
    onError: fail,
  });
  return (
    <div className="gg-panel gg-pop mt-3 p-4">
      <p className="flex flex-wrap items-center gap-2 font-black">
        <Shield size={17} className="text-[var(--gold)]" aria-hidden /> Moderação — <PlayerName name={profile.name} badgeRole={badgeRoleOfProfile(profile)} />
        {profile.isOwner && <span className="rounded bg-[var(--gold)] px-1.5 py-0.5 text-[10px] font-black text-black">DONO</span>}
        {!profile.isOwner && profile.role === "admin" && (
          <span className="rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-black text-white">ADMIN</span>
        )}
        {banned && <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-black text-white">BANIDO</span>}
      </p>
      <p className="mt-1 text-xs font-bold text-[var(--dim)]">
        Nv. {profile.level} • {fmt(profile.wins)}V / {fmt(profile.losses)}D • {fmt(profile.matches)} partidas • {profile.strikes} strike(s)
        {profile.bannedPermanent > 0
          ? " • ban permanente"
          : profile.bannedUntil > Date.now()
            ? ` • ban até ${new Date(profile.bannedUntil).toLocaleString("pt-BR")}`
            : ""}
      </p>
      <label className="mt-3 block">
        <span className={labelCls}>Motivo (vai para o registro)</span>
        <input
          type="text"
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className={inputCls}
          placeholder="Ex.: trapaça na partida online"
          aria-label="Motivo do banimento"
        />
      </label>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {banned ? (
          <button type="button" className="gg-btn-gold px-3 py-2.5 text-sm" onClick={() => unban.mutate()} disabled={unban.isPending}>
            Desbanir
          </button>
        ) : (
          <button type="button" className="gg-btn-primary px-3 py-2.5 text-sm" onClick={() => ban.mutate("temporario")} disabled={ban.isPending}>
            Banir 7 dias
          </button>
        )}
        {confirmPerm ? (
          <button type="button" className="rounded-xl bg-red-600 px-3 py-2.5 text-sm font-black text-white" onClick={() => ban.mutate("permanente")} disabled={ban.isPending}>
            Confirmar ban permanente?
          </button>
        ) : (
          <button type="button" className="gg-btn-ghost px-3 py-2.5 text-sm text-red-300" onClick={() => setConfirmPerm(true)}>
            Banir permanente
          </button>
        )}
      </div>
      {(historyQ.data?.punishments.length ?? 0) > 0 && (
        <ul className="mt-3 space-y-1.5">
          {historyQ.data!.punishments.map((x) => (
            <li key={x.id} className="rounded-lg bg-black/30 px-3 py-2 text-xs font-semibold text-[var(--dim)]">
              <span className="font-black text-white">{x.type}</span> — {x.reason}
              <span className="block">{new Date(x.createdAt).toLocaleString("pt-BR")} • por {x.appliedBy}{x.active ? " • ativo" : ""}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Registro de ações do painel (auditoria): quem fez o quê, em quem e
// quando — dono e staff leem; toda ação de staff entra aqui.
function AuditLogSection({ callerId, profiles }: { callerId: number; profiles: AdminProfile[] }) {
  const auditQ = useQuery({
    queryKey: ["admin-audit"],
    queryFn: () => api.adminListAuditLog({ ...adminAuth(callerId), limit: 60 }),
  });
  const nameOf = (id: number | null) =>
    id === null ? "—" : (profiles.find((p) => p.id === id)?.name ?? `#${id}`);
  const entries = auditQ.data?.entries ?? [];
  return (
    <div className="gg-panel mt-3 p-4">
      <p className="flex items-center gap-2 font-black">
        <ScrollTextIcon /> Registro de ações do painel
      </p>
      <p className="mt-1 text-xs leading-relaxed font-semibold text-[var(--dim)]">
        Tudo que o dono e os admins fazem no painel fica registrado aqui, com quem fez.
      </p>
      {auditQ.isPending && <p className="mt-2 text-sm font-bold text-[var(--dim)]">Carregando registro…</p>}
      {!auditQ.isPending && entries.length === 0 && (
        <p className="mt-2 text-sm font-bold text-[var(--dim)]">Nenhuma ação registrada ainda.</p>
      )}
      <ul className="mt-2 space-y-1.5">
        {entries.map((e) => (
          <li key={e.id} className="rounded-lg bg-black/30 px-3 py-2 text-xs font-semibold text-[var(--dim)]">
            <span className="font-black text-white">{nameOf(e.adminProfileId)}</span> — {e.action}
            {e.targetProfileId !== null && <> em <span className="font-black text-white">{nameOf(e.targetProfileId)}</span></>}
            <span className="block break-words">{e.detail}</span>
            <span className="block">{new Date(e.createdAt).toLocaleString("pt-BR")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ScrollTextIcon() {
  return <Shield size={17} className="text-[var(--gold)]" aria-hidden />;
}

// ---------------------------------------------------------- cargos ------
// Versão 2.77 (só dono): dar/tirar o cargo de admin, ver a equipe e
// definir o salário mensal em diamantes dos admins.
// v2.79: limpeza das contas de teste criadas nas verificações.
// Prévia primeiro (quem fica, quem apaga, quem é duvidosa); apagar só
// depois da confirmação. O servidor reclassifica na execução e nunca
// apaga dono, Roberto, Mariele ou conta com cargo de admin.
function TestCleanupPanel({ toast, callerId }: { toast: (m: string) => void; callerId: number }) {
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<ApiResponse<typeof api, "adminPreviewTestCleanup"> | null>(null);
  const [confirming, setConfirming] = useState(false);
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Erro na limpeza.");
  const loadPreview = useMutation({
    mutationFn: async () => api.adminPreviewTestCleanup({ ...adminAuth(callerId) }),
    onSuccess: (r) => { setPreview(r); setConfirming(false); },
    onError: fail,
  });
  const run = useMutation({
    mutationFn: async () => api.adminRunTestCleanup({ ...adminAuth(callerId) }),
    onSuccess: (r) => {
      toast(`Limpeza pronta: ${r.deletedCount} contas de teste apagadas. Ficaram: ${r.keepNames.join(", ") || "—"}.`);
      setPreview(null);
      setConfirming(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-profiles"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-team"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
      void queryClient.invalidateQueries({ queryKey: ["players"] });
      void queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: fail,
  });
  const names = (list: Array<{ name: string }>) => list.map((x) => x.name).join(", ");
  return (
    <div className="gg-panel p-4">
      <p className="flex items-center gap-2 font-black">
        <Shield size={17} className="text-red-300" aria-hidden /> Limpeza de contas de teste
      </p>
      <p className="mt-1 text-xs leading-relaxed font-semibold text-[var(--dim)]">
        Apaga as contas de teste criadas nas verificações do jogo, deixando só você, o Roberto e a
        Mariele. Conta duvidosa (pode ser jogador de verdade) <strong>não</strong> é apagada — ela
        aparece na lista para você decidir. Veja a prévia antes de apagar.
      </p>
      {!preview && (
        <button type="button" className="gg-btn-ghost mt-3 w-full px-4 py-2.5 text-sm"
          disabled={loadPreview.isPending} onClick={() => loadPreview.mutate()}>
          {loadPreview.isPending ? "Carregando lista…" : "Ver lista de contas"}
        </button>
      )}
      {preview && (
        <div className="mt-3 space-y-2 text-sm">
          <p className="rounded-xl bg-black/30 p-3">
            <strong className="text-green-300">Ficam ({preview.keep.length}):</strong>{" "}
            <span className="font-semibold">{names(preview.keep) || "—"}</span>
          </p>
          <p className="rounded-xl bg-black/30 p-3">
            <strong className="text-red-300">Apagar — contas de teste ({preview.test.length}):</strong>{" "}
            <span className="font-semibold break-words">{names(preview.test) || "nenhuma"}</span>
          </p>
          <p className="rounded-xl bg-black/30 p-3">
            <strong className="text-[#f5c542]">Duvidosas — NÃO apagam ({preview.doubtful.length}):</strong>{" "}
            <span className="font-semibold break-words">{names(preview.doubtful) || "nenhuma"}</span>
          </p>
          {preview.test.length > 0 && !confirming && (
            <button type="button" className="gg-btn-ghost w-full px-4 py-2.5 text-sm text-red-300"
              onClick={() => setConfirming(true)}>
              Apagar as {preview.test.length} contas de teste…
            </button>
          )}
          {preview.test.length > 0 && confirming && (
            <div className="flex gap-2">
              <button type="button" className="gg-btn-ghost flex-1 px-4 py-2.5 text-sm"
                disabled={run.isPending} onClick={() => setConfirming(false)}>
                Cancelar
              </button>
              <button type="button" className="gg-btn-primary flex-1 px-4 py-2.5 text-sm"
                disabled={run.isPending} onClick={() => run.mutate()}>
                {run.isPending ? "Apagando…" : `Confirmar: apagar ${preview.test.length}`}
              </button>
            </div>
          )}
          {preview.test.length === 0 && (
            <p className="text-sm font-bold text-green-300">Nenhuma conta de teste para apagar.</p>
          )}
        </div>
      )}
    </div>
  );
}

function CargosTab({ toast, callerId, profiles }: { toast: (m: string) => void; callerId: number; profiles: AdminProfile[] }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [salary, setSalary] = useState<string | null>(null);
  const teamQ = useQuery({
    queryKey: ["admin-team"],
    queryFn: () => api.adminGetTeam({ ...adminAuth(callerId) }),
  });
  const team = teamQ.data?.team ?? [];
  const salaryValue = salary ?? String(teamQ.data?.salaryGems ?? 3000);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-team"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-profiles"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
  };
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Erro nos cargos.");
  const setRole = useMutation({
    mutationFn: async (args: { profileId: number; role: "player" | "admin"; name: string }) =>
      api.adminSetRole({ ...adminAuth(callerId), profileId: args.profileId, role: args.role }),
    onSuccess: (_r, args) => {
      toast(args.role === "admin" ? `${args.name} agora é ADMIN da equipe!` : `Cargo de admin tirado de ${args.name}.`);
      refresh();
    },
    onError: fail,
  });
  const saveSalary = useMutation({
    mutationFn: async () =>
      api.adminSetAdminSalary({ ...adminAuth(callerId), salaryGems: Math.max(0, intOf(salaryValue)) }),
    onSuccess: (r) => {
      toast(`Salário dos admins: ${fmt(r.salaryGems)} diamantes por mês.`);
      setSalary(null);
      refresh();
    },
    onError: fail,
  });
  const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const candidates = profiles.filter(
    (p) => !p.isOwner && p.role !== "admin" && (!search.trim() || norm(p.name).includes(norm(search))),
  );
  const dateLabel = (at: number | null) =>
    at ? new Date(at).toLocaleDateString("pt-BR") : "—";
  return (
    <div className="mt-3 space-y-3">
      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black">
          <Gem size={17} className="text-sky-300" aria-hidden /> Salário mensal dos admins
        </p>
        <p className="mt-1 text-xs leading-relaxed font-semibold text-[var(--dim)]">
          Cai automático na conta de cada admin todo dia 1º do mês (na primeira entrada a partir do dia 1º),
          uma vez por mês. Admin novo recebe a partir do próximo dia 1º. Você (dono) não recebe.
        </p>
        <div className="mt-2 flex gap-2">
          <label className="min-w-0 flex-1">
            <span className={labelCls}>Diamantes por mês</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={100000}
              value={salaryValue}
              onChange={(e) => setSalary(e.target.value)}
              className={inputCls}
              aria-label="Salário mensal dos admins em diamantes"
            />
          </label>
          <button type="button" className="gg-btn-gold shrink-0 self-end px-4 py-2.5 text-sm" onClick={() => saveSalary.mutate()} disabled={saveSalary.isPending}>
            Salvar
          </button>
        </div>
      </div>

      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black">
          <Shield size={17} className="text-[var(--gold)]" aria-hidden /> Equipe ({team.length})
        </p>
        {teamQ.isPending && <p className="mt-2 text-sm font-bold text-[var(--dim)]">Carregando equipe…</p>}
        {!teamQ.isPending && team.length === 0 && (
          <p className="mt-2 text-sm font-bold text-[var(--dim)]">
            Nenhum admin ainda. Busque um jogador aqui embaixo e toque em Dar cargo de admin.
          </p>
        )}
        <ul className="mt-2 space-y-2">
          {team.map((m) => (
            <li key={m.profileId} className="rounded-xl bg-black/30 p-3">
              <div className="flex items-center gap-3">
                <AvatarMini avatarKey={m.avatar} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block leading-tight font-black break-words">
                    <PlayerName name={m.name} badgeRole="admin" />
                    <span className="ml-2 rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-black text-white">ADMIN</span>
                  </span>
                  <span className="block text-xs font-bold text-[var(--dim)]">
                    Nv. {m.level} • cargo desde {dateLabel(m.roleGrantedAt)}
                  </span>
                  <span className="block text-xs font-bold text-[var(--dim)]">
                    Último salário: {m.lastSalaryAt ? `${fmt(m.lastSalaryAmount ?? 0)} diamantes em ${dateLabel(m.lastSalaryAt)}` : "ainda não caiu"}
                    {" • "}Próximo: {m.nextSalaryAt <= Date.now() ? "na próxima entrada dele" : dateLabel(m.nextSalaryAt)}
                  </span>
                </span>
              </div>
              <button
                type="button"
                className="gg-btn-ghost mt-2 w-full px-3 py-2 text-sm text-red-300"
                disabled={setRole.isPending}
                onClick={() => setRole.mutate({ profileId: m.profileId, role: "player", name: m.name })}
              >
                Tirar cargo de admin
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="gg-panel p-4">
        <p className="flex items-center gap-2 font-black">
          <Users size={17} className="text-[var(--gold)]" aria-hidden /> Dar cargo de admin
        </p>
        <p className="mt-1 text-xs leading-relaxed font-semibold text-[var(--dim)]">
          Quem ganha o cargo vê o painel limitado: jogadores, banir/desbanir, registro de ações e
          liberar/fechar torneios. Dinheiro, preços, itens e cargos continuam só com você.
        </p>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={`${inputCls} mt-2`}
          placeholder="Buscar jogador pelo nome…"
          aria-label="Buscar jogador para dar cargo"
        />
        <ul className="mt-2 space-y-1.5">
          {candidates.slice(0, 30).map((p) => (
            <li key={p.id} className="flex items-center gap-2.5 rounded-lg bg-black/30 px-3 py-2">
              <AvatarMini avatarKey={p.avatar} size={34} />
              <span className="min-w-0 flex-1">
                <span className="block leading-tight font-black break-words"><PlayerName name={p.name} badgeRole={badgeRoleOfProfile(p)} /></span>
                <span className="block text-xs font-bold text-[var(--dim)]">Nv. {fmtCompact(p.level)} • {fmtCompact(p.wins)} vitórias</span>
              </span>
              <button
                type="button"
                className="gg-btn-gold shrink-0 px-3 py-2 text-xs"
                disabled={setRole.isPending}
                onClick={() => setRole.mutate({ profileId: p.id, role: "admin", name: p.name })}
              >
                Dar cargo de admin
              </button>
            </li>
          ))}
          {candidates.length === 0 && (
            <li className="text-sm font-bold text-[var(--dim)]">Nenhum jogador encontrado com esse nome.</li>
          )}
        </ul>
      </div>

      <TestCleanupPanel toast={toast} callerId={callerId} />
    </div>
  );
}

export function AdminScreen({
  back,
  toast,
  currentProfileId,
}: {
  back: () => void;
  toast: (m: string) => void;
  currentProfileId: number;
}) {
  // v5.0: Admin repaginado — abre na Visão geral (áreas organizadas
  // + busca de seções); todas as funções existentes preservadas.
  const [tab, setTab] = useState<
    "inicio" | "jogadores" | "cargos" | "itens" | "recarga" | "premium" | "frases" | "fragmentos" | "avisos" | "passe" | "liga" | "evento" | "economia" | "torneios" | "roleta" | "seguranca" | "banco"
  >("inicio");
  const [sectionQuery, setSectionQuery] = useState("");
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  // PIN de segurança (Versão 2.47): pedido toda vez que o painel abre.
  // O PIN vive só na memória e é limpo ao sair do painel.
  const [pinInput, setPinInput] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [mustChangePin, setMustChangePin] = useState(false);
  const [playerQuery, setPlayerQuery] = useState("");
  const [playerPage, setPlayerPage] = useState(0);
  const [verifyingPin, setVerifyingPin] = useState(false);
  // v3.0 (auditoria G9): trocar de aba desmonta o editor e descartava
  // edição não salva sem avisar. Agora o conteúdo da aba é fotografado
  // (valores de inputs/selects/textareas) ao abrir e ao salvar; se algo
  // mudou desde a foto, trocar de aba ou sair pede confirmação.
  const tabContentRef = useRef<HTMLDivElement>(null);
  const tabBaselineRef = useRef<string | null>(null);
  const [pendingTab, setPendingTab] = useState<typeof tab | "sair" | null>(null);
  const snapshotTabForm = (): string => {
    const root = tabContentRef.current;
    if (!root) return "";
    return Array.from(root.querySelectorAll("input, select, textarea"))
      .filter((el) => (el as HTMLInputElement).type !== "search")
      .map((el) => {
        const i = el as HTMLInputElement;
        return `${i.type ?? el.tagName}:${i.checked ? "1" : ""}:${i.value ?? ""}`;
      })
      .join("|");
  };
  useEffect(() => {
    // foto inicial depois que o editor da aba montou/carregou
    tabBaselineRef.current = null;
    const t1 = window.setTimeout(() => { tabBaselineRef.current = snapshotTabForm(); }, 350);
    const t2 = window.setTimeout(() => { tabBaselineRef.current = snapshotTabForm(); }, 1500);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  const tabIsDirty = (): boolean => {
    const base = tabBaselineRef.current;
    if (base === null) return false;
    // busca de jogador não é edição: ignora a aba de jogadores sem editor aberto
    return snapshotTabForm() !== base;
  };
  const requestTab = (id: typeof tab) => {
    if (id === tab) return;
    if (tabIsDirty()) { setPendingTab(id); return; }
    setTab(id);
  };
  const requestBack = () => {
    if (tabIsDirty()) { setPendingTab("sair"); return; }
    back();
  };
  useEffect(() => () => { setAdminPin(""); }, []);
  // O acesso é verificado no servidor antes de carregar qualquer dado de Admin.
  const accessQ = useQuery({ queryKey: ["admin-access", currentProfileId], queryFn: () => api.checkAdminAccess({ profileId: currentProfileId }) });
  const isAdmin = accessQ.data?.isAdmin === true;
  // Cargo de admin (v2.77): dono entra com PIN; staff entra direto
  // pelo cargo + sessão, no painel limitado de moderação.
  const isOwner = accessQ.data?.isOwner === true;
  const panelOpen = isAdmin && (unlocked || !isOwner) && !mustChangePin;
  const PAGE_SIZE = 20;
  // Busca + paginação de Jogadores (pente fino D-01): manda query/offset/limit
  // para a API nova do servidor. Defensivo: se o servidor ainda responder no
  // formato antigo (só profiles, sem totais), filtra e pagina no cliente.
  const profilesQ = useQuery({
    queryKey: ["admin-profiles", playerQuery, playerPage],
    queryFn: () =>
      api.adminListProfiles({
        ...adminAuth(currentProfileId),
        query: playerQuery.trim() || undefined,
        offset: playerPage * PAGE_SIZE,
        limit: PAGE_SIZE,
      } as Parameters<typeof api.adminListProfiles>[0]),
    enabled: panelOpen,
  });
  const cargosProfilesQ = useQuery({
    queryKey: ["admin-profiles-cargos"],
    queryFn: () =>
      api.adminListProfiles({ ...adminAuth(currentProfileId), offset: 0, limit: 100 } as Parameters<typeof api.adminListProfiles>[0]),
    enabled: panelOpen && tab === "cargos",
  });
  const catalogQ = useQuery({ queryKey: ["catalog"], queryFn: () => api.getCatalogSync({}) });
  const securityQ = useQuery({ queryKey: ["admin-security"], queryFn: () => api.adminSecurityEvents({ ...adminAuth(currentProfileId) }), enabled: panelOpen });
  const profilesData = profilesQ.data as
    | (NonNullable<typeof profilesQ.data> & {
        total?: number;
        totalCount?: number;
        totals?: { players?: number; coins?: number; gems?: number; matches?: number; wins?: number };
      })
    | undefined;
  const serverPaged = profilesData?.total !== undefined || profilesData?.totalCount !== undefined || profilesData?.totals !== undefined;
  const allReturned = profilesData?.profiles ?? [];
  const filteredLocal = serverPaged
    ? allReturned
    : allReturned.filter((x) => x.name.toLowerCase().includes(playerQuery.trim().toLowerCase()));
  const profiles = serverPaged ? allReturned : filteredLocal.slice(playerPage * PAGE_SIZE, playerPage * PAGE_SIZE + PAGE_SIZE);
  const totalPlayers = profilesData?.totals?.players ?? profilesData?.total ?? profilesData?.totalCount ?? filteredLocal.length;
  const totalPages = Math.max(1, Math.ceil(totalPlayers / PAGE_SIZE));
  const selected = profiles.find((p) => p.id === selectedId) ?? allReturned.find((p) => p.id === selectedId) ?? null;
  const totalCoins = profilesData?.totals?.coins ?? allReturned.reduce((s, x) => s + x.coins, 0);
  const totalGems = profilesData?.totals?.gems ?? allReturned.reduce((s, x) => s + x.gems, 0);
  const totalMatches = profilesData?.totals?.matches ?? allReturned.reduce((s, x) => s + x.matches, 0);
  const totalWins = profilesData?.totals?.wins ?? allReturned.reduce((s, x) => s + x.wins, 0);

  const tabBtn = (id: typeof tab, label: string, icon: React.ReactNode) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      className={tab === id ? "gg-btn-primary flex shrink-0 items-center justify-center gap-1.5 px-3 py-2 text-sm whitespace-nowrap" : "gg-btn-ghost flex shrink-0 items-center justify-center gap-1.5 px-3 py-2 text-sm whitespace-nowrap"}
      onClick={() => requestTab(id)}
    >
      {icon} {label}
    </button>
  );

  // Descrição curta de cada seção — o dono sabe o que cada aba faz sem
  // precisar abrir.
  const TAB_INFO: Record<typeof tab, { title: string; desc: string }> = {
    inicio: { title: "Visão geral", desc: "Todas as áreas do painel organizadas — toque numa área ou busque pelo nome." },
    jogadores: { title: "Jogadores", desc: isOwner ? "Moedas, diamantes, nível, estatísticas, inventário, reset e exclusão de cada jogador." : "Lista de jogadores para moderação: toque num jogador para banir ou desbanir." },
    cargos: { title: "Cargos / Equipe", desc: "Dar e tirar o cargo de admin (painel limitado de moderação) e o salário mensal em diamantes da equipe." },
    itens: { title: "Loja e Itens", desc: "Crie, edite e remova itens do catálogo da loja — valem na hora no jogo." },
    recarga: { title: "Economia e Recarga", desc: "Pacotes de recarga em R$, links de pagamento, anúncios e pedidos de recarga." },
    premium: { title: "Loja Premium", desc: "VIP GG, Pacote Iniciante e Baú GG — preços, benefícios, chances do baú e entrega de baús." },
    frases: { title: "Frases rápidas", desc: "Frases do chat da partida vendáveis na loja — texto, preço, moeda, raridade e ativar/desativar." },
    fragmentos: { title: "Fragmentos de Tacos", desc: "Metas de forja, conversão de repetido, participação dos 9 tacos, drop de vitória online e fragmento de missão. Só o dono." },
    avisos: { title: "Avisos e Drops", desc: "Painel de aviso para todos os jogadores e baú drop flutuante com prêmio, quantidade e tempo no ar. Só o dono." },
    passe: { title: "Passe de Elite", desc: "Temporada, recompensas por nível e preço do Passe de Elite." },
    liga: { title: "Liga GG", desc: "Divisões da liga, pontos necessários, bônus % por vitória online e prêmio de fim de temporada." },
    evento: { title: "Central de Eventos", desc: "Trocar o evento ativo, criar eventos novos (Ano Novo, Carnaval, Páscoa) e editar nome, datas, presente diário e missões." },
    economia: { title: "Economia do jogo", desc: "Moedas iniciais, recompensa diária, prêmio de vitória e diamantes por nível." },
    torneios: { title: "Torneios", desc: "Crie torneios de evento, edite a premiação e libere as inscrições." },
    roleta: { title: "Roleta de Prêmios", desc: "Prêmios da roleta, chances de cada um e anúncios premiados." },
    seguranca: { title: "Segurança / AntiXit", desc: "Alertas de trapaça do GG AntiXit e troca do PIN do painel." },
    banco: { title: "Banco de dados", desc: "Status da conexão e saúde do banco de dados do jogo." },
  };

  // v5.0: áreas do painel agrupadas por assunto; staff só vê as
  // áreas de moderação que o cargo libera (permissões preservadas).
  const ADMIN_AREAS: Array<{ title: string; tabs: Array<{ id: string; icon: React.ReactNode }> }> = [
    {
      title: "Jogadores e equipe",
      tabs: [
        { id: "jogadores", icon: <Users size={20} aria-hidden /> },
        ...(isOwner ? [{ id: "cargos" as typeof tab, icon: <Shield size={20} aria-hidden /> }] : []),
      ],
    },
    {
      title: "Loja e dinheiro",
      tabs: isOwner
        ? [
            { id: "itens", icon: <Package size={20} aria-hidden /> },
            { id: "recarga", icon: <Banknote size={20} aria-hidden /> },
            { id: "premium", icon: <Crown size={20} aria-hidden /> },
            { id: "frases", icon: <MessageCircle size={20} aria-hidden /> },
            { id: "economia", icon: <Coins size={20} aria-hidden /> },
          ]
        : [],
    },
    {
      title: "Jogo e eventos",
      tabs: [
        ...(isOwner
          ? [
              { id: "passe" as typeof tab, icon: <Crown size={20} aria-hidden /> },
              { id: "liga" as typeof tab, icon: <Trophy size={20} aria-hidden /> },
              { id: "evento" as typeof tab, icon: <Gift size={20} aria-hidden /> },
              { id: "fragmentos" as typeof tab, icon: <Puzzle size={20} aria-hidden /> },
              { id: "roleta" as typeof tab, icon: <Gift size={20} aria-hidden /> },
              { id: "avisos" as typeof tab, icon: <Megaphone size={20} aria-hidden /> },
            ]
          : []),
        { id: "torneios", icon: <Trophy size={20} aria-hidden /> },
      ],
    },
    {
      title: "Sistema",
      tabs: [
        { id: "seguranca", icon: <Shield size={20} aria-hidden /> },
        ...(isOwner ? [{ id: "banco" as typeof tab, icon: <Database size={20} aria-hidden /> }] : []),
      ],
    },
  ].filter((a) => a.tabs.length > 0);
  const sectionNorm = sectionQuery.trim().toLowerCase();
  const visibleAreas = ADMIN_AREAS.map((area) => ({
    ...area,
    tabs: area.tabs.filter(
      (t) =>
        !sectionNorm ||
        TAB_INFO[t.id as typeof tab].title.toLowerCase().includes(sectionNorm) ||
        TAB_INFO[t.id as typeof tab].desc.toLowerCase().includes(sectionNorm),
    ),
  })).filter((a) => a.tabs.length > 0);

  if (!isAdmin) {
    return (
      <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
        <div className="flex items-center gap-3 pt-4 pt-safe">
          <button type="button" onClick={back} aria-label="Voltar ao lobby" className="gg-btn-ghost flex h-11 w-11 items-center justify-center">
            <ChevronLeft size={22} />
          </button>
          <h1 className="flex flex-1 items-center gap-2 text-xl font-black tracking-wide">
            <Shield size={21} className="text-[var(--gold)]" aria-hidden /> Painel Admin
          </h1>
        </div>
        <div className="gg-panel mt-6 p-4">
          <p className="flex items-center gap-2 font-black">
            <Shield size={18} className="text-red-300" aria-hidden /> Acesso negado
          </p>
          <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
            {accessQ.isPending
              ? "Verificando acesso…"
              : "Somente o dono ou um admin da equipe pode abrir o Painel Admin."}
          </p>
        </div>
      </div>
    );
  }

  // PIN de segurança (Versão 2.47): o dono prova quem é com a sessão e
  // confirma com o PIN — o servidor valida os dois antes de abrir.
  if (isAdmin && isOwner && !unlocked) {
    const verifyPin = async () => {
      if (!/^\d{4,8}$/.test(pinInput)) {
        setPinError("Digite o PIN de 4 a 8 dígitos.");
        return;
      }
      setVerifyingPin(true);
      setPinError(null);
      try {
        const r = (await api.adminVerifyPin({ callerProfileId: currentProfileId, sessionToken: localStorage.getItem("gg-session") ?? "", pin: pinInput })) as { ok: true; mustChangePin?: boolean; pinIsDefault?: boolean };
        setAdminPin(pinInput);
        setPinInput("");
        setMustChangePin(r.mustChangePin === true || r.pinIsDefault === true);
        setUnlocked(true);
      } catch (e) {
        setPinError(e instanceof Error ? e.message : "PIN incorreto — tente de novo.");
        setPinInput("");
      } finally {
        setVerifyingPin(false);
      }
    };
    return (
      <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
        <div className="flex items-center gap-3 pt-4 pt-safe">
          <button type="button" onClick={back} aria-label="Voltar ao lobby" className="gg-btn-ghost flex h-11 w-11 items-center justify-center">
            <ChevronLeft size={22} />
          </button>
          <h1 className="flex flex-1 items-center gap-2 text-xl font-black tracking-wide">
            <Shield size={21} className="text-[var(--gold)]" aria-hidden /> Painel Admin
          </h1>
        </div>
        <div className="gg-panel mt-6 space-y-3 p-4">
          <p className="flex items-center gap-2 font-black">
            <Shield size={18} className="text-[var(--gold)]" aria-hidden /> PIN de segurança
          </p>
          <p className="text-sm font-semibold text-[var(--dim)]">
            Digite o PIN para abrir o Painel Admin. Se você nunca trocou o PIN, troque-o lá dentro.
          </p>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={8}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => { if (e.key === "Enter") void verifyPin(); }}
            className={inputCls}
            placeholder="••••"
            aria-label="PIN de segurança"
            autoFocus
          />
          {pinError && <p className="text-xs font-black text-red-300">{pinError}</p>}
          <button type="button" className="gg-btn-primary w-full px-4 py-2.5 text-sm" onClick={() => void verifyPin()} disabled={verifyingPin}>
            {verifyingPin ? "Verificando…" : "Desbloquear"}
          </button>
        </div>
      </div>
    );
  }

  if (isAdmin && unlocked && isOwner && mustChangePin) {
    return (
      <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
        <div className="flex items-center gap-3 pt-4 pt-safe">
          <button type="button" onClick={back} aria-label="Voltar ao lobby" className="gg-btn-ghost flex h-11 w-11 items-center justify-center">
            <ChevronLeft size={22} />
          </button>
          <h1 className="flex flex-1 items-center gap-2 text-xl font-black tracking-wide">
            <Shield size={21} className="text-[var(--gold)]" aria-hidden /> Painel Admin
          </h1>
        </div>
        <PinChangeSection callerId={currentProfileId} toast={toast} forceOpen onChanged={() => { setMustChangePin(false); void queryClient.invalidateQueries(); }} />
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10">
      <div className="gg-admin-hero mt-4 p-4 pt-safe">
        <div className="flex items-center gap-3">
          <button type="button" onClick={requestBack} aria-label="Voltar ao lobby" className="gg-btn-ghost flex h-11 w-11 shrink-0 items-center justify-center">
            <ChevronLeft size={22} />
          </button>
          <h1 className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-xl font-black tracking-wide">
            <Shield size={21} className="shrink-0 text-[var(--gold)]" aria-hidden /> Painel Admin
            <span className={`rounded px-1.5 py-0.5 text-[10px] font-black whitespace-nowrap ${isOwner ? "bg-[var(--gold)] text-black" : "bg-[var(--accent)] text-white"}`}>
              {isOwner ? "DONO" : "ADMIN — MODERAÇÃO"}
            </span>
          </h1>
        </div>
        <p className="mt-2 text-xs leading-relaxed font-semibold text-[var(--dim)]">
          {isOwner
            ? "Controle total do GG Bilhar: jogadores, loja, dinheiro, eventos e segurança — tudo vale na hora."
            : "Moderação da equipe: jogadores, banimentos, torneios e registro de ações."}
        </p>
        <label className="relative mt-3 block">
          <span className="sr-only">Buscar seção do painel</span>
          <Search size={17} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--dim)]" aria-hidden />
          <input
            type="search"
            value={sectionQuery}
            onChange={(e) => {
              setSectionQuery(e.target.value);
              if (e.target.value.trim() && tab !== "inicio") requestTab("inicio");
            }}
            placeholder="Buscar seção… (ex.: roleta, preços, banir)"
            className={`${inputCls} pl-10`}
            autoComplete="off"
          />
        </label>
      </div>
      {!isOwner && (
        <p className="mt-2 text-xs leading-relaxed font-semibold text-[var(--dim)]">
          Seu cargo libera a moderação: jogadores, banir/desbanir, registro de ações e liberar/fechar
          torneios. Dinheiro, preços, itens, economia e cargos são só do dono.
        </p>
      )}

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="gg-panel gg-kpi p-3">
          <p className="text-lg font-black" title={fmt(totalPlayers)}>{fmtCompact(totalPlayers)}</p>
          <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">Jogadores</p>
        </div>
        {isOwner ? (
          <>
            <div className="gg-panel gg-kpi p-3">
              <p className="flex items-center justify-center gap-1 text-lg font-black text-[var(--gold)]">
                <Coins size={16} aria-hidden /> <span title={fmt(totalCoins)}>{fmtCompact(totalCoins)}</span>
              </p>
              <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">Moedas no jogo</p>
            </div>
            <div className="gg-panel gg-kpi p-3">
              <p className="flex items-center justify-center gap-1 text-lg font-black text-sky-200">
                <Gem size={16} aria-hidden /> <span title={fmt(totalGems)}>{fmtCompact(totalGems)}</span>
              </p>
              <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">Diamantes no jogo</p>
            </div>
          </>
        ) : (
          <>
            <div className="gg-panel gg-kpi p-3">
              <p className="text-lg font-black">{profiles.filter((x) => x.role === "admin").length}</p>
              <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">Admins na equipe</p>
            </div>
            <div className="gg-panel gg-kpi p-3">
              <p className="text-lg font-black text-red-300">
                {profiles.filter((x) => x.bannedPermanent > 0 || x.bannedUntil > Date.now()).length}
              </p>
              <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">Banidos agora</p>
            </div>
          </>
        )}
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        <div className="gg-panel gg-kpi p-3">
          <p className="text-lg font-black" title={fmt(totalMatches)}>{fmtCompact(totalMatches)}</p>
          <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">Partidas jogadas</p>
        </div>
        <div className="gg-panel gg-kpi p-3">
          <p className="text-lg font-black" title={fmt(totalWins)}>{fmtCompact(totalWins)}</p>
          <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">Vitórias somadas</p>
        </div>
        <button
          type="button"
          className="gg-panel gg-kpi p-3"
          onClick={() => requestTab("seguranca")}
          aria-label="Ver alertas do GG AntiXit"
        >
          <p className="flex items-center justify-center gap-1 text-lg font-black text-red-300">
            <Shield size={16} aria-hidden /> {fmtCompact(securityQ.data?.total ?? 0)}
          </p>
          <p className="text-[11px] font-black tracking-wide text-[var(--dim)] uppercase">Alertas AntiXit</p>
        </button>
      </div>

      <div className="relative mt-4">
      <div className="flex gap-2 overflow-x-auto pb-1 pr-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Seções do Painel Admin">
        {tabBtn("inicio", "Visão geral", <LayoutDashboard size={16} aria-hidden />)}
        {tabBtn("jogadores", "Jogadores", <Users size={16} aria-hidden />)}
        {isOwner && tabBtn("cargos", "Cargos / Equipe", <Shield size={16} aria-hidden />)}
        {isOwner && tabBtn("itens", "Loja e Itens", <Package size={16} aria-hidden />)}
        {isOwner && tabBtn("recarga", "Recarga R$", <Banknote size={16} aria-hidden />)}
        {isOwner && tabBtn("premium", "Premium", <Crown size={16} aria-hidden />)}
        {isOwner && tabBtn("frases", "Frases", <MessageCircle size={16} aria-hidden />)}
        {isOwner && tabBtn("fragmentos", "Fragmentos", <Puzzle size={16} aria-hidden />)}
        {isOwner && tabBtn("avisos", "Avisos e Drops", <Megaphone size={16} aria-hidden />)}
        {isOwner && tabBtn("passe", "Passe", <Crown size={16} aria-hidden />)}
        {isOwner && tabBtn("liga", "Liga", <Trophy size={16} aria-hidden />)}
        {isOwner && tabBtn("evento", "Evento", <Gift size={16} aria-hidden />)}
        {isOwner && tabBtn("economia", "Economia", <Coins size={16} aria-hidden />)}
        {tabBtn("torneios", "Torneios", <Trophy size={16} aria-hidden />)}
        {isOwner && tabBtn("roleta", "Roleta", <Gift size={16} aria-hidden />)}
        {tabBtn("seguranca", "Segurança", <Shield size={16} aria-hidden />)}
        {isOwner && tabBtn("banco", "Banco de dados", <Database size={16} aria-hidden />)}
      </div>
      <span aria-hidden className="pointer-events-none absolute top-0 right-0 flex h-full w-9 items-center justify-end bg-gradient-to-l from-[#0d061a] via-[#0d061a]/85 to-transparent pr-0.5 text-lg font-black text-[var(--gold)]">›</span>
      </div>

      {pendingTab !== null && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-6" role="alertdialog" aria-label="Alterações não salvas">
          <div className="gg-panel-solid gg-pop w-full max-w-md p-5">
            <p className="text-lg font-black">Alterações não salvas</p>
            <p className="mt-1 text-sm leading-relaxed font-semibold text-[var(--dim)]">
              Você tem alterações não salvas em {TAB_INFO[tab].title}. Se {pendingTab === "sair" ? "sair do painel" : "trocar de aba"} agora, elas serão descartadas.
            </p>
            <button type="button" className="gg-btn-primary mt-4 w-full px-4 py-3 text-sm" onClick={() => setPendingTab(null)}>
              Continuar editando
            </button>
            <button
              type="button"
              className="mt-2 w-full rounded-xl border border-red-400/50 bg-red-500/15 px-4 py-3 text-sm font-black text-red-200"
              onClick={() => {
                const dest = pendingTab;
                setPendingTab(null);
                tabBaselineRef.current = null;
                if (dest === "sair") back();
                else if (dest) setTab(dest);
              }}
            >
              Descartar e {pendingTab === "sair" ? "sair" : "trocar de aba"}
            </button>
          </div>
        </div>
      )}

      <div
        ref={tabContentRef}
        onClickCapture={(e) => {
          // clicou num botão de salvar/aplicar: refotografa depois da
          // gravação para o aviso não disparar à toa
          const btn = (e.target as HTMLElement).closest("button");
          const label = btn?.textContent ?? "";
          if (/salvar|aplicar|confirmar|atualizar|criar|publicar/i.test(label)) {
            window.setTimeout(() => { tabBaselineRef.current = snapshotTabForm(); }, 900);
          }
        }}
      >
      <div className="mt-3">
        <h2 className="font-black">{TAB_INFO[tab].title}</h2>
        <p className="text-xs leading-relaxed font-semibold text-[var(--dim)]">{TAB_INFO[tab].desc}</p>
      </div>

      {tab === "inicio" && (
        <div className="mt-2">
          {visibleAreas.length === 0 && (
            <p className="mt-3 text-sm font-bold text-[var(--dim)]">
              Nenhuma seção encontrada para “{sectionQuery.trim()}”. Tente “loja”, “roleta” ou “jogadores”.
            </p>
          )}
          {visibleAreas.map((area) => (
            <section key={area.title} aria-label={area.title}>
              <p className="gg-section-label mt-5">{area.title}</p>
              <div className="mt-2.5 grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
                {area.tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="gg-panel gg-admin-tile flex items-center gap-3 p-3.5"
                    onClick={() => requestTab(t.id as typeof tab)}
                  >
                    <span className="gg-menu-icon shrink-0">{t.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm leading-tight font-black">{TAB_INFO[t.id as typeof tab].title}</span>
                      <span className="mt-0.5 block text-[11px] leading-snug font-semibold text-[var(--dim)]">{TAB_INFO[t.id as typeof tab].desc}</span>
                    </span>
                    <ChevronRight size={19} className="shrink-0 text-[var(--gold)]" aria-hidden />
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {tab === "jogadores" && (
        <div className="mt-3">
          <label className="sr-only" htmlFor="admin-player-search">Buscar jogador pelo nome</label>
          <input
            id="admin-player-search"
            type="search"
            value={playerQuery}
            onChange={(e) => { setPlayerQuery(e.target.value); setPlayerPage(0); setSelectedId(null); }}
            placeholder="Buscar jogador pelo nome…"
            className={inputCls}
            autoComplete="off"
          />
          <p className="mt-2 text-xs font-bold text-[var(--dim)]">
            {fmtCompact(totalPlayers)} {totalPlayers === 1 ? "jogador" : "jogadores"}{playerQuery.trim() ? ` para “${playerQuery.trim()}”` : ""} · página {Math.min(playerPage + 1, totalPages)} de {totalPages}
          </p>
          {profilesQ.isPending && <p className="mt-2 text-sm font-bold text-[var(--dim)]">Carregando jogadores…</p>}
          <ul className="space-y-2">
            {profiles.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="gg-panel flex w-full items-center gap-3 p-3 text-left"
                  style={selectedId === p.id ? { borderColor: "var(--gold)" } : undefined}
                  onClick={() => setSelectedId(selectedId === p.id ? null : p.id)}
                  aria-expanded={selectedId === p.id}
                  aria-label={`Gerenciar ${p.name}`}
                >
                  <AvatarMini avatarKey={p.avatar} />
                  <span className="min-w-0 flex-1">
                    <span className="block leading-tight font-black break-words">
                      <PlayerName name={p.name} badgeRole={badgeRoleOfProfile(p)} />
                    </span>
                    {(p.id === currentProfileId || p.isOwner || p.role === "admin" || p.bannedPermanent > 0 || p.bannedUntil > Date.now()) && (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {p.id === currentProfileId && <span className="shrink-0 rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-black whitespace-nowrap">VOCÊ</span>}
                        {p.isOwner && <span className="shrink-0 rounded bg-[var(--gold)] px-1.5 py-0.5 text-[10px] font-black whitespace-nowrap text-black">DONO</span>}
                        {!p.isOwner && p.role === "admin" && <span className="shrink-0 rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-black whitespace-nowrap text-white">ADMIN</span>}
                        {(p.bannedPermanent > 0 || p.bannedUntil > Date.now()) && <span className="shrink-0 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-black whitespace-nowrap text-white">BANIDO</span>}
                      </span>
                    )}
                    <span className="block text-xs font-bold text-[var(--dim)]">Nv. {fmtCompact(p.level)} • {fmtCompact(p.wins)} vitórias • {fmtCompact(p.matches)} partidas</span>
                  </span>
                  {isOwner && (
                    <span className="shrink-0 text-right">
                      <span className="flex items-center justify-end gap-1 text-sm font-black text-[var(--gold)]">
                        <Coins size={13} aria-hidden /> <span title={fmt(p.coins)}>{fmtCompact(p.coins)}</span>
                      </span>
                      <span className="flex items-center justify-end gap-1 text-sm font-black text-sky-200">
                        <Gem size={13} aria-hidden /> <span title={fmt(p.gems)}>{fmtCompact(p.gems)}</span>
                      </span>
                    </span>
                  )}
                </button>
                {selectedId === p.id && selected && (
                  <>
                    {isOwner && (
                      <ProfileEditor
                        // v4.9 (auditoria): a key carrega a VERSÃO dos
                        // campos editáveis — refresh com saldo/stats
                        // novos remonta o editor sincronizado, em vez
                        // de manter o saldo velho no campo "definir"
                        // (salvar revertia crédito recém-feito).
                        key={`${p.id}:${selected.coins}:${selected.gems}:${selected.name}:${selected.level}:${selected.xp}:${selected.wins}:${selected.losses}:${selected.matches}:${selected.ballsPotted}`}
                        profile={selected}
                        toast={toast}
                        isCurrent={p.id === currentProfileId}
                        onDeleted={() => setSelectedId(null)}
                        callerId={currentProfileId}
                      />
                    )}
                    <ModerationPanel profile={selected} toast={toast} callerId={currentProfileId} />
                  </>
                )}
              </li>
            ))}
          </ul>
          {!profilesQ.isPending && profiles.length === 0 && (
            <p className="mt-2 text-sm font-bold text-[var(--dim)]">{playerQuery.trim() ? "Nenhum jogador com esse nome." : "Nenhum jogador cadastrado ainda."}</p>
          )}
          {totalPages > 1 && (
            <div className="mt-3 flex items-center justify-between gap-2">
              <button type="button" className="gg-btn-ghost px-4 py-2 text-sm disabled:opacity-40" disabled={playerPage <= 0} onClick={() => { setPlayerPage((x) => Math.max(0, x - 1)); setSelectedId(null); }}>
                Anterior
              </button>
              <span className="text-xs font-black text-[var(--dim)] tabular-nums">{Math.min(playerPage + 1, totalPages)} / {totalPages}</span>
              <button type="button" className="gg-btn-ghost px-4 py-2 text-sm disabled:opacity-40" disabled={playerPage + 1 >= totalPages} onClick={() => { setPlayerPage((x) => x + 1); setSelectedId(null); }}>
                Próxima
              </button>
            </div>
          )}
        </div>
      )}

      {isOwner && tab === "cargos" && <CargosTab toast={toast} callerId={currentProfileId} profiles={cargosProfilesQ.data?.profiles ?? profiles} />}
      {isOwner && tab === "itens" && <ItemsTab toast={toast} catalog={catalogQ.data} callerId={currentProfileId} />}
      {isOwner && tab === "recarga" && <RechargeTab toast={toast} callerId={currentProfileId} />}
      {isOwner && tab === "premium" && <PremiumEditor toast={toast} callerId={currentProfileId} />}
      {isOwner && tab === "frases" && <PhrasesEditor toast={toast} callerId={currentProfileId} />}
      {isOwner && tab === "fragmentos" && <FragmentsTab toast={toast} callerId={currentProfileId} />}
      {isOwner && tab === "avisos" && <NoticesTab toast={toast} callerId={currentProfileId} />}
      {isOwner && tab === "passe" && <PassEditor toast={toast} callerId={currentProfileId} />}
      {isOwner && tab === "liga" && <LeagueEditor toast={toast} callerId={currentProfileId} />}
      {isOwner && tab === "evento" && <EventCenterEditor toast={toast} callerId={currentProfileId} />}
      {isOwner && tab === "economia" && <EconomyTab toast={toast} callerId={currentProfileId} />}
      {tab === "torneios" && <TournamentsTab toast={toast} callerId={currentProfileId} isOwner={isOwner} />}
      {isOwner && tab === "roleta" && <RouletteTab toast={toast} callerId={currentProfileId} />}
      {tab === "seguranca" && (
        <>
          <AntiXitTab callerId={currentProfileId} isOwner={isOwner} />
          <AuditLogSection callerId={currentProfileId} profiles={profiles} />
          {isOwner && <PinChangeSection callerId={currentProfileId} toast={toast} />}
        </>
      )}
      {isOwner && tab === "banco" && <BancoTab callerId={currentProfileId} />}

      </div>

      <p className="mt-6 flex items-start gap-1.5 text-xs leading-relaxed font-semibold text-[var(--dim)]">
        <Check size={14} className="mt-0.5 shrink-0 text-green-400" aria-hidden />
        {isOwner
          ? "Tudo o que você salvar aqui vale na hora: preços e itens novos aparecem na loja, atributos e habilidades novos valem na próxima partida, moedas/diamantes entram direto na carteira do jogador e os preços da Recarga R$ e do Passe de Elite passam a valer para os pedidos novos. Moedas e diamantes continuam virtuais: sem saques — as apostas das partidas ao vivo são em moedas do jogo."
          : "Toda ação sua aqui (banir, desbanir, liberar ou fechar torneio) entra no registro de ações e o dono pode ver. Use o cargo com responsabilidade."}
      </p>
    </div>
  );
}
