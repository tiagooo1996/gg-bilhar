// Taco Black Anime (Versão 2.75): refeito com a TEXTURA que o dono
// mandou (a arte dele do taco preto com runas vermelhas, asa de
// morcego e trevos), a pedido dele: "usa a textura q te mandei".
//
// Por que a v2.74 não ficou parecida: o GLB da alabarda tinha os
// elementos certos na textura, mas o tratamento de brilho dos tacos
// de modelo (emissivo vermelho multiplicado pelo albedo inteiro)
// avermelhou o cabo preto, a asa ficava no plano vertical (quase
// invisível na câmera de cima da partida) e pequena no card da loja,
// e os trevos/runas não se liam. Resultado: um cabo grosso
// avermelhado, nada parecido com a arte dele.
//
// Agora a arte dele é a textura de verdade do taco: a imagem foi
// recortada (fundo branco removido, taco alinhado na horizontal) e
// aplicada num plano com recorte alfa sobre um núcleo 3D discreto
// (cabo preto, empunhadura enrolada, colarinho dourado, asa com
// volume e ponteira de trevo), para o taco ter corpo quando gira na
// loja e não virar um papel na partida. Na câmera de cima da
// partida o que se vê é a arte dele: cabo preto com runas vermelhas
// brilhando, asa de morcego para o lado de cima, colarinho dourado
// com trevo vermelho, empunhadura preta e trevo na ponteira.
//
// Fogo discreto, a pedido dele ("só não coloca muito efeito de fogo
// se não atrapalha pra ver"): poucas chamas pequenas e contidas na
// borda da asa e na ponteira — o destaque é a textura, o fogo é só
// um toque.
//
// Quadro local igual ao dos outros tacos: ponta fina na origem,
// corpo para -Z, asa para +X (visível de cima), arte virada para +Y.

import * as THREE from "three";
import blackAnimeArtUrl from "../assets/taco-black-anime.webp";

export interface BlackAnimeCue {
  group: THREE.Group;
  /** materiais que pulsam com a habilidade, como nos outros tacos */
  mats: Array<{ mat: THREE.MeshStandardMaterial; base: number }>;
  /** chamas discretas para o loop de tremulação de quem usa */
  flames: Array<{ s: THREE.Sprite; base: number; phase: number; speed: number }>;
}

let artTexture: THREE.Texture | null = null;
function loadArtTexture(): THREE.Texture {
  if (!artTexture) {
    artTexture = new THREE.TextureLoader().load(blackAnimeArtUrl);
    artTexture.colorSpace = THREE.SRGBColorSpace;
    artTexture.anisotropy = 4;
  }
  return artTexture;
}

/** Constrói o Taco Black Anime no quadro local do taco da partida
 * (ponta na origem, corpo para -Z, asa para +X, arte para +Y).
 * `flameTexture` é a textura de chama compartilhada do motor/prévia;
 * sem ela, o taco vem sem os sprites de fogo. */
