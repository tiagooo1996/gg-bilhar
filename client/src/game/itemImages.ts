// GG Bilhar — real artwork for shop items. The hero tacos use the
// premium art made for the game plus the Taco Prata / Taco Vermelho
// renders from the owner's cue zip (Versão 2.26); the cue skins use the
// owner's own renders from that zip, and the elemental skins use tiles
// cut from the owner's reference sheet. Items not listed here fall back
// to the live 3D preview.

import tacoDourado from "../assets/taco-dourado.webp";
import tacoRoxoNeon from "../assets/taco-roxo-neon.webp";
import tacoCristal from "../assets/taco-cristal.webp";
import tacoPrata from "../assets/taco-prata.webp";
import tacoVermelho from "../assets/taco-vermelho.webp";
// Taco Black Anime (Versão 2.75): a arte que o dono mandou, usada
// como textura do taco (blackAnimeCue.ts) e arte do item.
import tacoBlackAnime from "../assets/taco-black-anime-card.webp"; // v3.3: card 960x640 padrao; a textura da partida segue taco-black-anime.webp
import skinSabre from "../assets/skin-sabre.webp";
import skinCaneta from "../assets/skin-caneta.webp";
import skinDragao from "../assets/skin-dragao.webp";
import skinTridente from "../assets/skin-tridente.webp";
import skinLuva from "../assets/skin-luva.webp";
import skinGuardaChuva from "../assets/skin-guarda-chuva.webp";
import skinFoguete from "../assets/skin-foguete.webp";
import skinRaquete from "../assets/skin-raquete.webp";
import skinAipo from "../assets/skin-aipo.webp";
// Coleção Elemental (Versão 2.11): static art tiles sliced with
// GraphicsMagick from the owner's own 4x3 reference sheet — skins show
// this still art in the shop (they do NOT spin; only Tacos-tab cues use
// the live rotating 3D preview).
// Passe Dragon (Versão 2.30): the owner's own files for the themed
// first season — his banner, his two rendered cues (free + paid) and
// the 7-star dragon sphere he sent as the paid profile picture.
import tacoDragonFree from "../assets/taco-dragon-free.webp";
import tacoDragonElite from "../assets/taco-dragon-elite.webp";
import avatarDragonSphere from "../assets/avatar-dragon-sphere.webp";
import passeDragonBanner from "../assets/passe-dragon-banner.webp";
// Fotos do pódio do campeonato (Versão 2.59): as 3 imagens do pódio
// geradas para o dono — Campeão, Vice-Campeão e 3º Lugar do GG —
// entram na loja, na parte de Fotos, como fotos de perfil do jogo
// (travadas: não estão à venda, escolher é grátis).
import fotoCampeaoGg from "../assets/foto-campeao-gg.webp";
import fotoViceCampeaoGg from "../assets/foto-vice-campeao-gg.webp";
import foto3LugarGg from "../assets/foto-3-lugar-gg.webp";
// Fotos de vitórias e exclusivas (Versão 2.60): 100/500/10K vitórias
// online, moderador e dono — mesmo tratamento das do pódio (imagem
// inteira, escrita completa, mesmo lugar e tamanho).
import fotoVeteranoGg from "../assets/foto-veterano-gg.webp";
import fotoMestreGg from "../assets/foto-mestre-gg.webp";
import fotoLendaGg from "../assets/foto-lenda-gg.webp";
import fotoModeradorGg from "../assets/foto-moderador-gg.webp";
import fotoDonoGg from "../assets/foto-dono-gg.webp";

export const PASSE_DRAGON_BANNER = passeDragonBanner;

/** Profile-picture images for image avatars (AvatarBadge renders these
 * instead of the preset Lucide icon), keyed by avatarKey. */
