// Arte de loja desenhada (pente fino B-A5/B-V5): molduras com arte
// própria e preview de efeito mostrando o rastro atrás da bola.
//
// - FrameArt: anel desenhado por moldura (diamantes azuis da Dragon,
//   medalha Super Saiyajin com fita, neon, elite, dourada, diamante,
//   prisma, natalina, coroa). A UI usa no card/detalhe/perfil em
//   volta do avatar/foto; `frameArt` no catálogo diz qual arte é.
// - FxTrailPreview: a bola branca com o rastro do efeito atrás dela
//   (forma por efeito: chama, floco, neve, raio, estrela, diamante).
//   "Sem Efeito" mostra a bola com o caminho tracejado vazio e um
//   selo de desligado — nada de bola branca solta confusa.

import type { ShopItem } from "./catalog";
// Moldura VIP GG (Versão 2.92): arte própria gerada para o jogo —
// anel dourado fino e elegante, gemas roxas/azuis, coroa no topo e
// placa "VIP" embaixo (pedido do Tiago), centro transparente para a
// foto aparecer (recorte com alfa, miolo centrado no canvas).
import molduraVip from "../assets/moldura-vip.webp";
// Moldura Neon Roxo GG (v3.0, Lote D): mesma arte premium da VIP —
// anel fino dourado com neon roxo, gemas, coroa e placa "GG",
// centro transparente para a foto aparecer.
import molduraNeonGg from "../assets/moldura-neon-gg.webp";

export type FrameArtKind =
  | "none"
  | "neon"
  | "elite"
  | "gold"
  | "crown"
  | "diamond"
  | "prism"
  | "gems"
  | "medal"
  | "christmas"
  | "vip"
  | "neon-gg";

const GEM_COLORS = ["#38bdf8", "#2563eb", "#7dd3fc", "#1d4ed8"];

/** Anel de moldura desenhado em SVG, para envolver avatar/foto.
 * Renderiza um quadrado de `size` px com o anel nas bordas e o miolo
 * transparente (a UI posiciona o avatar por baixo, centrado). */
