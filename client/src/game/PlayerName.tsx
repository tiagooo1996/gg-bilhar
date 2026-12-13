// Nome de jogador com cargo (v2.77, pedido do Tiago):
// - dono: nome VERMELHO + selo de verificação ✓
// - admin/staff: nome AMARELO + selo de verificação ✓
// - jogador comum: nome normal, sem selo
// O selo é um desenho vetorial (selo recortado estilo rede social com
// o ✓ dentro), pequeno e legível — nunca emoji. O nome continua
// completo: o selo é shrink-0 e quem chama mantém o nome com
// break-words/truncate conforme a tela.

import { tr } from "../i18n";

export type BadgeRole = "owner" | "admin" | "player";

export function badgeRoleOfProfile(p: {
  isOwner?: boolean;
  role?: string;
  badgeRole?: BadgeRole;
}): BadgeRole {
  if (p.badgeRole) return p.badgeRole;
  if (p.isOwner) return "owner";
  return p.role === "admin" ? "admin" : "player";
}

export function VerifiedBadge({ role, size = 14 }: { role: BadgeRole; size?: number }) {
  if (role === "player") return null;
  const fill = role === "owner" ? "#e11d2e" : "#ffd21f";
  const check = role === "owner" ? "#ffffff" : "#3a2a00";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className="inline-block shrink-0 align-[-2px]"
      role="img"
      aria-label={role === "owner" ? tr("Dono verificado") : tr("Admin verificado")}
      style={{ filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.45))" }}
    >
      <path
        fill={fill}
        d="M12 1.7l2.5 2 3.1-.5 1 3 3 1-.5 3.1 2 2.5-2 2.5.5 3.1-3 1-1 3-3.1-.5-2.5 2-2.5-2-3.1.5-1-3-3-1 .5-3.1-2-2.5 2-2.5L2.9 7.2l3-1 1-3 3.1.5z"
      />
      <path
        fill="none"
        stroke={check}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M8.2 12.4l2.6 2.6 5-5.4"
      />
    </svg>
  );
}

export function PlayerName({
  name,
  badgeRole = "player",
  className = "",
  badgeSize = 14,
  vip = false,
}: {
  name: string;
  badgeRole?: BadgeRole;
  className?: string;
  badgeSize?: number;
  vip?: boolean;
}) {
  const color =
    badgeRole === "owner" ? "#ff4d4d" : badgeRole === "admin" ? "#ffd21f" : undefined;
  return (
    <span className={className} style={color ? { color } : undefined}>
      {name}
      {badgeRole !== "player" && (
        <>
          {" "}
          <VerifiedBadge role={badgeRole} size={badgeSize} />
        </>
      )}
      {vip && (
        <>
          {" "}
          <span
            className="inline-block shrink-0 rounded px-1 align-[1px] text-[9px] font-black tracking-wide"
            style={{ background: "linear-gradient(135deg,#f5c542,#b45309)", color: "#1a1000" }}
            aria-label={tr("Jogador VIP GG")}
          >
            VIP
          </span>
        </>
      )}
    </span>
  );
}