export const AVATAR_IMAGES: Record<string, string> = {
  "dragon-sphere": avatarDragonSphere,
  // Fotos do pódio do campeonato (Versão 2.59): a chave é o id do item
  // da loja (equipItem grava o id como avatar do perfil).
  "foto-campeao-gg": fotoCampeaoGg,
  "foto-vice-campeao-gg": fotoViceCampeaoGg,
  "foto-3-lugar-gg": foto3LugarGg,
  // Fotos de vitórias e exclusivas (Versão 2.60).
  "foto-veterano-gg": fotoVeteranoGg,
  "foto-mestre-gg": fotoMestreGg,
  "foto-lenda-gg": fotoLendaGg,
  "foto-moderador-gg": fotoModeradorGg,
  "foto-dono-gg": fotoDonoGg,
};

import skinInferno from "../assets/skin-inferno.webp";
import skinFrostbite from "../assets/skin-frostbite.webp";
import skinThunder from "../assets/skin-thunder.webp";
import skinPhantom from "../assets/skin-phantom.webp";
import skinDragonking from "../assets/skin-dragonking.webp";
import skinPhoenix from "../assets/skin-phoenix.webp";
import skinDivine from "../assets/skin-divine.webp";
import skinVenom from "../assets/skin-venom.webp";
import skinBloodmoon from "../assets/skin-bloodmoon.webp";
import skinArcane from "../assets/skin-arcane.webp";
import skinOcean from "../assets/skin-ocean.webp";
import skinDiamond from "../assets/skin-diamond.webp";
// v3.0 (Lote D): arte premium do Taco Coroa GG (vitrine do set GG)
// e da skin do Carnaval GG — mesmo padrão preto/roxo/dourado.
import tacoCoroaGg from "../assets/taco-coroa-gg.webp";
import skinCarnaval from "../assets/skin-carnaval.webp";

// v3.2: artes aprovadas dos 9 tacos de fragmentos (card, detalhe,
// tela de Fragmentos e aviso de fragmento ganho).
import tacoFragBambu from "../assets/taco-frag-bambu.webp";
import tacoFragRetro from "../assets/taco-frag-retro.webp";
import tacoFragTsunami from "../assets/taco-frag-tsunami.webp";
import tacoFragVulcao from "../assets/taco-frag-vulcao.webp";
import tacoFragFenix from "../assets/taco-frag-fenix.webp";
import tacoFragTempestade from "../assets/taco-frag-tempestade.webp";
import tacoFragSamurai from "../assets/taco-frag-samurai.webp";
import tacoFragDragao from "../assets/taco-frag-dragao-celestial.webp";
import tacoFragRei from "../assets/taco-frag-rei-gg.webp";

export const ITEM_IMAGES: Record<string, string> = {
  "cue-dragon-free": tacoDragonFree,
  "cue-dragon-elite": tacoDragonElite,
  "avatar-dragon-sphere": avatarDragonSphere,
  "cue-gold": tacoDourado,
  "cue-neon": tacoRoxoNeon,
  "cue-crystal": tacoCristal,
  "cue-silver": tacoPrata,
  "cue-red": tacoVermelho,
  "cue-black-anime": tacoBlackAnime,
  // Mesa Preta Premium SEM arte estática (pente fino B-V8): a arte
  // antiga mostrava coroa no centro e nenhum logo GG, diferente da
  // mesa da partida — agora o detalhe usa o preview 3D da mesa real
  // (feltro preto com o logo GG, igual ao jogo).
  "skin-sabre-pixel": skinSabre,
  "skin-caneta-dourada": skinCaneta,
  "skin-dragao-fogo": skinDragao,
  "skin-tridente": skinTridente,
  "skin-luva-boxe": skinLuva,
  "skin-guarda-chuva": skinGuardaChuva,
  "skin-foguete": skinFoguete,
  "skin-raquete": skinRaquete,
  "skin-aipo": skinAipo,
  "skin-inferno": skinInferno,
  "skin-frostbite": skinFrostbite,
  "skin-thunder": skinThunder,
  "skin-phantom": skinPhantom,
  "skin-dragon-king": skinDragonking,
  "skin-phoenix": skinPhoenix,
  "skin-divine": skinDivine,
  "skin-venom": skinVenom,
  "skin-blood-moon": skinBloodmoon,
  "skin-arcane": skinArcane,
  "skin-ocean-soul": skinOcean,
  "skin-diamond": skinDiamond,
  "cue-coroa-gg": tacoCoroaGg,
  "skin-carnaval": skinCarnaval,
  "cue-frag-bambu": tacoFragBambu,
  "cue-frag-retro": tacoFragRetro,
  "cue-frag-tsunami": tacoFragTsunami,
  "cue-frag-vulcao": tacoFragVulcao,
  "cue-frag-fenix": tacoFragFenix,
  "cue-frag-tempestade": tacoFragTempestade,
  "cue-frag-samurai": tacoFragSamurai,
  "cue-frag-dragao-celestial": tacoFragDragao,
  "cue-frag-rei-gg": tacoFragRei,
  // Fotos do pódio do campeonato (Versão 2.59): a arte do card da loja.
  "foto-campeao-gg": fotoCampeaoGg,
  "foto-vice-campeao-gg": fotoViceCampeaoGg,
  "foto-3-lugar-gg": foto3LugarGg,
  // Fotos de vitórias e exclusivas (Versão 2.60).
  "foto-veterano-gg": fotoVeteranoGg,
  "foto-mestre-gg": fotoMestreGg,
  "foto-lenda-gg": fotoLendaGg,
  "foto-moderador-gg": fotoModeradorGg,
  "foto-dono-gg": fotoDonoGg,
};