export function FrameArt({ kind, size = 96 }: { kind: FrameArtKind; size?: number }) {
  if (kind === "none") return null;
  if (kind === "vip" || kind === "neon-gg") {
    // Arte da Moldura VIP: anel fino com coroa acima e placa VIP
    // abaixo; o miolo transparente é ~61% do canvas, então a imagem
    // entra a 151% da caixa do avatar e centrada nela — o anel fino
    // abraça a borda da foto sem cobrir o rosto e o "VIP" fica
    // legível até em tamanho pequeno.
    return (
      <span aria-hidden style={{ display: "block", position: "relative", width: size, height: size, pointerEvents: "none" }}>
        <img
          src={kind === "vip" ? molduraVip : molduraNeonGg}
          alt=""
          draggable={false}
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: kind === "vip" ? size * 1.51 : size * 1.34,
            height: kind === "vip" ? size * 1.51 : size * 1.34,
            maxWidth: "none",
            transform: "translate(-50%, -50%)",
            filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.55))",
          }}
        />
      </span>
    );
  }
  const ring = (stroke: string, width: number, dash?: string, opacity = 1) => (
    <circle
      cx="50"
      cy="50"
      r="45"
      fill="none"
      stroke={stroke}
      strokeWidth={width}
      strokeDasharray={dash}
      opacity={opacity}
    />
  );
  let art: React.ReactNode = null;
  switch (kind) {
    case "neon":
      art = (
        <>
          {ring("#e879f9", 7, undefined, 0.35)}
          {ring("#e879f9", 3.6)}
          {ring("#fdf4ff", 1.2)}
        </>
      );
      break;
    case "elite":
      art = (
        <>
          {ring("#7c3aed", 6)}
          {ring("#f5c542", 1.8, "4 5")}
          {Array.from({ length: 4 }, (_, i) => {
            const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
            return (
              <path
                key={i}
                d="M0 -6 L4 0 L0 6 L-4 0 Z"
                fill="#f5c542"
                transform={`translate(${50 + Math.cos(a) * 45} ${50 + Math.sin(a) * 45})`}
              />
            );
          })}
        </>
      );
      break;
    case "gold":
    case "crown":
      art = (
        <>
          {ring("#b97f10", 7)}
          {ring("#f5c542", 4.6)}
          {ring("#fff0b3", 1.4)}
          {kind === "crown" && (
            <path
              d="M34 12 L30 0 L42 8 L50 -4 L58 8 L70 0 L66 12 Z"
              fill="#f5c542"
              stroke="#b97f10"
              strokeWidth="1.6"
              strokeLinejoin="round"
              transform="translate(0 6)"
            />
          )}
        </>
      );
      break;
    case "diamond":
      art = (
        <>
          {ring("#a5f3fc", 5)}
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return (
              <path
                key={i}
                d="M0 -7 L5 0 L0 7 L-5 0 Z"
                fill={i % 2 ? "#e0faff" : "#67e8f9"}
                stroke="#0e7490"
                strokeWidth="0.8"
                transform={`translate(${50 + Math.cos(a) * 45} ${50 + Math.sin(a) * 45}) rotate(${(a * 180) / Math.PI + 90})`}
              />
            );
          })}
        </>
      );
      break;
    case "prism":
      art = (
        <>
          <defs>
            <linearGradient id="gg-prism-ring" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="50%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#f472b6" />
            </linearGradient>
          </defs>
          {ring("url(#gg-prism-ring)", 6)}
          {ring("#ffffff", 1.2, undefined, 0.8)}
        </>
      );
      break;
    case "gems":
      // Moldura Dragon de Diamantes: anel de ouro cravejado de diamantes azuis
      art = (
        <>
          {ring("#b97f10", 8)}
          {ring("#f5c542", 5.4)}
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2;
            const big = i % 3 === 0;
            return (
              <g key={i} transform={`translate(${50 + Math.cos(a) * 45} ${50 + Math.sin(a) * 45})`}>
                <path
                  d={`M0 ${big ? -8 : -6} L${big ? 6 : 4.5} 0 L0 ${big ? 8 : 6} L${big ? -6 : -4.5} 0 Z`}
                  fill={GEM_COLORS[i % GEM_COLORS.length]}
                  stroke="#f5c542"
                  strokeWidth="1.4"
                />
                <circle cx="-1.4" cy="-2" r="1.3" fill="#fff" opacity="0.9" />
              </g>
            );
          })}
        </>
      );
      break;
    case "medal":
      // Medalha Super Saiyajin: anel azul elétrico, fita no topo e
      // medalhão dourado com cabelo espetado embaixo
      art = (
        <>
          {ring("#0284c7", 7)}
          {ring("#38bdf8", 4.4)}
          {ring("#e0f2fe", 1.3)}
          <path d="M38 8 L50 20 L62 8 L66 0 L34 0 Z" fill="#1d4ed8" transform="translate(0 2)" />
          <path d="M44 4 L50 14 L56 4" stroke="#f5c542" strokeWidth="3" fill="none" />
          <g transform="translate(50 94)">
            <circle r="13" fill="#f5c542" stroke="#b97f10" strokeWidth="2.4" />
            <path
              d="M-7 4 L-9 -6 L-4 -2 L-3 -10 L1 -3 L4 -11 L6 -3 L10 -7 L8 4 Q0 8 -7 4 Z"
              fill="#facc15"
              stroke="#b97f10"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <circle cx="-3" cy="5" r="1.4" fill="#14100c" />
            <circle cx="3.4" cy="5" r="1.4" fill="#14100c" />
          </g>
        </>
      );
      break;
    case "christmas":
      art = (
        <>
          {ring("#14532d", 8)}
          {ring("#16a34a", 5, "3 4")}
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return (
              <circle
                key={i}
                cx={50 + Math.cos(a) * 45}
                cy={50 + Math.sin(a) * 45}
                r="4"
                fill={i % 2 ? "#f5c542" : "#ef4444"}
                stroke="#14532d"
                strokeWidth="1"
              />
            );
          })}
        </>
      );
      break;
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="-6 -8 112 118"
      aria-hidden
      style={{ display: "block", pointerEvents: "none", overflow: "visible" }}
    >
      {art}
    </svg>
  );
}

