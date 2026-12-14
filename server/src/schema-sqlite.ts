// GG Bilhar — persistent local game data.
//
// profiles: one row per locally registered player (name, avatar, level, XP,
// coin balance and career stats). inventory: shop items the player owns and
// which one is equipped per category. ledger: every coin credit/debit, so the
// wallet history is auditable. mission_progress / achievements: per-player
// progress rows. tournaments: demo tournament brackets the player entered.

import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const profiles = sqliteTable("profiles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  // Login local (Versão 2.40): o cadastro pede só nome, e-mail e senha.
  // O e-mail é guardado em minúsculas e a senha NUNCA em texto puro —
  // só o hash SHA-256 dela. Perfis criados antes da 2.40 ficam com os
  // dois campos vazios e continuam entrando pelo perfil salvo no
  // aparelho, como sempre.
  email: text("email").notNull().default(""),
  passwordHash: text("password_hash").notNull().default(""),
  avatar: text("avatar").notNull().default("astro"),
  // The player's own uploaded profile photo, stored as a blob
  // (ctx.blobs); empty means "no photo — show the preset avatar".
  photoBlobKey: text("photo_blob_key").notNull().default(""),
  level: integer("level").notNull().default(1),
  xp: integer("xp").notNull().default(0),
  coins: integer("coins").notNull().default(0),
  gems: integer("gems").notNull().default(0),
  adViews: integer("ad_views").notNull().default(0),
  trialCueUntil: integer("trial_cue_until").notNull().default(0),
  wins: integer("wins").notNull().default(0),
  losses: integer("losses").notNull().default(0),
  matches: integer("matches").notNull().default(0),
  ballsPotted: integer("balls_potted").notNull().default(0),
  // GG AntiXit V1 (Versão 2.19): server-side rate stamps. lastMatchAt is
  // the epoch-ms of the last accepted recordMatch, lastAdAt of the last
  // accepted watchAd — the anti-cheat rejects economy calls that arrive
  // faster than a human can possibly play/watch.
  lastMatchAt: integer("last_match_at").notNull().default(0),
  lastAdAt: integer("last_ad_at").notNull().default(0),
  // GG AntiXit V2 (Versão 2.46): janela de 12h do Assistir e Ganhar.
  // adWindowStart é o epoch-ms do início da janela atual e adsInWindow
  // quantos anúncios premiados o perfil já viu nela (teto: 15/12h).
  adWindowStart: integer("ad_window_start").notNull().default(0),
  adsInWindow: integer("ads_in_window").notNull().default(0),
  // Sistema de banimento (Versão 2.47): strikes acumulados (3 = ban
  // de 7 dias), ban temporário (epoch-ms do fim; 0 = sem ban) e ban
  // permanente (1 = banido para sempre, só o Admin desbane). deviceId
  // é o aparelho que criou a conta (quando o cliente informa) — usado
  // só para detectar evasão de ban (conta nova no mesmo aparelho de
  // uma conta banida), nunca para bloquear sozinho.
  strikes: integer("strikes").notNull().default(0),
  bannedUntil: integer("banned_until").notNull().default(0),
  bannedPermanent: integer("banned_permanent").notNull().default(0),
  deviceId: text("device_id").notNull().default(""),
  lastDaily: text("last_daily").notNull().default(""),
  // Sequência de Login Diária (v2.64, migração 0027/0014): quantos
  // dias seguidos o jogador coletou a recompensa diária. A data da
  // última coleta é last_daily; faltar um dia zera no próximo claim.
  loginStreak: integer("login_streak").notNull().default(0),
  // Liga GG (v2.66, migração 0028/0015; v2.67: temporadas de 30 dias):
  // pontos da liga na temporada atual, id da temporada atual
  // (períodos de 30 dias desde 2027-01-06, quarta-feira, em UTC;
  // 0 = nunca tocado) e o índice da melhor divisão já alcançada
  // (0 = Iniciante).
  leaguePoints: integer("league_points").notNull().default(0),
  leagueSeasonId: integer("league_season_id").notNull().default(-999),
  leagueBestDivision: integer("league_best_division").notNull().default(0),
  // Presença de amigos (v2.76, migração 0029/0016): epoch-ms da última
  // atividade autenticada no jogo. Online = atividade nos últimos
  // 2 minutos; só amigos veem esse status (getFriends).
  lastSeenAt: integer("last_seen_at").notNull().default(0),
  // Cargo (v2.77, migração 0030/0017): 'player' comum ou 'admin'
  // (staff com painel limitado). O dono NÃO mora aqui: ele continua
  // sendo ADMIN_EMAIL/primeiro perfil (isOwnerProfile) e vale acima
  // de qualquer cargo — ninguém vira dono por esta coluna.
  role: text("role").notNull().default("player"),
  // Quando o cargo foi dado (epoch-ms; 0 = sem cargo) — o salário
  // mensal de admin só cai a partir do dia 1º do mês seguinte.
  roleGrantedAt: integer("role_granted_at").notNull().default(0),
  // Loja Premium (v2.91, migração 0031/0018): VIP GG (epoch-ms do fim;
  // 0 = sem VIP; renovar estende), dia da última coleta dos diamantes
  // diários do VIP, Pacote Iniciante já comprado (1 = nunca mais) e
  // baús GG guardados (comprados/ganhados, ainda não abertos).
  vipUntil: integer("vip_until").notNull().default(0),
  vipDailyDay: text("vip_daily_day").notNull().default(""),
  starterPackClaimed: integer("starter_pack_claimed").notNull().default(0),
  chestCount: integer("chest_count").notNull().default(0),
  // Frases rápidas equipadas (v2.93, migração 0032/0019): JSON com até
  // 5 ids de frase; vazio = as grátis padrão. As compradas moram no
  // inventário como itemId "frase-<id>".
  quickPhrases: text("quick_phrases").notNull().default(""),
  equippedCue: text("equipped_cue").notNull().default("cue-classic"),
  equippedTable: text("equipped_table").notNull().default("table-blue"),
  equippedEffect: text("equipped_effect").notNull().default("fx-none"),
  equippedFrame: text("equipped_frame").notNull().default("frame-none"),
  // Conjunto de bolas equipado (categoria "bolas", lote 2026-12-08).
  equippedBalls: text("equipped_balls").notNull().default("balls-classic"),
  // Conta apagada pelo Admin (migração 0025, M1): o perfil é marcado,
  // anonimizado e nunca mais entra — mas o ledger e o histórico de
  // punições/eventos são preservados para auditoria. loadProfileRaw
  // recusa perfis com deleted = 1.
  deleted: integer("deleted").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  // E-mail único (migração 0025, M6): índice parcial — só vale para
  // e-mails não vazios, porque os perfis legados (pré-2.40) têm
  // email = "" e não podem travar o índice entre si.
  uniqueIndex("profiles_email_uq").on(t.email).where(sql`${t.email} <> ''`),
]);

