// Conjunto de bolas em CSS puro (sem Three.js) — separado do
// ItemPreview na v2.79 para a abertura do jogo não baixar o motor 3D
// só por causa deste desenho leve da loja/perfil.
import type { ShopItem } from "./catalog";

/** Pré-visualização de um conjunto de bolas (categoria "bolas"): as 15
 * bolas numeradas nas cores do conjunto, em triângulo como no rack,
 * mais a bola branca. Render DOM (não WebGL): mostra cada número com
 * nitidez e usa exatamente as cores que o engine usa na mesa.
 *
 * O triângulo TEM que caber na altura do card: antes, com size=26, o
 * conteúdo media ~208px dentro de um container de 140px e as bolas
 * 11–15 invadiam o nome do item (bug reportado pelo dono). Agora o
 * tamanho da bola é derivado da altura disponível — `height` é a altura
 * do container e o triângulo é dimensionado para caber inteiro nela
 * (6 bolas de altura + 5 gaps + padding). Sem `height`, usa `size`
 * como antes (o painel de detalhes cresce livre, sem sobreposição).
 * Conjuntos neon (`ballGlow`) ganham brilho com a própria cor, para o
 * Neon ser visivelmente diferente do Clássico. */
export function BallSetDots({ item, size = 30, height }: { item: ShopItem; size?: number; height?: number }) {
  const colors = item.ballColors ?? {};
  const disc = item.ballDisc ?? "#f8f7f2";
  const glow = item.ballGlow === true;
  // espaçamento interno do triângulo: gap-1 (4px) entre as 6 fileiras e
  // py-1 (8px) no total — a altura do conteúdo é 6*size + 28.
  const fitSize = height === undefined ? size : Math.max(12, Math.floor((height - 28) / 6));
  const rows = [[1], [2, 3], [4, 5, 6], [7, 8, 9, 10], [11, 12, 13, 14, 15]];
  const dot = (n: number) => {
    const color = colors[n] ?? "#888";
    const striped = n >= 9;
    return (
      <span
        key={n}
        className="inline-flex shrink-0 items-center justify-center rounded-full font-black"
        style={{
          width: fitSize,
          height: fitSize,
          // número continua grande (pedido do dono), mas o disco
          // encolheu (pente fino B-A4): 68% -> 52% do diâmetro, para a
          // cor/faixa mandar e lisa != listrada de relance
          fontSize: fitSize * 0.48,
          letterSpacing: n >= 10 ? "-0.06em" : undefined,
          color: "#0a0a10",
          background: striped
            ? `linear-gradient(180deg, #ffffff 32%, ${color} 32%, ${color} 68%, #ffffff 68%)`
            : `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.25), rgba(255,255,255,0) 52%), ${color}`,
          border: "1px solid rgba(0,0,0,0.5)",
          boxShadow: glow
            ? `inset -2px -3px 4px rgba(0,0,0,0.3), inset 2px 3px 4px rgba(255,255,255,0.25), 0 0 14px ${color}, 0 0 6px ${color}, 0 0 2px ${color}`
            : "inset -2px -3px 4px rgba(0,0,0,0.35), inset 2px 3px 4px rgba(255,255,255,0.3), 0 1px 3px rgba(0,0,0,0.5)",
        }}
        role="img"
        aria-label={`Bola ${n}`}
      >
        <span
          className="flex items-center justify-center rounded-full"
          style={{ width: fitSize * 0.56, height: fitSize * 0.56, background: disc, lineHeight: 1, border: "1.5px solid rgba(10,10,16,0.55)" }}
        >
          {n}
        </span>
      </span>
    );
  };
  return (
    <div className="flex w-full flex-col items-center justify-center gap-1 py-1" role="img" aria-label={`Conjunto de bolas ${item.name}`}>
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-full"
        style={{
          width: fitSize,
          height: fitSize,
          background: "radial-gradient(circle at 32% 28%, #ffffff, #d8d8de 70%)",
          border: "1px solid rgba(0,0,0,0.5)",
          boxShadow: "inset -2px -3px 4px rgba(0,0,0,0.25), 0 1px 3px rgba(0,0,0,0.5)",
        }}
        aria-label="Bola branca"
      />
      {rows.map((row, i) => (
        <div key={i} className="flex items-center justify-center gap-1">
          {row.map(dot)}
        </div>
      ))}
    </div>
  );
}