export type FxKind = "none" | "fire" | "ice" | "snow" | "bolt" | "star" | "diamond" | "glow" | "crown";

/** Qual forma de partícula cada efeito usa — pelo id do item do
 * catálogo (a cor sozinha não separa gelo/neve/diamante). */
export function fxKindOf(item: Pick<ShopItem, "id" | "fxColor">): FxKind {
  switch (item.id) {
    case "fx-none":
      return "none";
    case "fx-fire":
      return "fire";
    case "fx-ice":
      return "ice";
    case "fx-neve":
      return "snow";
    case "fx-bolt":
      return "bolt";
    case "fx-star":
      return "star";
    case "fx-diamond":
      return "diamond";
    case "fx-coroa-dourada":
      return "crown";
    case "fx-roxo-neon":
      return "glow";
    default:
      return item.fxColor ? "glow" : "none";
  }
}

function trailGlyph(kind: FxKind, x: number, y: number, s: number, color: string, opacity: number) {
  const t = `translate(${x} ${y}) scale(${s})`;
  switch (kind) {
    case "fire":
      return (
        <path
          key={`${x}-${y}`}
          d="M0 -10 Q6 -2 4 4 Q2 9 0 10 Q-2 9 -4 4 Q-6 -2 0 -10 Z"
          fill={color}
          opacity={opacity}
          transform={t}
        />
      );
    case "ice":
      // floco/cristal de gelo: 6 pontas
      return (
        <g key={`${x}-${y}`} transform={t} opacity={opacity} stroke={color} strokeWidth="2.4" strokeLinecap="round">
          <path d="M0 -9 L0 9 M-8 -4.5 L8 4.5 M-8 4.5 L8 -4.5" />
          <circle r="2" fill="#fff" stroke="none" />
        </g>
      );
    case "snow":
      return <circle key={`${x}-${y}`} cx={x} cy={y} r={7 * s} fill="#ffffff" opacity={opacity * 0.95} />;
    case "bolt":
      return (
        <path
          key={`${x}-${y}`}
          d="M3 -11 L-5 2 L0 2 L-3 11 L6 -3 L1 -3 Z"
          fill={color}
          opacity={opacity}
          transform={t}
        />
      );
    case "star":
      return (
        <path
          key={`${x}-${y}`}
          d="M0 -10 L2.6 -3 L10 -3 L4 1.6 L6 9 L0 4.6 L-6 9 L-4 1.6 L-10 -3 L-2.6 -3 Z"
          fill={color}
          opacity={opacity}
          transform={t}
        />
      );
    case "crown":
      // coroa dourada do set GG (v3.0): três pontas com bolinhas
      return (
        <g key={`${x}-${y}`} transform={t} opacity={opacity}>
          <path
            d="M-10 7 L-12 -5 L-5 1 L0 -9 L5 1 L12 -5 L10 7 Z"
            fill={color}
            stroke="#b97f10"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="-12" cy="-7" r="2.2" fill={color} />
          <circle cx="0" cy="-11" r="2.4" fill={color} />
          <circle cx="12" cy="-7" r="2.2" fill={color} />
          <rect x="-10" y="7" width="20" height="3" rx="1.4" fill="#b97f10" />
        </g>
      );
    case "diamond":
      // faísca de 4 pontas (brilho de diamante)
      return (
        <path
          key={`${x}-${y}`}
          d="M0 -11 Q1.6 -1.6 11 0 Q1.6 1.6 0 11 Q-1.6 1.6 -11 0 Q-1.6 -1.6 0 -11 Z"
          fill={color}
          opacity={opacity}
          transform={t}
        />
      );
    default:
      return <circle key={`${x}-${y}`} cx={x} cy={y} r={6 * s} fill={color} opacity={opacity} />;
  }
}

