// Artes dos troféus/conquistas (v3.2): emblemas próprios no padrão
// GG (preto profundo, roxo neon, dourado metálico, azul elétrico),
// um por conquista — conquistado aceso, bloqueado em cinza com
// cadeado na UI. Substitui os ícones genéricos da grade de troféus.

import firstWin from "../assets/trofeu-first-win.webp";
import wins10 from "../assets/trofeu-wins-10.webp";
import wins50 from "../assets/trofeu-wins-50.webp";
import pot100 from "../assets/trofeu-pot-100.webp";
import pot500 from "../assets/trofeu-pot-500.webp";
import winHard from "../assets/trofeu-win-hard.webp";
import win9ball from "../assets/trofeu-win-9ball.webp";
import champion from "../assets/trofeu-champion.webp";
import rich5000 from "../assets/trofeu-rich-5000.webp";
import collector5 from "../assets/trofeu-collector-5.webp";
import onlineWins500 from "../assets/trofeu-online-wins-500.webp";
import pot5000 from "../assets/trofeu-pot-5000.webp";
// v3.3 (pedido do dono): trofeu bonito ao lado das Medalhas no
// perfil — taca dourada com coroa, bola 8 e gemas roxas.
import trofeuGg from "../assets/trofeu-gg.webp";

export const TROPHY_ART = trofeuGg;

export const TROPHY_IMAGES: Record<string, string> = {
  "first-win": firstWin,
  "wins-10": wins10,
  "wins-50": wins50,
  "pot-100": pot100,
  "pot-500": pot500,
  "win-hard": winHard,
  "win-9ball": win9ball,
  champion,
  "rich-5000": rich5000,
  "collector-5": collector5,
  "online-wins-500": onlineWins500,
  "pot-5000": pot5000,
};