export const inventory = sqliteTable("inventory", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  itemId: text("item_id").notNull(),
  acquiredAt: integer("acquired_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [uniqueIndex("inventory_profile_item_uq").on(t.profileId, t.itemId)]);

export const ledger = sqliteTable("ledger", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  delta: integer("delta").notNull(),
  reason: text("reason").notNull(),
  balanceAfter: integer("balance_after").notNull(),
  // Moeda da movimentação (migração 0025, M4): "coins" ou "gems".
  // Antes, a mesma coluna balanceAfter carregava moedas ou gemas
  // conforme o reason — agora a moeda é explícita e o balanceAfter é
  // sempre o saldo DAQUELA moeda.
  currency: text("currency").notNull().default("coins"),
  // Idempotência (migração 0025, M4): identificador único por
  // operação (ex.: "perfil:missao:id:periodo"). Replays com a mesma
  // chave viram erro de índice único em vez de segunda linha.
  idempotencyKey: text("idempotency_key"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  uniqueIndex("ledger_idempotency_uq")
    .on(t.idempotencyKey)
    .where(sql`${t.idempotencyKey} IS NOT NULL`),
]);

export const missionProgress = sqliteTable("mission_progress", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  missionId: text("mission_id").notNull(),
  periodKey: text("period_key").notNull(),
  progress: integer("progress").notNull().default(0),
  claimed: integer("claimed").notNull().default(0),
});

export const achievements = sqliteTable("achievements", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  achievementId: text("achievement_id").notNull(),
  unlockedAt: integer("unlocked_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [uniqueIndex("achievements_profile_ach_uq").on(t.profileId, t.achievementId)]);

export const adClaims = sqliteTable("ad_claims", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  tier: text("tier").notNull(),
  claimedAt: integer("claimed_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [uniqueIndex("ad_claims_profile_tier_uq").on(t.profileId, t.tier)]);

// Admin panel: item_overrides holds the owner's edits to the shop catalog —
// a full ShopItem JSON in `data` for edited or brand-new items, or
// removed = 1 (data null) for items taken out of the shop. game_settings
// holds editable economy numbers (starting coins, daily reward, ...).
export const itemOverrides = sqliteTable("item_overrides", {
  itemId: text("item_id").primaryKey(),
  data: text("data"),
  removed: integer("removed").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const gameSettings = sqliteTable("game_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// Passe de Elite: one row per profile and season. Points come from finished
// matches; claimedFree / claimedElite are JSON arrays of tier numbers whose
// rewards were already collected on each track.
export const passProgress = sqliteTable("pass_progress", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  season: text("season").notNull().default("temporada-1"),
  points: integer("points").notNull().default(0),
  eliteOwned: integer("elite_owned").notNull().default(0),
  claimedFree: text("claimed_free").notNull().default("[]"),
  claimedElite: text("claimed_elite").notNull().default("[]"),
});

// Real-money recharge orders (Versão 2.2): created from the Área de
// Recarga when a player taps "Comprar" on a BRL-priced pack or the Elite
// Pass. An order starts as "aguardando_pagamento" and only credits its
// moedas/diamantes when it flips to "pago" — which happens through the
// payment provider's confirmation once the owner connects the payment
// API keys (see adminConfirmOrder, the manual stand-in until then).
export const purchaseOrders = sqliteTable("purchase_orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  kind: text("kind", { enum: ["gemas", "moedas", "passe-elite", "vip", "pacote-iniciante"] }).notNull(),
  packId: text("pack_id").notNull().default(""),
  title: text("title").notNull(),
  amountCents: integer("amount_cents").notNull(),
  gems: integer("gems").notNull().default(0),
  coins: integer("coins").notNull().default(0),
  status: text("status", {
    enum: ["aguardando_pagamento", "pago", "cancelado"],
  })
    .notNull()
    .default("aguardando_pagamento"),
  // Entrega automática InfinitePay (Versão 2.42): when the Checkout API
  // is connected (INFINITE_PAY_API_KEY in the hosting environment), the
  // order is created at InfinitePay with our own order_nsu and the
  // per-order checkout link the API returns is stored here — the player
  // pays on THAT link instead of the owner's shared manual link, and the
  // payment is later confirmed with payment_check by order_nsu before
  // anything is credited. transaction_nsu / capture_method record what
  // the confirmed payment_check answered. All four stay empty for
  // manual-link orders, which keep working exactly as before.
  checkoutUrl: text("checkout_url").notNull().default(""),
  orderNsu: text("order_nsu").notNull().default(""),
  transactionNsu: text("transaction_nsu").notNull().default(""),
  captureMethod: text("capture_method").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Online matchmaking (Versão 2.14): one row per player currently looking
// for a match. A player joins with a mode; the server pairs two waiting
// players of the same mode whose levels differ by at most 10 (the level
// snapshot is taken from the profile at join time). updated_at is the
// heartbeat — rows gone quiet are treated as gone. When a pair forms,
// both rows flip to "matched" and name each other in opponent_profile_id
// until one of them leaves (which frees the other back to "waiting").
export const matchmakingQueue = sqliteTable("matchmaking_queue", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  mode: text("mode", { enum: ["8ball", "9ball"] }).notNull(),
  level: integer("level").notNull(),
  status: text("status", { enum: ["waiting", "matched"] })
    .notNull()
    .default("waiting"),
  opponentProfileId: integer("opponent_profile_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [uniqueIndex("matchmaking_queue_profile_uq").on(t.profileId)]);

// Friend invites (Versão 2.15): a player creates an invite with a short
// code (6 characters) for a mode and shares the code with a friend. The
// invite waits until the friend accepts it with their own profile —
// accepting pairs the two directly in the matchmaking queue as
// "matched" with each other, bypassing the ±10 level window because it
// is a direct friend invite, not a public search. Invites expire after
// 30 minutes; expired rows flip to "expired" lazily when read.
export const gameInvites = sqliteTable("game_invites", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull(),
  inviterProfileId: integer("inviter_profile_id").notNull(),
  mode: text("mode", { enum: ["8ball", "9ball"] }).notNull(),
  status: text("status", { enum: ["waiting", "accepted", "expired", "cancelled"] })
    .notNull()
    .default("waiting"),
  guestProfileId: integer("guest_profile_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  expiresAt: integer("expires_at").notNull(),
}, (t) => [uniqueIndex("game_invites_code_uq").on(t.code)]);

// GG AntiXit V1 (Versão 2.19): every blocked cheat attempt is written
// here — scripted match farming, ad-view spam, replayed tournament
// stage bonuses, fake champion claims, double daily claims. The owner
// reads the log in the Painel Admin (AntiXit tab); nothing is silently
// dropped, so an honest player hitting a guard by accident is visible.
export const securityEvents = sqliteTable("security_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id"),
  kind: text("kind").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Match history (Versão 2.22): one row per finished, server-recorded
// match — the profile screen's "Histórico de partidas". Written by
// recordMatch only, with the rewards that match actually paid, so the
// history can never disagree with the wallet.
export const matchHistory = sqliteTable("match_history", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  mode: text("mode").notNull(),
  won: integer("won").notNull().default(0),
  difficulty: text("difficulty").notNull().default("medio"),
  opponentName: text("opponent_name").notNull().default(""),
  ballsPotted: integer("balls_potted").notNull().default(0),
  coinsEarned: integer("coins_earned").notNull().default(0),
  xpEarned: integer("xp_earned").notNull().default(0),
  // GG AntiXit V2 (Versão 2.46): prova de torneio. Quando a partida é
  // uma fase de torneio, guarda o id do torneio e a fase (quarters,
  // semis, final). updateTournament só coroa campeão com uma linha
  // final vencida aqui — o chaveamento enviado pelo cliente não basta.
  tournamentId: integer("tournament_id"),
  tournamentStage: text("tournament_stage"),
  // Rank Global (Versão 2.48): origem da partida — "ia" (contra a IA),
  // "online" (ao vivo contra outro usuário) ou "local" (dois jogadores
  // no mesmo aparelho). Só "online" alimenta o Rank Global.
  origin: text("origin").notNull().default("ia"),
  // Card de perfil (Versão 2.55): o adversário de uma partida online,
  // para abrir o card dele a partir do histórico. Nulo nas partidas
  // contra a IA / locais e nas partidas antigas.
  opponentProfileId: integer("opponent_profile_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
// profiles (profile_id added friend_profile_id). The friends screen
// lists them with their real stats; challenging a friend reuses the
// existing invite-code flow — no fake multiplayer is implied, the row
// is a contact list, not a live connection.
export const friends = sqliteTable("friends", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  friendProfileId: integer("friend_profile_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [uniqueIndex("friends_profile_friend_uq").on(t.profileId, t.friendProfileId)]);

// Likes de perfil (Versão 2.55): popularidade — uma conta só pode
// curtir outra uma única vez. O índice único (liker, liked) é a
// garantia no banco: curtir de novo (mesmo concorrente) não duplica.
// Descurtir apaga a linha; curtir de novo recria. Nunca o próprio perfil.
// Chat entre amigos (Versão 2.77): conversa 1 a 1 fora da partida.
// Só quem é amigo (em qualquer direção da lista) pode ler/mandar —
// a regra mora nas ações (getChatMessages/sendChatMessage), aqui é
// só o armazenamento: remetente, destinatário, texto, quando foi
// enviada e quando foi lida (0 = não lida, alimenta o selo).
export const friendMessages = sqliteTable("friend_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  senderProfileId: integer("sender_profile_id").notNull(),
  recipientProfileId: integer("recipient_profile_id").notNull(),
  body: text("body").notNull(),
  createdAt: integer("created_at").notNull().default(0),
  readAt: integer("read_at").notNull().default(0),
}, (t) => [
  index("friend_messages_pair_idx").on(t.senderProfileId, t.recipientProfileId, t.id),
  index("friend_messages_recipient_idx").on(t.recipientProfileId, t.readAt),
]);

export const likes = sqliteTable("likes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  likerProfileId: integer("liker_profile_id").notNull(),
  likedProfileId: integer("liked_profile_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [uniqueIndex("likes_liker_liked_uq").on(t.likerProfileId, t.likedProfileId)]);

// Rank Global (Versão 2.31): per-season (calendar month, "YYYY-MM")
// stats fed by recordMatch — season wins and season XP are what the two
// global boards rank (top 100), so a new month really does start every
// player from zero without touching career level/wins.
export const seasonStats = sqliteTable("season_stats", {
  season: text("season").notNull(),
  profileId: integer("profile_id").notNull(),
  wins: integer("wins").notNull().default(0),
  xp: integer("xp").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.season, t.profileId] })]);

// One row per paid-out podium place when a season settles: the medal
// the player earned (shown in the profile's Medalhas e Troféus), the
// coins it paid and the temporary item it granted. The unique index
// makes settlement idempotent — a season's podium is paid exactly once.
export const seasonRewards = sqliteTable("season_rewards", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  season: text("season").notNull(),
  board: text("board").notNull(), // "nivel" | "vitorias"
  place: integer("place").notNull(), // 1..3
  coins: integer("coins").notNull().default(0),
  tempItemId: text("temp_item_id").notNull().default(""),
  createdAt: integer("created_at").notNull().default(0),
}, (t) => [uniqueIndex("season_rewards_season_board_place_uq").on(t.season, t.board, t.place)]);

// Temporary items: granted by the monthly ranking settlement (and
// usable/equippable exactly like owned items) until expires_at
// (epoch ms). Expired rows simply stop counting as owned.
export const tempItems = sqliteTable("temp_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  itemId: text("item_id").notNull(),
  expiresAt: integer("expires_at").notNull(),
  source: text("source").notNull().default(""),
  createdAt: integer("created_at").notNull().default(0),
}, (t) => [uniqueIndex("temp_items_profile_item_uq").on(t.profileId, t.itemId)]);

// Roleta de Prêmios (Versão 2.35): one row per profile with everything
// the prize wheel needs — the spin balance, the day the daily free spin
// was claimed, the play seconds banked toward the next hourly spin (and
// the last heartbeat stamp they were measured from), the 12-hour ad
// window (start + views inside it, max 15) and the AntiXit rate stamps
// for roulette ads and spins. The prize table itself (amounts and
// chance percentages) is owner-edited data in game_settings
// ("rouletteConfig"), not a table.
export const rouletteState = sqliteTable("roulette_state", {
  profileId: integer("profile_id").primaryKey(),
  spins: integer("spins").notNull().default(0),
  dailyDay: text("daily_day").notNull().default(""),
  playSeconds: integer("play_seconds").notNull().default(0),
  lastTickAt: integer("last_tick_at").notNull().default(0),
  adsWindowStart: integer("ads_window_start").notNull().default(0),
  adsInWindow: integer("ads_in_window").notNull().default(0),
  lastAdAt: integer("last_ad_at").notNull().default(0),
  lastSpinAt: integer("last_spin_at").notNull().default(0),
});

export const tournaments = sqliteTable("tournaments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // Versão 2.48: o torneio virou EVENTO, não mais uma chave solo
  // contra bots — profile_id é o dono/Staff que criou o torneio.
  profileId: integer("profile_id").notNull(),
  name: text("name").notNull(),
  // prize (legado) espelha prize_coins para compatibilidade.
  prize: integer("prize").notNull(),
  // Premiação configurável (Versão 2.48): moedas + diamantes + item
  // do catálogo — qualquer combinação, inclusive só item. O campeão
  // recebe exatamente o que estiver aqui no momento da coroação.
  prizeCoins: integer("prize_coins").notNull().default(5000),
  prizeGems: integer("prize_gems").notNull().default(0),
  prizeItemId: text("prize_item_id"),
  // Acesso por evento/rank (Versão 2.48): nível mínimo para entrar
  // (null = sem exigência) e lista de convidados (JSON de profileIds;
  // vazia = aberto a quem cumpre o rank).
  minLevel: integer("min_level"),
  invitedIds: text("invited_ids").notNull().default("[]"),
  // Data do evento (texto ISO "AAAA-MM-DD", null = sem data marcada).
  eventDate: text("event_date"),
  // Ciclo do evento (Versão 2.48): draft (criado, fechado — ninguém
  // entra nem vê a sala aberta) → open (liberado pelo Staff, com
  // inscrições) → active (8 vagas cheias, partidas rolando) →
  // finished (campeão coroado) / cancelled (encerrado sem campeão).
  status: text("status", { enum: ["draft", "open", "active", "finished", "cancelled"] })
    .notNull()
    .default("draft"),
  bracket: text("bracket").notNull().default("[]"),
  // GG AntiXit V1: JSON array of tournament stages whose recordMatch
  // bonus was already paid ("quarters" / "semis") — a stage bonus can
  // never be collected twice for the same tournament.
  paidStages: text("paid_stages").notNull().default("[]"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Bônus do app (Versão 2.44): uma linha por recompensa de 30 diamantes
// por jogar no aplicativo (APK) — nunca duas para o mesmo perfil e
// nunca duas para o mesmo aparelho. Os dois índices únicos transformam
// uma segunda tentativa (mesmo perfil, outra conta no mesmo aparelho,
// ou duas chamadas ao mesmo tempo) num erro em vez de num segundo
// pagamento; a ação claimAppReward consulta antes e devolve
// alreadyClaimed em vez de pagar de novo.
export const appRewards = sqliteTable("app_rewards", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  deviceId: text("device_id").notNull(),
  claimedAt: integer("claimed_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  uniqueIndex("app_rewards_profile_uq").on(t.profileId),
  uniqueIndex("app_rewards_device_uq").on(t.deviceId),
]);

// Partidas ao vivo (Versão 2.45): uma linha por sessão de multiplayer
// de verdade entre dois perfis. O estado autoritativo da partida
// (bolas, grupos, turno, bola na mão, vencedor, heartbeats) vive como
// JSON em `state` (ver server/src/live.ts); as colunas fora dele são
// o que as consultas precisam sem abrir o JSON: quem joga, o status,
// de quem é o turno, a versão (concorrência otimista no submitShot),
// o prazo do turno e o vencedor. Uma sessão por par+modo por vez é
// garantida na criação (select + insert em transação); sessões
// encerradas ficam no histórico e nunca bloqueiam uma nova.
export const liveSessions = sqliteTable("live_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  pairKey: text("pair_key").notNull(),
  mode: text("mode", { enum: ["8ball", "9ball"] }).notNull(),
  playerAId: integer("player_a_id").notNull(),
  playerBId: integer("player_b_id").notNull(),
  status: text("status", { enum: ["waiting", "playing", "finished", "abandoned"] })
    .notNull()
    .default("waiting"),
  turnProfileId: integer("turn_profile_id").notNull(),
  version: integer("version").notNull().default(1),
  turnDeadlineMs: integer("turn_deadline_ms").notNull().default(0),
  winnerProfileId: integer("winner_profile_id"),
  state: text("state").notNull().default("{}"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Sessões de login (Versão 2.46): uma linha por login ativo. O cliente
// recebe o token cru uma única vez (em createProfile/loginProfile) e o
// guarda no aparelho; no servidor só vive o hash SHA-256 dele. As ações
// de Admin exigem o token do dono — o id do perfil sozinho não prova
// mais nada, então ninguém vira admin só por descobrir o id do dono.
export const sessions = sqliteTable("sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [uniqueIndex("sessions_token_uq").on(t.tokenHash)]);

// Sistema de banimento (Versão 2.47): uma linha por punição aplicada
// a um perfil — strike, ban temporário ou ban permanente. `active` só
// vale para bans (1 = ban em vigor); strikes nascem com active 0, são
// só o histórico que levou ao ban. `evidence` é o resumo do evento que
// disparou (ação + payload resumido, nunca senha nem token). O ban em
// vigor também vive nas colunas do perfil (banned_until /
// banned_permanent) para a checagem ser uma leitura só; esta tabela é
// o histórico que o Admin lê e o que decide reincidência.
export const punishments = sqliteTable("punishments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  type: text("type", { enum: ["strike", "ban_temporario", "ban_permanente"] }).notNull(),
  reason: text("reason").notNull().default(""),
  evidence: text("evidence").notNull().default(""),
  appliedBy: text("applied_by", { enum: ["sistema", "admin"] }).notNull().default("sistema"),
  active: integer("active").notNull().default(0),
  expiresAt: integer("expires_at").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Recibos de SSV de anúncios (Versão 2.47): uma linha por callback
// de servidor-para-servidor aceito (AdMob/Unity). O hash da assinatura
// é único: um callback repetido (replay) vira erro em vez de um
// segundo crédito. Sem as chaves configuradas no servidor, nada chega
// aqui — o endpoint verifyAdReward nem credita.
export const adSsvReceipts = sqliteTable("ad_ssv_receipts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  provider: text("provider").notNull(),
  signatureHash: text("signature_hash").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [uniqueIndex("ad_ssv_receipts_sig_uq").on(t.signatureHash)]);

// Auditoria do Painel Admin (migração 0025, M1): uma linha por ação de
// Admin que mexe em conta alheia — quem fez, o quê, em quem, com
// quais valores e quando. O dono lê em adminListAuditLog. Nunca é
// apagada por adminResetProfile/adminDeleteProfile.
export const adminAuditLog = sqliteTable("admin_audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  adminProfileId: integer("admin_profile_id").notNull(),
  action: text("action").notNull(),
  targetProfileId: integer("target_profile_id"),
  detail: text("detail").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Resgates do Passe de Elite (migração 0025, C2): uma linha por
// recompensa resgatada (perfil, temporada, nível, trilha). O índice
// único transforma um segundo claim concorrente do mesmo nível num
// erro em vez de num segundo pagamento — o JSON claimedFree /
// claimedElite em pass_progress continua existindo como espelho de
// leitura, mas a trava é esta tabela (a inserção acontece ANTES de
// creditar).
export const passClaims = sqliteTable("pass_claims", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  season: text("season").notNull(),
  tier: integer("tier").notNull(),
  track: text("track").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  uniqueIndex("pass_claims_uq").on(t.profileId, t.season, t.tier, t.track),
]);

// Bônus de fase de torneio (migração 0025, C2): uma linha por bônus de
// fase pago (torneio, perfil, fase). O antigo paidStages (JSON global
// por torneio) pagava só o primeiro vencedor de cada fase e perdia a
// corrida entre dois vencedores; aqui cada jogador tem a sua linha e
// o índice único garante um pagamento por jogador e fase.
export const tournamentStageBonuses = sqliteTable("tournament_stage_bonuses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tournamentId: integer("tournament_id").notNull(),
  profileId: integer("profile_id").notNull(),
  stage: text("stage").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [
  uniqueIndex("tournament_stage_bonuses_uq").on(t.tournamentId, t.profileId, t.stage),
]);

// Baú GG (v2.91, migração 0031/0018): histórico de aberturas — o
// sorteio é do servidor e cada abertura fica registrada (prêmio,
// item e se o duplicado virou moedas/diamantes).
export const chestHistory = sqliteTable("chest_history", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  prizeKind: text("prize_kind").notNull(),
  prizeLabel: text("prize_label").notNull().default(""),
  amount: integer("amount").notNull().default(0),
  itemId: text("item_id").notNull().default(""),
  converted: integer("converted").notNull().default(0),
  createdAt: integer("created_at").notNull().default(0),
});

// Fragmentos de tacos (v3.2, migração 0034): saldo de fragmentos por
// jogador e taco. Só o servidor credita (roleta, drop online, baú,
// missões/evento) e só o forjar debita, atomicamente.
export const cueFragments = sqliteTable("cue_fragments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id").notNull(),
  cueId: text("cue_id").notNull(),
  amount: integer("amount").notNull().default(0),
  updatedAt: integer("updated_at").notNull().default(0),
}, (t) => [
  uniqueIndex("cue_fragments_profile_cue_uq").on(t.profileId, t.cueId),
]);

// Avisos globais + Baú drop (migração 0035): o dono manda um aviso
// (título+mensagem) que aparece para todos até expirar ou ele encerrar;
// quem fecha não vê de novo (broadcast_dismissals, um por jogador).
// O baú drop é o baú flutuante com prêmio e tempo no ar: um resgate
// por jogador (índice único), quantidade total opcional (0 = sem
// limite) e claimed_count incrementado atomicamente no resgate —
// acabou a quantidade, some para todos. Só o dono cria/encerra.
export const broadcasts = sqliteTable("broadcasts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  message: text("message").notNull(),
  createdBy: integer("created_by").notNull(),
  createdAt: integer("created_at").notNull().default(0),
  expiresAt: integer("expires_at").notNull().default(0),
  endedAt: integer("ended_at").notNull().default(0),
});

export const broadcastDismissals = sqliteTable("broadcast_dismissals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  broadcastId: integer("broadcast_id").notNull(),
  profileId: integer("profile_id").notNull(),
  dismissedAt: integer("dismissed_at").notNull().default(0),
}, (t) => [
  uniqueIndex("broadcast_dismissals_uq").on(t.broadcastId, t.profileId),
]);

export const chestDrops = sqliteTable("chest_drops", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // coins | gems | item | fragment | vip-days | phrase | chest
  rewardKind: text("reward_kind").notNull(),
  rewardAmount: integer("reward_amount").notNull().default(0),
  // item do catálogo / taco de fragmentos / frase rápida ("" nos demais)
  rewardItemId: text("reward_item_id").notNull().default(""),
  // 0 = ilimitado (todo mundo pode pegar enquanto estiver no ar)
  totalQuantity: integer("total_quantity").notNull().default(0),
  claimedCount: integer("claimed_count").notNull().default(0),
  createdBy: integer("created_by").notNull(),
  createdAt: integer("created_at").notNull().default(0),
  expiresAt: integer("expires_at").notNull().default(0),
  endedAt: integer("ended_at").notNull().default(0),
});

export const chestDropClaims = sqliteTable("chest_drop_claims", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  dropId: integer("drop_id").notNull(),
  profileId: integer("profile_id").notNull(),
  claimedAt: integer("claimed_at").notNull().default(0),
}, (t) => [
  uniqueIndex("chest_drop_claims_uq").on(t.dropId, t.profileId),
]);