// v3.5: recortes transparentes dos tacos de fragmentos para a grade
// da loja (sem WebGL): o taco horizontal grande, girado em CSS,
// ocupa o cartão com corpo — a arte de card (960×640 com fundo)
// encolhia o taco no meio da aura e ele lia fino/igual aos outros.
import tacoFragBambuCut from "../assets/taco-frag-bambu-cut.webp";
import tacoFragRetroCut from "../assets/taco-frag-retro-cut.webp";
import tacoFragTsunamiCut from "../assets/taco-frag-tsunami-cut.webp";
import tacoFragVulcaoCut from "../assets/taco-frag-vulcao-cut.webp";
import tacoFragFenixCut from "../assets/taco-frag-fenix-cut.webp";
import tacoFragTempestadeCut from "../assets/taco-frag-tempestade-cut.webp";
import tacoFragSamuraiCut from "../assets/taco-frag-samurai-cut.webp";
import tacoFragDragaoCut from "../assets/taco-frag-dragao-celestial-cut.webp";
import tacoFragReiCut from "../assets/taco-frag-rei-gg-cut.webp";

export const CUE_CUT_IMAGES: Record<string, string> = {
  "cue-frag-bambu": tacoFragBambuCut,
  "cue-frag-retro": tacoFragRetroCut,
  "cue-frag-tsunami": tacoFragTsunamiCut,
  "cue-frag-vulcao": tacoFragVulcaoCut,
  "cue-frag-fenix": tacoFragFenixCut,
  "cue-frag-tempestade": tacoFragTempestadeCut,
  "cue-frag-samurai": tacoFragSamuraiCut,
  "cue-frag-dragao-celestial": tacoFragDragaoCut,
  "cue-frag-rei-gg": tacoFragReiCut,
};

// v3.5: Noel e Vassoura realistas — card para detalhe/aviso e
// recorte transparente para a grade da loja.
import tacoNoelCard from "../assets/taco-noel-card.webp";
import tacoVassouraCard from "../assets/taco-vassoura-card.webp";
import tacoNoelCut from "../assets/taco-noel-cut.webp";
import tacoVassouraCut from "../assets/taco-vassoura-cut.webp";
ITEM_IMAGES["cue-noel"] = tacoNoelCard;
ITEM_IMAGES["cue-vassoura"] = tacoVassouraCard;
CUE_CUT_IMAGES["cue-noel"] = tacoNoelCut;
CUE_CUT_IMAGES["cue-vassoura"] = tacoVassouraCut;

