// Arte própria dos avatares (pente fino B-V5): antes cada avatar era
// só um ícone Lucide genérico — Raposa era um esquilo, Astronauta um
// foguete, Tubarão um peixe, Dragão uma chama. Agora cada um tem o
// rosto desenhado em SVG (sem emoji, sem imagem externa): orelhas e
// focinho de raposa, capacete com viseira, tubarão com dentes, robô,
// rainha com coroa, caveira, dragão com chifres, gato e leão.
//
// Os componentes aceitam as mesmas props que o AvatarBadge já passa
// para o ícone Lucide (size/strokeWidth/aria-hidden), então entram no
// catálogo no lugar do ícone e aparecem em todo lugar (loja, perfil,
// amigos, placa) sem a UI precisar mudar.

import type { LucideIcon } from "lucide-react";

interface ArtProps {
  size?: number | string;
  strokeWidth?: number | string;
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
}

function wrap(children: React.ReactNode) {
  return function AvatarFace({ size = 48, className }: ArtProps) {
    const px = typeof size === "number" ? size : 48;
    return (
      <svg
        width={px}
        height={px}
        viewBox="0 0 100 100"
        className={className}
        aria-hidden
        style={{ display: "block", filter: "drop-shadow(0 2px 3px rgba(0,0,0,0.45))" }}
      >
        {children}
      </svg>
    );
  };
}

const eye = (cx: number, cy: number, r = 4.2) => (
  <>
    <circle cx={cx} cy={cy} r={r} fill="#14100c" />
    <circle cx={cx + r * 0.35} cy={cy - r * 0.35} r={r * 0.38} fill="#fff" />
  </>
);

/** Raposa: orelhas pontudas laranja, bochechas brancas, focinho fino. */
export const FoxArt = wrap(
  <>
    <path d="M18 38 L12 8 L40 24 Z" fill="#c2410c" />
    <path d="M82 38 L88 8 L60 24 Z" fill="#c2410c" />
    <path d="M20 32 L17 16 L33 25 Z" fill="#431407" />
    <path d="M80 32 L83 16 L67 25 Z" fill="#431407" />
    <path d="M14 40 Q14 20 50 18 Q86 20 86 40 Q86 68 50 92 Q14 68 14 40 Z" fill="#ea580c" />
    <path d="M14 44 Q30 62 50 92 Q70 62 86 44 Q78 74 50 92 Q22 74 14 44 Z" fill="#fff7ed" />
    <path d="M34 66 Q50 58 66 66 Q62 84 50 92 Q38 84 34 66 Z" fill="#ffedd5" />
    {eye(34, 46)}
    {eye(66, 46)}
    <path d="M43 74 Q50 70 57 74 Q54 81 50 82 Q46 81 43 74 Z" fill="#14100c" />
    <path d="M50 82 Q50 87 44 88 M50 82 Q50 87 56 88" stroke="#9a3412" strokeWidth="2.4" fill="none" strokeLinecap="round" />
  </>,
) as unknown as LucideIcon;

/** Astronauta: capacete branco, viseira escura com reflexo e estrelas. */
export const AstroArt = wrap(
  <>
    <circle cx="50" cy="50" r="42" fill="#e8ecf4" />
    <circle cx="50" cy="50" r="42" fill="none" stroke="#94a3b8" strokeWidth="3" />
    <path d="M22 44 Q24 24 50 23 Q76 24 78 44 Q78 68 50 70 Q22 68 22 44 Z" fill="#131c3a" />
    <path d="M28 38 Q34 28 48 27 Q38 34 34 46 Q29 44 28 38 Z" fill="#7dd3fc" opacity="0.75" />
    <circle cx="63" cy="40" r="2.2" fill="#fff" />
    <circle cx="56" cy="55" r="1.7" fill="#f5c542" />
    <circle cx="68" cy="56" r="1.5" fill="#fff" />
    <rect x="34" y="76" width="32" height="9" rx="4.5" fill="#cbd5e1" />
    <circle cx="43" cy="80.5" r="2.6" fill="#ef4444" />
    <circle cx="52" cy="80.5" r="2.6" fill="#22c55e" />
    <circle cx="61" cy="80.5" r="2.6" fill="#38bdf8" />
    <path d="M10 52 Q6 50 8 44" stroke="#f5c542" strokeWidth="4" fill="none" strokeLinecap="round" />
    <path d="M90 52 Q94 50 92 44" stroke="#f5c542" strokeWidth="4" fill="none" strokeLinecap="round" />
  </>,
) as unknown as LucideIcon;

