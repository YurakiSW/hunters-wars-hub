// Deck presi dalle chat dei capi, completati a mano dove la chat non dice tutto.
// Il sito li crea da solo una volta (lib/deckDrafts.js); poi sono deck normali,
// che si modificano o si eliminano da ATK Deck. `counterOf` = il mostro nemico
// contro cui si usano. Per aggiungerne altri basta una voce con un `id` nuovo;
// per correggerne uno già creato si alza `rev`. `spdMin` = SPD che basta,
// `low` = valori accettabili (se mancano: 10% sotto l'ottimale).
const none = { hp: null, atk: null, def: null, spd: null, critRate: null, critDmg: null, resistance: null, accuracy: null };
const unit = (name, sets, stats, o) => ({
  name, lead: false, runes: sets, stats: "SPD / HP% / HP%", statsFlexible: false, statsMinText: "",
  artifactLeftMainStat: "HP", artifactRightMainStat: "HP", relicMainStat: "HP", combatStats: { ...none, ...stats }, ...o,
});
const NO_WIND = ["DMG taken from Wind -", "DMG taken from Water -"]; // Odin è Vento, Adriana è Acqua

const coco = unit("Coco", "Violent / Focus", { hp: 46400, atk: 2200, def: 1320, spd: 242, accuracy: 43 }, {
  lead: true, spdMin: 239, low: { accuracy: 23 },
  artifactLeft: NO_WIND, artifactRight: ["[Skill 2] Accuracy +", "Add'l DMG Prop. to HP", "Add'l DMG Prop. to ATK"],
  notes: ["Niente Will: Odin la ruba. Focus aiuta a far entrare il Branding della 2ª skill."],
});
const ashour = unit("Ashour", "Violent / Destroy", { hp: 46400, def: 1300, spd: 240, accuracy: 40 }, {
  lead: true, spdMin: 239, low: { accuracy: 23 },
  artifactLeft: NO_WIND, artifactRight: ["Add'l DMG Prop. to HP", "[Skill 2] Accuracy +"],
  notes: ["Runata come Coco, ma con Destroy come secondo set. Il danno sale con gli HP."],
});
const riley = (spd) => unit("Riley", "Violent / Revenge", { hp: 40000, def: 1400, spd, resistance: 70 }, {
  spdMin: 239, low: { resistance: 55 },
  artifactLeft: ["DMG taken from Wind -"], artifactRight: ["[Skill 3] Recovery +", "CRIT DMG Taken -"],
  notes: ["Niente Will nemmeno su di lei: Odin la ruba. La Resistance serve a non farsi rubare i buff."],
});
const hwadam = unit("Hwadam", "Violent / Shield", { hp: 40000, def: 1200, spd: 238, resistance: 60 }, {
  low: { resistance: 45 },
  artifactLeft: NO_WIND, artifactRight: ["CRIT DMG Taken -", "Add'l DMG Prop. to HP"],
  notes: ["Almeno un set Shield. Più HP ha, più ne passa all'alleato che salva."],
});

const DRAFTS = [
  {
    id: "giggio-coco-riley-hwadam", rev: 3, from: "Giggio", counterOf: "Odin",
    units: [coco, riley(240), hwadam],
    turnOrder: ["Coco", "Riley", "Hwadam"],
    strategy: "Counter per Odin. Coco parte prima di Riley: si mette in terza skill e poi prende l'ATK buff. Coco prende focus solo da Adriana. Odin in 2/3 colpi va giù. Variante: Coco full danno, parando il colpo con Hwadam.",
    warning: "Niente Will: Odin la ruba.",
  },
  {
    id: "giggio-riley-ashour-hwadam", rev: 3, from: "Giggio", counterOf: "Odin",
    units: [ashour, riley(242), hwadam],
    turnOrder: ["Riley", "Ashour", "Hwadam"],
    strategy: "Counter per Odin. Variante del team con Coco: stesso concetto, con ancora più sustain. Qui parte Riley.",
    warning: "Niente Will: Odin la ruba.",
  },
];

export default DRAFTS;
