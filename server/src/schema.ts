// GG Bilhar — ponto único de entrada do schema do jogo.
//
// O dialeto é escolhido na subida, pelo ambiente:
// - com DATABASE_URL configurada: tabelas pg-core (schema-pg.ts) — o
//   Postgres do Supabase, com os mesmos nomes de tabelas/colunas, os
//   mesmos defaults e os mesmos índices únicos do banco local.
// - sem DATABASE_URL: tabelas sqlite-core (schema-sqlite.ts) — o modo
//   local de sempre, SQLite em disco.
//
// As duas definições produzem os mesmos tipos de modelo no TypeScript
// (Date para os carimbos de tempo, number para o resto), então nenhuma
// ação do jogo muda: o código continua importando `./schema` e usando
// `ctx.db<typeof schema>()` do mesmo jeito nos dois modos. Por isso os
// exports abaixo são anotados com o tipo do schema SQLite — o typecheck
// continua idêntico ao de antes; em modo Postgres o objeto em runtime
// é a tabela pg correspondente.
//
// A decisão é tomada no carregamento do módulo (top-level), antes de
// qualquer ação rodar — e vale também para o build do cliente no
// Render, que carrega este módulo pelo macro actionFields (só importa
// o pg-core, sem abrir conexão nenhuma).

import * as pgSchema from "./schema-pg";
import * as sqliteSchema from "./schema-sqlite";

/** Verdadeiro quando o servidor deve usar o Postgres do Supabase. */
export const usePostgres: boolean =
  (process.env.DATABASE_URL ?? "").trim().length > 0;

const active = usePostgres ? pgSchema : sqliteSchema;

export const profiles = active.profiles as typeof sqliteSchema.profiles;
export const inventory = active.inventory as typeof sqliteSchema.inventory;
export const ledger = active.ledger as typeof sqliteSchema.ledger;
export const missionProgress = active.missionProgress as typeof sqliteSchema.missionProgress;
export const achievements = active.achievements as typeof sqliteSchema.achievements;
export const adClaims = active.adClaims as typeof sqliteSchema.adClaims;
export const itemOverrides = active.itemOverrides as typeof sqliteSchema.itemOverrides;
export const gameSettings = active.gameSettings as typeof sqliteSchema.gameSettings;
export const passProgress = active.passProgress as typeof sqliteSchema.passProgress;
export const purchaseOrders = active.purchaseOrders as typeof sqliteSchema.purchaseOrders;
export const matchmakingQueue = active.matchmakingQueue as typeof sqliteSchema.matchmakingQueue;
export const gameInvites = active.gameInvites as typeof sqliteSchema.gameInvites;
export const securityEvents = active.securityEvents as typeof sqliteSchema.securityEvents;
export const matchHistory = active.matchHistory as typeof sqliteSchema.matchHistory;
export const friends = active.friends as typeof sqliteSchema.friends;
export const likes = active.likes as typeof sqliteSchema.likes;
export const friendMessages = active.friendMessages as typeof sqliteSchema.friendMessages;
export const seasonStats = active.seasonStats as typeof sqliteSchema.seasonStats;
export const seasonRewards = active.seasonRewards as typeof sqliteSchema.seasonRewards;
export const tempItems = active.tempItems as typeof sqliteSchema.tempItems;
export const rouletteState = active.rouletteState as typeof sqliteSchema.rouletteState;
export const tournaments = active.tournaments as typeof sqliteSchema.tournaments;
export const appRewards = active.appRewards as typeof sqliteSchema.appRewards;
export const liveSessions = active.liveSessions as typeof sqliteSchema.liveSessions;
export const sessions = active.sessions as typeof sqliteSchema.sessions;
export const punishments = active.punishments as typeof sqliteSchema.punishments;
export const adSsvReceipts = active.adSsvReceipts as typeof sqliteSchema.adSsvReceipts;
export const adminAuditLog = active.adminAuditLog as typeof sqliteSchema.adminAuditLog;
export const passClaims = active.passClaims as typeof sqliteSchema.passClaims;
export const tournamentStageBonuses =
  active.tournamentStageBonuses as typeof sqliteSchema.tournamentStageBonuses;
export const chestHistory = active.chestHistory as typeof sqliteSchema.chestHistory;
export const cueFragments = active.cueFragments as typeof sqliteSchema.cueFragments;
export const broadcasts = active.broadcasts as typeof sqliteSchema.broadcasts;
export const broadcastDismissals = active.broadcastDismissals as typeof sqliteSchema.broadcastDismissals;
export const chestDrops = active.chestDrops as typeof sqliteSchema.chestDrops;
export const chestDropClaims = active.chestDropClaims as typeof sqliteSchema.chestDropClaims;
