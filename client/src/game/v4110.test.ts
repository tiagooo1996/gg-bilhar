import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const preview = readFileSync(new URL("./ItemPreview.tsx", import.meta.url), "utf8");
const glb = readFileSync(new URL("./glbCue.ts", import.meta.url), "utf8");
const fragment = readFileSync(new URL("./fragmentCue.ts", import.meta.url), "utf8");
const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");

describe("v4.11 tacos bugados + fantasma residual", () => {
  test("rodapé v4.11", () => {
    expect(app).toContain("GG Bilhar v4.11</p>");
  });

  test("rolando, WebGL vivo escondido sempre (não só com quadro congelado)", () => {
    expect(preview).toContain('visibility: frozen || scrolling ? "hidden" : "visible"');
    // congelamento com retry para prévia que fica pronta durante a rolagem
    expect(preview).toContain("retry = setInterval(tryFreeze, 120)");
  });

  test("painel de detalhe usa a prévia preguiçosa (congela/esconde rolando)", () => {
    expect(app).toContain('<ItemPreviewLazy item={selected} height={190}');
    expect(app).not.toContain('<ItemPreview item={selected}');
  });

  test("foto fiel não captura durante a rolagem (sem salto de fase)", () => {
    expect(preview).toContain("if (isShopScrolling()) { captureTimer = setTimeout(capture, 300); return; }");
  });

  test("Gohan: sem taco de reserva na grade, teto de largura e reenquadramento", () => {
    expect(preview).toContain("const fallback = onSnapshot ? null : buildProceduralCue()");
    expect(preview).toContain("Math.min(3.3 / length, 0.42 / width)");
    expect(preview).toContain("spinGroup.position.set(0, 0, 0)");
  });

  test("taco procedural com corpo (não palito ao lado dos fragmentos)", () => {
    expect(preview).toContain("CylinderGeometry(0.085, 0.115, 2.5, 16)");
    expect(preview).toContain("CylinderGeometry(0.115, 0.15, 1.5, 16)");
  });

  test("12 personalizados voltam ao modelo com emblema; GLB só Noel/Vassoura", () => {
    expect(fragment).toContain('if (cueId === "cue-noel" || cueId === "cue-vassoura") return buildGlbCue');
    expect(glb).toContain('for (const id of ["cue-noel", "cue-vassoura"])');
  });

  test("12 GLB personalizados mais grossos; Noel/Vassoura aprovados intactos", () => {
    expect(glb).toContain('const slim = cueId === "cue-noel" || cueId === "cue-vassoura"');
    expect(glb).toContain("preview ? (slim ? 3.0 : 3.8) : (slim ? 1.9 : 2.15)");
  });

  test("skins de arte larga preenchem o cartão; Ocean difere do Frostbite", () => {
    expect(app).toContain('item.id === "skin-gelo-eterno" || item.id === "skin-rena-noel"');
    expect(app).toContain("hue-rotate(-24deg)");
  });
});