/** Tubarão: cabeça cinza-azulada, barbatana, focinho e dentes. */
export const SharkArt = wrap(
  <>
    <path d="M50 6 L62 30 L40 30 Z" fill="#33566e" />
    <path d="M12 52 Q14 26 50 24 Q86 26 88 52 Q88 78 50 88 Q12 78 12 52 Z" fill="#5b84a3" />
    <path d="M20 60 Q50 78 80 60 Q76 82 50 88 Q24 82 20 60 Z" fill="#e8f2f8" />
    {eye(32, 46, 4.6)}
    {eye(68, 46, 4.6)}
    <path d="M24 38 Q32 33 40 38 M60 38 Q68 33 76 38" stroke="#33566e" strokeWidth="3.4" fill="none" strokeLinecap="round" />
    <path d="M28 66 Q50 78 72 66 Q68 80 50 82 Q32 80 28 66 Z" fill="#7f1d1d" />
    {[34, 43, 52, 61].map((x) => (
      <path key={x} d={`M${x} 70 L${x + 4} 78 L${x + 8} 70 Z`} fill="#fff" />
    ))}
    <path d="M44 56 q2 3 0 6 M56 56 q-2 3 0 6" stroke="#33566e" strokeWidth="2.6" fill="none" strokeLinecap="round" />
  </>,
) as unknown as LucideIcon;

/** Robô: cabeça metálica, antena, olhos de LED e grade da boca. */
export const RobotArt = wrap(
  <>
    <line x1="50" y1="8" x2="50" y2="22" stroke="#94a3b8" strokeWidth="4" strokeLinecap="round" />
    <circle cx="50" cy="8" r="5" fill="#38bdf8" />
    <rect x="8" y="44" width="9" height="20" rx="4" fill="#64748b" />
    <rect x="83" y="44" width="9" height="20" rx="4" fill="#64748b" />
    <rect x="16" y="22" width="68" height="62" rx="14" fill="#c7d2e0" />
    <rect x="16" y="22" width="68" height="62" rx="14" fill="none" stroke="#64748b" strokeWidth="3" />
    <rect x="24" y="34" width="52" height="26" rx="10" fill="#101a2e" />
    <circle cx="38" cy="47" r="6" fill="#22d3ee" />
    <circle cx="62" cy="47" r="6" fill="#22d3ee" />
    <circle cx="40" cy="45" r="2" fill="#fff" />
    <circle cx="64" cy="45" r="2" fill="#fff" />
    {[36, 45, 54, 63].map((x) => (
      <rect key={x} x={x} y="68" width="5" height="9" rx="2" fill="#475569" />
    ))}
    <circle cx="26" cy="30" r="2.4" fill="#f5c542" />
    <circle cx="74" cy="30" r="2.4" fill="#f5c542" />
  </>,
) as unknown as LucideIcon;

/** Rainha: rosto, cabelo escuro e coroa dourada com gemas. */
export const QueenArt = wrap(
  <>
    <path d="M16 92 Q10 40 30 26 L70 26 Q90 40 84 92 Q66 80 50 80 Q34 80 16 92 Z" fill="#3b1230" />
    <ellipse cx="50" cy="54" rx="24" ry="28" fill="#f2c49b" />
    <path d="M26 46 Q28 26 50 25 Q72 26 74 46 Q62 34 50 35 Q38 34 26 46 Z" fill="#3b1230" />
    <path d="M28 26 L24 6 L40 17 L50 2 L60 17 L76 6 L72 26 Z" fill="#f5c542" stroke="#b97f10" strokeWidth="2" strokeLinejoin="round" />
    <circle cx="50" cy="19" r="3.6" fill="#e11d48" />
    <circle cx="35" cy="21" r="2.8" fill="#38bdf8" />
    <circle cx="65" cy="21" r="2.8" fill="#38bdf8" />
    {eye(41, 53, 3.6)}
    {eye(59, 53, 3.6)}
    <path d="M35 46 Q41 43 46 46 M54 46 Q59 43 65 46" stroke="#3b1230" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    <circle cx="34" cy="63" r="4.4" fill="#f9a8d4" opacity="0.8" />
    <circle cx="66" cy="63" r="4.4" fill="#f9a8d4" opacity="0.8" />
    <path d="M43 70 Q50 75 57 70 Q53 78 50 78 Q47 78 43 70 Z" fill="#be123c" />
    <circle cx="50" cy="88" r="4" fill="#38bdf8" stroke="#f5c542" strokeWidth="2" />
  </>,
) as unknown as LucideIcon;