// v3.6 (dono: "só melhore os tacos muito simples sem efeito" +
// auditoria item por item): arte real de card para todo taco/skin
// que não tinha — Clássico, Profissional Preto, Madeira Nobre,
// Elite GG, Lendário GG, Aurora, Eclipse, Prisma, Foguete
// Espacial, Katana, Gelo Eterno e Rena do Noel. Mesmo padrão das
// artes aprovadas: taco inteiro em diagonal, base embaixo à
// esquerda, ponta no alto à direita, 960×640.
import cueClassicCard from "../assets/cue-classic.webp";
import cueProBlackCard from "../assets/cue-pro-black.webp";
import cueMadeiraNobreCard from "../assets/cue-madeira-nobre.webp";
import cueEliteCard from "../assets/cue-elite.webp";
import cueLegendCard from "../assets/cue-legend.webp";
import cueAuroraCard from "../assets/cue-aurora.webp";
import cueEclipseCard from "../assets/cue-eclipse.webp";
import cuePrismaCard from "../assets/cue-prisma.webp";
import cueFogueteEspacialCard from "../assets/cue-foguete-espacial.webp";
import cueKatanaCard from "../assets/cue-katana.webp";
import skinGeloEternoCard from "../assets/skin-gelo-eterno.webp";
import skinRenaNoelCard from "../assets/skin-rena-noel.webp";
ITEM_IMAGES["cue-classic"] = cueClassicCard;
ITEM_IMAGES["cue-pro-black"] = cueProBlackCard;
ITEM_IMAGES["cue-madeira-nobre"] = cueMadeiraNobreCard;
ITEM_IMAGES["cue-elite"] = cueEliteCard;
ITEM_IMAGES["cue-legend"] = cueLegendCard;
ITEM_IMAGES["cue-aurora"] = cueAuroraCard;
ITEM_IMAGES["cue-eclipse"] = cueEclipseCard;
ITEM_IMAGES["cue-prisma"] = cuePrismaCard;
ITEM_IMAGES["cue-foguete-espacial"] = cueFogueteEspacialCard;
ITEM_IMAGES["cue-katana"] = cueKatanaCard;
ITEM_IMAGES["skin-gelo-eterno"] = skinGeloEternoCard;
ITEM_IMAGES["skin-rena-noel"] = skinRenaNoelCard;

