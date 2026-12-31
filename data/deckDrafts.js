// Deck presi dalle chat dei capi, con i valori decisi da Flora.
// Il sito li crea da solo una volta (lib/deckDrafts.js); poi sono deck normali,
// che si modificano o si eliminano da ATK Deck. `counterOf` = il mostro nemico
// contro cui si usano. Per aggiungerne altri basta una voce con un `id` nuovo;
// per correggerne uno già creato si alza `rev`. `spdMin` = SPD che basta.
const stats = (o) => ({ hp: null, atk: null, def: null, spd: null, critRate: null, critDmg: null, resistance: null, accuracy: null, ...o });
const unit = (name, o) => ({ name, lead: false, stats: "", statsFlexible: false, statsMinText: "", artifactLeft: [], artifactRight: [], relicMainStat: "", notes: [""], ...o });
const riley = (spd) => unit("Riley", { runes: "Violent / Will", stats: "SPD / HP% / HP%", combatStats: stats({ spd }), spdMin: 239 });
const hwadam = unit("Hwadam", { runes: "Violent / Shield", stats: "SPD / HP% / HP%", combatStats: stats({ spd: 238 }), notes: ["Almeno un set Shield."] });

const DRAFTS = [
  {
    id: "giggio-coco-riley-hwadam", rev: 2, from: "Giggio", counterOf: "Odin",
    units: [
      unit("Coco", {
        lead: true, runes: "Violent", statsFlexible: true, statsMinText: "HP 46k, SPD 242",
        artifactLeft: ["DMG taken from Wind -"],
        artifactRight: ["Add'l DMG Prop. to HP", "Add'l DMG Prop. to ATK", "[Skill 2] Accuracy +"],
        combatStats: stats({ hp: 46444, atk: 2199, def: 1317, spd: 242, accuracy: 23 }), spdMin: 239,
        notes: ["Violent + un secondo set che non sia Will: Odin la ruba. Artefatti: danno dal Vento in meno, poi danno aggiuntivo oppure Accuracy sulla skill del Branding (la 2ª)."],
      }),
      riley(240), hwadam,
    ],
    turnOrder: ["Coco", "Riley", "Hwadam"],
    strategy: "Counter per Odin. Coco parte prima di Riley: si mette in terza skill e poi prende l'ATK buff. Coco prende focus solo da Adriana. Odin in 2/3 colpi va giù. Variante: Coco full danno, parando il colpo con Hwadam.",
    warning: "Coco senza Will: Odin la ruba.",
  },
  {
    id: "giggio-riley-ashour-hwadam", rev: 2, from: "Giggio", counterOf: "Odin",
    units: [
      unit("Ashour", {
        lead: true, runes: "Violent / Destroy", statsFlexible: true, statsMinText: "HP 46k, SPD 240",
        artifactLeft: ["DMG taken from Wind -"],
        artifactRight: ["Add'l DMG Prop. to HP", "Add'l DMG Prop. to ATK"],
        combatStats: stats({ hp: 46444, spd: 240 }), spdMin: 239,
        notes: ["Runata come Coco nell'altro team, ma con Destroy come secondo set."],
      }),
      riley(242), hwadam,
    ],
    turnOrder: ["Riley", "Ashour", "Hwadam"],
    strategy: "Counter per Odin. Variante del team con Coco: stesso concetto, con ancora più sustain. Qui parte Riley.",
    warning: "",
  },
];

export default DRAFTS;