/** Caveira: crânio branco, órbitas escuras com brilho e dentes. */
export const SkullArt = wrap(
  <>
    <path d="M50 6 Q84 6 86 42 Q86 62 72 70 L72 86 Q72 92 66 92 L34 92 Q28 92 28 86 L28 70 Q14 62 14 42 Q16 6 50 6 Z" fill="#ece7da" />
    <path d="M50 6 Q84 6 86 42 Q86 62 72 70 L72 86 Q72 92 66 92 L34 92 Q28 92 28 86 L28 70 Q14 62 14 42 Q16 6 50 6 Z" fill="none" stroke="#a8a29e" strokeWidth="3" />
    <ellipse cx="34" cy="46" rx="10" ry="12" fill="#171310" />
    <ellipse cx="66" cy="46" rx="10" ry="12" fill="#171310" />
    <circle cx="34" cy="48" r="3" fill="#f5c542" />
    <circle cx="66" cy="48" r="3" fill="#f5c542" />
    <path d="M50 56 L44 68 L56 68 Z" fill="#171310" />
    {[38, 46, 54, 62].map((x) => (
      <line key={x} x1={x} y1="78" x2={x} y2="90" stroke="#a8a29e" strokeWidth="3" strokeLinecap="round" />
    ))}
    <path d="M24 26 Q30 16 42 13" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.85" />
  </>,
) as unknown as LucideIcon;

/** Dragão: cabeça verde, chifres dourados, focinho e presas. */
export const DragonArt = wrap(
  <>
    <path d="M26 30 Q12 22 10 6 Q24 10 32 20 Z" fill="#f5c542" />
    <path d="M74 30 Q88 22 90 6 Q76 10 68 20 Z" fill="#f5c542" />
    <path d="M14 44 L4 34 L10 54 Z" fill="#15803d" />
    <path d="M86 44 L96 34 L90 54 Z" fill="#15803d" />
    <path d="M50 14 Q82 14 84 48 Q84 74 66 84 L34 84 Q16 74 16 48 Q18 14 50 14 Z" fill="#16a34a" />
    <path d="M30 66 Q50 58 70 66 Q68 86 50 88 Q32 86 30 66 Z" fill="#bbf7d0" />
    {eye(34, 44, 5)}
    {eye(66, 44, 5)}
    <path d="M24 34 Q34 28 44 34 M56 34 Q66 28 76 34" stroke="#14532d" strokeWidth="4" fill="none" strokeLinecap="round" />
    <circle cx="42" cy="70" r="2.8" fill="#14532d" />
    <circle cx="58" cy="70" r="2.8" fill="#14532d" />
    <path d="M36 80 L40 88 L44 80 M56 80 L60 88 L64 80" fill="#fff" />
    <path d="M42 22 L50 10 L58 22 L54 30 L46 30 Z" fill="#f97316" />
  </>,
) as unknown as LucideIcon;

/** Gato: orelhas, bigodes e focinho rosa. */
export const CatArt = wrap(
  <>
    <path d="M20 36 L14 10 L42 24 Z" fill="#d97706" />
    <path d="M80 36 L86 10 L58 24 Z" fill="#d97706" />
    <path d="M22 30 L19 17 L34 25 Z" fill="#f9a8d4" />
    <path d="M78 30 L81 17 L66 25 Z" fill="#f9a8d4" />
    <ellipse cx="50" cy="56" rx="36" ry="33" fill="#f59e0b" />
    <path d="M38 28 q2 7 0 12 M50 26 q0 8 0 13 M62 28 q-2 7 0 12" stroke="#b45309" strokeWidth="3.4" fill="none" strokeLinecap="round" />
    <ellipse cx="50" cy="72" rx="17" ry="13" fill="#fff7ed" />
    {eye(35, 54, 4.6)}
    {eye(65, 54, 4.6)}
    <path d="M45 67 Q50 64 55 67 Q52 72 50 72 Q48 72 45 67 Z" fill="#ec4899" />
    <path d="M50 72 Q50 77 44 78 M50 72 Q50 77 56 78" stroke="#92400e" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    <path d="M8 62 L28 66 M10 74 L28 72 M92 62 L72 66 M90 74 L72 72" stroke="#fff7ed" strokeWidth="2.6" strokeLinecap="round" />
  </>,
) as unknown as LucideIcon;

/** Leão: juba marrom em volta do rosto dourado. */
export const LionArt = wrap(
  <>
    {Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return (
        <circle
          key={i}
          cx={50 + Math.cos(a) * 34}
          cy={50 + Math.sin(a) * 34}
          r="15"
          fill={i % 2 ? "#92400e" : "#b45309"}
        />
      );
    })}
    <ellipse cx="50" cy="52" rx="29" ry="28" fill="#f2b04e" />
    <ellipse cx="50" cy="66" rx="16" ry="12" fill="#ffedd5" />
    {eye(39, 48, 4.2)}
    {eye(61, 48, 4.2)}
    <path d="M43 62 Q50 58 57 62 Q54 68 50 68 Q46 68 43 62 Z" fill="#7c2d12" />
    <path d="M50 68 Q50 73 44 74 M50 68 Q50 73 56 74" stroke="#92400e" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    <circle cx="30" cy="60" r="4" fill="#f59e0b" opacity="0.7" />
    <circle cx="70" cy="60" r="4" fill="#f59e0b" opacity="0.7" />
  </>,
) as unknown as LucideIcon;