/** Preview de efeito: bola branca rolando com o rastro ANIMADO atrás
 * dela, na forma/cor do efeito (v3.1, pedido do Tiago: "os efeitos
 * das bolas na loja não tão mostrando o efeito" — antes eram
 * pontinhos estáticos fracos). Partículas grandes com brilho fluem
 * para trás e somem em loop (CSS transform/opacity, barato no
 * celular; reduced-motion para tudo). Ocupa a largura do card. */
export function FxTrailPreview({ item, height = 140 }: { item: ShopItem; height?: number }) {
  const kind = fxKindOf(item);
  const color = item.fxColor || "#94a3b8";
  // 10 partículas em duas fileiras (cima/baixo do caminho), tamanhos
  // grandes para ler no cartão pequeno da grade de 2 colunas.
  const steps = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  return (
    <svg
      viewBox="35 -25 250 140"
      style={{ width: "100%", height, display: "block" }}
      role="img"
      aria-label={item.name}
    >
      <defs>
        <radialGradient id={`gg-fx-ball-${item.id}`} cx="35%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="70%" stopColor="#e8e8ee" />
          <stop offset="100%" stopColor="#b9b9c6" />
        </radialGradient>
        <radialGradient id={`gg-fx-halo-${item.id}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={color} stopOpacity="0.55" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* feltro discreto sob o caminho */}
      <ellipse cx="160" cy="108" rx="145" ry="14" fill="#000" opacity="0.35" />
      {kind === "none" ? (
        <>
          <path
            d="M28 70 L196 70"
            stroke="#64748b"
            strokeWidth="3"
            strokeDasharray="2 10"
            strokeLinecap="round"
            opacity="0.8"
          />
          <circle cx="232" cy="70" r="26" fill={`url(#gg-fx-ball-${item.id})`} stroke="rgba(0,0,0,0.4)" />
          <g transform="translate(282 34)">
            <circle r="15" fill="#1e293b" stroke="#64748b" strokeWidth="2.4" />
            <path d="M-8 -8 L8 8" stroke="#f87171" strokeWidth="3.4" strokeLinecap="round" />
          </g>
        </>
      ) : (
        <>
          {/* halo do efeito atrás da bola */}
          <circle cx="238" cy="70" r="52" fill={`url(#gg-fx-halo-${item.id})`} />
          {/* rastro animado: partículas nascem junto da bola, fluem
              para trás crescendo e somem — o efeito de verdade */}
          <g style={{ filter: `drop-shadow(0 0 7px ${color})` }}>
            {steps.map((i) => {
              const lane = i % 2 === 0 ? -1 : 1;
              const y = 70 + lane * (kind === "snow" ? 20 : 13) + Math.sin(i * 1.7) * 5;
              const s = 2.05 - (i % 5) * 0.22;
              return (
                <g
                  key={i}
                  className="gg-fx-particle"
                  style={{ animationDelay: `${(-i * 0.17).toFixed(2)}s` }}
                >
                  {trailGlyph(kind, 226, y, s, color, 1)}
                </g>
              );
            })}
            {/* fileira central, partículas maiores */}
            {[0, 1, 2, 3].map((i) => (
              <g
                key={`c${i}`}
                className="gg-fx-particle"
                style={{ animationDelay: `${(-i * 0.42 - 0.1).toFixed(2)}s` }}
              >
                {trailGlyph(kind, 230, 70 + Math.sin(i * 2.1) * 6, 2.3 - i * 0.3, color, 1)}
              </g>
            ))}
          </g>
          {/* bola branca rolando, anel do efeito em volta */}
          <g className="gg-fx-ball">
            <circle cx="248" cy="70" r="28" fill={`url(#gg-fx-ball-${item.id})`} stroke="rgba(0,0,0,0.4)" />
            <circle cx="248" cy="70" r="28" fill="none" stroke={color} strokeWidth="3.2" opacity="0.9" />
            <circle cx="237" cy="58" r="6.5" fill="#fff" opacity="0.95" />
          </g>
        </>
      )}
    </svg>
  );
}