export function buildBlackAnimeCue(flameTexture?: THREE.Texture, _opts?: { preview?: boolean }): BlackAnimeCue {
  const group = new THREE.Group();
  const mats: BlackAnimeCue["mats"] = [];
  const flames: BlackAnimeCue["flames"] = [];

  const blackMat = new THREE.MeshPhysicalMaterial({
    color: 0x141118,
    roughness: 0.32,
    metalness: 0.35,
    clearcoat: 0.8,
    clearcoatRoughness: 0.25,
    emissive: new THREE.Color(0x1a0505),
    emissiveIntensity: 0.5,
  });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x1b1a1e, roughness: 0.72, metalness: 0.1 });
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xc9a24b,
    roughness: 0.28,
    metalness: 1,
    clearcoat: 0.5,
    emissive: new THREE.Color(0x8a5a10),
    emissiveIntensity: 0.35,
  });
  const redMat = new THREE.MeshPhysicalMaterial({
    color: 0xc1121f,
    roughness: 0.35,
    clearcoat: 0.8,
    emissive: new THREE.Color(0xff2a1a),
    emissiveIntensity: 0.9,
  });
  const wingMat = new THREE.MeshPhysicalMaterial({
    color: 0x14060a,
    roughness: 0.45,
    metalness: 0.25,
    clearcoat: 0.6,
    emissive: new THREE.Color(0x7f1d1d),
    emissiveIntensity: 0.12,
    side: THREE.DoubleSide,
  });
  mats.push(
    { mat: redMat, base: redMat.emissiveIntensity },
    { mat: goldMat, base: goldMat.emissiveIntensity },
    { mat: wingMat, base: wingMat.emissiveIntensity },
  );

  const seg = (rTip: number, rButt: number, len: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTip, rButt, len, 18), mat);
    m.rotation.x = Math.PI / 2;
    m.position.z = z;
    m.castShadow = true;
    return m;
  };

  // ---- núcleo 3D discreto por baixo da arte -------------------------
  // ponta fina + cabo preto longo (a parte das runas na arte)
  group.add(seg(0.011, 0.013, 0.05, -0.025, redMat)); // ponteira vermelha
  group.add(seg(0.013, 0.019, 0.92, -0.51, blackMat)); // cabo das runas
  // lâmina central sob a asa
  group.add(seg(0.019, 0.026, 0.34, -1.14, blackMat));
  // colarinho dourado com trevo vermelho
  group.add(seg(0.03, 0.032, 0.15, -1.375, blackMat));
  group.add(seg(0.033, 0.033, 0.022, -1.31, goldMat));
  group.add(seg(0.034, 0.034, 0.022, -1.44, goldMat));
  // empunhadura preta enrolada: cilindro + hélice de corda
  group.add(seg(0.027, 0.03, 0.27, -1.585, gripMat));
  {
    const pts: THREE.Vector3[] = [];
    const turns = 9;
    for (let i = 0; i <= turns * 16; i++) {
      const t = i / (turns * 16);
      const a = t * turns * Math.PI * 2;
      const r = 0.0285 + t * 0.0025;
      pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, -1.455 - t * 0.26));
    }
    const helix = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 180, 0.0035, 6),
      new THREE.MeshStandardMaterial({ color: 0x333138, roughness: 0.65 }),
    );
    helix.castShadow = true;
    group.add(helix);
  }
  group.add(seg(0.031, 0.031, 0.02, -1.73, goldMat)); // anel dourado

  // asa de morcego com volume, para +X (visível de cima), sob a arte:
  // membrana recortada com recortes na borda de trás + ossos
  {
    const shape = new THREE.Shape();
    // coordenadas: x = para o lado (+X), y = para trás (vira -Z)
    shape.moveTo(0.0, 0.04);
    shape.quadraticCurveTo(0.14, 0.07, 0.26, 0.0);
    shape.quadraticCurveTo(0.36, -0.06, 0.42, -0.18); // ponta da asa
    shape.quadraticCurveTo(0.33, -0.17, 0.31, -0.26);
    shape.quadraticCurveTo(0.34, -0.33, 0.30, -0.40);
    shape.quadraticCurveTo(0.22, -0.33, 0.20, -0.42);
    shape.quadraticCurveTo(0.14, -0.36, 0.10, -0.44);
    shape.quadraticCurveTo(0.04, -0.40, 0.0, -0.44);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape, 12);
    geo.rotateX(Math.PI / 2); // shape Y (para trás) -> -Z... ver abaixo
    // rotateX(+90°): (x, y, 0) -> (x, 0, y); y negativo = -Z (para trás) ✓
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      // leve levantamento da ponta da asa (+Y), como na arte
      pos.setY(i, pos.getX(i) * 0.16);
    }
    geo.computeVertexNormals();
    const wing = new THREE.Mesh(geo, wingMat);
    wing.position.set(0.005, 0.004, -0.94);
    wing.scale.setScalar(0.85); // menor que a asa da arte: a textura manda
    wing.castShadow = true;
    group.add(wing);
    // ossos da asa: tubos da raiz até a ponta e os recortes
    const boneMat = new THREE.MeshStandardMaterial({ color: 0x14060a, roughness: 0.4, metalness: 0.3 });
    const bone = (to: [number, number]) => {
      const from = new THREE.Vector3(0.01, 0.012, -1.12);
      const end = new THREE.Vector3(to[0], 0.012 + to[0] * 0.16, -0.94 + to[1]);
      const mid = from.clone().lerp(end, 0.5);
      mid.y += 0.012;
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, mid, end]), 10, 0.0045, 6),
        boneMat,
      );
      tube.castShadow = true;
      group.add(tube);
    };
    bone([0.42, -0.18]);
    bone([0.30, -0.40]);
    bone([0.20, -0.42]);
    bone([0.10, -0.44]);
  }

  // trevo vermelho do colarinho (5 pétalas sobre placa dourada, +Y)
  {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.01, 0.11), goldMat);
    plate.position.set(0, 0.03, -1.375);
    plate.castShadow = true;
    group.add(plate);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 12, 9), redMat);
      petal.scale.set(1, 0.45, 1.25);
      petal.position.set(Math.cos(a) * 0.016, 0.038, -1.375 + Math.sin(a) * 0.02);
      petal.rotation.y = -a;
      group.add(petal);
    }
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), goldMat);
    center.position.set(0, 0.04, -1.375);
    group.add(center);
  }

  // ponteira de trevo preto/dourado no fim do cabo, inclinada para
  // cima para ler na câmera da partida e de frente na loja
  {
    const clover = new THREE.Group();
    clover.position.set(0, 0.012, -1.775);
    clover.rotation.x = -0.55;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const goldPetal = new THREE.Mesh(new THREE.CircleGeometry(0.034, 18), goldMat);
      goldPetal.position.set(Math.cos(a) * 0.03, Math.sin(a) * 0.03, -0.002);
      const blackPetal = new THREE.Mesh(
        new THREE.CircleGeometry(0.029, 18),
        new THREE.MeshPhysicalMaterial({
          color: 0x17141c,
          roughness: 0.3,
          clearcoat: 0.9,
          emissive: new THREE.Color(0x450a0a),
          emissiveIntensity: 0.6,
          side: THREE.DoubleSide,
        }),
      );
      blackPetal.position.set(Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0.001);
      clover.add(goldPetal, blackPetal);
    }
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 9), goldMat);
    hub.position.z = 0.004;
    clover.add(hub);
    group.add(clover);
  }

  // ---- a arte dele como textura (o destaque) ------------------------
  // Plano com recorte alfa sobre o núcleo: comprimento 1,86 (ponta
  // na origem, trevo da ponteira no fim), largura 0,455 — a proporção
  // da imagem recortada (1024×249). O eixo do cabo na imagem fica a
  // ~40% da altura; o plano é deslocado para o cabo cair no eixo do
  // taco e a asa ficar para +X.
  {
    const L = 1.86;
    const W = 0.455;
    const geo = new THREE.PlaneGeometry(W, L, 1, 1);
    // UVs: u ao longo do comprimento (ponteira -> ponta), v na largura
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getY(i) / L + 0.5, 0.5 - pos.getX(i) / W);
    }
    geo.rotateX(Math.PI / 2); // +Y (ponta) -> +Z; arte virada para -Y...
    // ...então vira de volta em torno do eixo do taco: arte para +Y,
    // asa para +X (conferido nas capturas da v2.75)
    geo.rotateZ(Math.PI);
    const artMat = new THREE.MeshBasicMaterial({
      map: loadArtTexture(),
      transparent: true,
      alphaTest: 0.06,
      side: THREE.DoubleSide,
      toneMapped: false, // as cores dele, sem lavar: preto profundo,
      // runas vermelhas vivas, dourado vivo
    });
    const art = new THREE.Mesh(geo, artMat);
    art.position.set(0.044, 0.021, -0.92); // eixo do cabo da arte no eixo do taco
    art.renderOrder = 3;
    group.add(art);
  }

  // ---- fogo discreto: poucas chamas pequenas SÓ na borda da asa --
  if (flameTexture) {
    const addFlame = (x: number, y: number, z: number, size: number, tint: string) => {
      const mat = new THREE.SpriteMaterial({
        map: flameTexture,
        color: new THREE.Color(tint),
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        rotation: (Math.random() - 0.5) * 0.3,
      });
      mat.userData.baseOpacity = 0.3;
      const s = new THREE.Sprite(mat);
      s.position.set(x, y, z);
      s.scale.set(size * 0.62, size, 1);
      s.renderOrder = 9;
      group.add(s);
      flames.push({ s, base: size, phase: Math.random() * Math.PI * 2, speed: 1 + Math.random() * 0.7 });
    };
    // SÓ na borda da asa, bem discretas (pente fino B-V7 + pedido do
    // dono: pouco fogo, sem atrapalhar ver o taco/bolas/mira) — a
    // ponteira de trevo não tem mais chama nenhuma.
    addFlame(0.40, 0.10, -1.13, 0.055, "#ff8c2a");
    addFlame(0.31, 0.09, -1.33, 0.048, "#ff5a00");
    addFlame(0.21, 0.07, -1.37, 0.042, "#ffb37a");
  }

  return { group, mats, flames };
}