// v4.0: 12 tacos personalizados do dono — card 960×640 composto da
// arte dele (fundo tratado, diagonal padrão da loja) e recorte
// transparente. Noel/Vassoura acima já apontam para os arquivos
// refeitos com o design novo dele (mesmos nomes de arquivo).
import tacoReiDeOuroCard from "../assets/taco-rei-de-ouro-card.webp";
import tacoDragaoDeFogoCard from "../assets/taco-dragao-de-fogo-card.webp";
import tacoLoboDeGeloCard from "../assets/taco-lobo-de-gelo-card.webp";
import tacoPanteraRoxaCard from "../assets/taco-pantera-roxa-card.webp";
import tacoAlienVenomCard from "../assets/taco-alien-venom-card.webp";
import tacoBola8RoyalCard from "../assets/taco-bola-8-royal-card.webp";
import tacoSakuraDouradaCard from "../assets/taco-sakura-dourada-card.webp";
import tacoEscorpiaoRubroCard from "../assets/taco-escorpiao-rubro-card.webp";
import tacoRaioCosmicoCard from "../assets/taco-raio-cosmico-card.webp";
import tacoGalaxiaEstelarCard from "../assets/taco-galaxia-estelar-card.webp";
import tacoSerpenteDouradaCard from "../assets/taco-serpente-dourada-card.webp";
import tacoDragaoDeGeloCard from "../assets/taco-dragao-de-gelo-card.webp";
import tacoReiDeOuroCut from "../assets/taco-rei-de-ouro-cut.webp";
import tacoDragaoDeFogoCut from "../assets/taco-dragao-de-fogo-cut.webp";
import tacoLoboDeGeloCut from "../assets/taco-lobo-de-gelo-cut.webp";
import tacoPanteraRoxaCut from "../assets/taco-pantera-roxa-cut.webp";
import tacoAlienVenomCut from "../assets/taco-alien-venom-cut.webp";
import tacoBola8RoyalCut from "../assets/taco-bola-8-royal-cut.webp";
import tacoSakuraDouradaCut from "../assets/taco-sakura-dourada-cut.webp";
import tacoEscorpiaoRubroCut from "../assets/taco-escorpiao-rubro-cut.webp";
import tacoRaioCosmicoCut from "../assets/taco-raio-cosmico-cut.webp";
import tacoGalaxiaEstelarCut from "../assets/taco-galaxia-estelar-cut.webp";
import tacoSerpenteDouradaCut from "../assets/taco-serpente-dourada-cut.webp";
import tacoDragaoDeGeloCut from "../assets/taco-dragao-de-gelo-cut.webp";
ITEM_IMAGES["cue-rei-de-ouro"] = tacoReiDeOuroCard;
ITEM_IMAGES["cue-dragao-de-fogo"] = tacoDragaoDeFogoCard;
ITEM_IMAGES["cue-lobo-de-gelo"] = tacoLoboDeGeloCard;
ITEM_IMAGES["cue-pantera-roxa"] = tacoPanteraRoxaCard;
ITEM_IMAGES["cue-alien-venom"] = tacoAlienVenomCard;
ITEM_IMAGES["cue-bola-8-royal"] = tacoBola8RoyalCard;
ITEM_IMAGES["cue-sakura-dourada"] = tacoSakuraDouradaCard;
ITEM_IMAGES["cue-escorpiao-rubro"] = tacoEscorpiaoRubroCard;
ITEM_IMAGES["cue-raio-cosmico"] = tacoRaioCosmicoCard;
ITEM_IMAGES["cue-galaxia-estelar"] = tacoGalaxiaEstelarCard;
ITEM_IMAGES["cue-serpente-dourada"] = tacoSerpenteDouradaCard;
ITEM_IMAGES["cue-dragao-de-gelo"] = tacoDragaoDeGeloCard;
CUE_CUT_IMAGES["cue-rei-de-ouro"] = tacoReiDeOuroCut;
CUE_CUT_IMAGES["cue-dragao-de-fogo"] = tacoDragaoDeFogoCut;
CUE_CUT_IMAGES["cue-lobo-de-gelo"] = tacoLoboDeGeloCut;
CUE_CUT_IMAGES["cue-pantera-roxa"] = tacoPanteraRoxaCut;
CUE_CUT_IMAGES["cue-alien-venom"] = tacoAlienVenomCut;
CUE_CUT_IMAGES["cue-bola-8-royal"] = tacoBola8RoyalCut;
CUE_CUT_IMAGES["cue-sakura-dourada"] = tacoSakuraDouradaCut;
CUE_CUT_IMAGES["cue-escorpiao-rubro"] = tacoEscorpiaoRubroCut;
CUE_CUT_IMAGES["cue-raio-cosmico"] = tacoRaioCosmicoCut;
CUE_CUT_IMAGES["cue-galaxia-estelar"] = tacoGalaxiaEstelarCut;
CUE_CUT_IMAGES["cue-serpente-dourada"] = tacoSerpenteDouradaCut;
CUE_CUT_IMAGES["cue-dragao-de-gelo"] = tacoDragaoDeGeloCut;

// v4.2: 3 mesas verticais do dono — arte completa dele no card.
import mesaVerdeOuroCard from "../assets/mesa-verde-ouro-card.webp";
import mesaAzulDiamanteCard from "../assets/mesa-azul-diamante-card.webp";
import mesaVermelhaFogoCard from "../assets/mesa-vermelha-fogo-card.webp";
ITEM_IMAGES["table-verde-ouro"] = mesaVerdeOuroCard;
ITEM_IMAGES["table-azul-diamante"] = mesaAzulDiamanteCard;
ITEM_IMAGES["table-vermelha-fogo"] = mesaVermelhaFogoCard;
