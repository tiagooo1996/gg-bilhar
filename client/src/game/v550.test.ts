// GG Bilhar v5.5 — Tiago (print v5.4): "Foto não se encaixa na
// moldura, as bolas parece que tem 2 na mesma bola".
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const engine = readFileSync(join(root, "game/engine.ts"), "utf8");

describe("v5.5 foto na moldura e número único na bola", () => {
  test("rodapé v5.5", () => {
    expect(app).toContain("GG Bilhar v5.8</p>");
  });
  test("esfera sem número impresso: um número só, o do cap", () => {
    const sphere = engine.slice(
      engine.indexOf("function makeBallTexture"),
      engine.indexOf("function makeBallCapTexture"),
    );
    expect(sphere).not.toContain("fillText");
    expect(sphere).not.toContain("[128, 384]");
    const cap = engine.slice(engine.indexOf("function makeBallCapTexture"));
    expect(cap).toContain("fillText(String(n), 128, 134, 118)");
  });
  test("AvatarBadge: com moldura a foto recorta em círculo e a arte centra exata", () => {
    expect(app).toContain('const badgeRadius = framed ? "50%" : undefined;');
    expect(app).toContain("Math.round(size * 1.08)");
    expect(app).toContain('transform: "translate(-50%, -50%)"');
  });
  test("placa da partida: foto circular dentro do anel VIP, margem reservada", () => {
    expect(app).toContain('<FrameArt kind="vip" size={35} />');
    expect(app).toContain('margin: isP0 && profile.equippedFrame === "frame-vip" ? "4px 6px" : undefined');
  });
  test("menu leve e mesa fixa da v5.4 mantidos", () => {
    expect(app).toContain("style={{ height: 50 }}");
    expect(engine).toContain("Math.min(window.devicePixelRatio, 1.5)");
  });
});
