// Deck presi dalle chat dei capi: solo quello che c'è scritto nella chat.
// Il sito li crea da solo una volta (lib/deckDrafts.js); poi sono deck normali,
// che si modificano o si eliminano da ATK Deck. `counterOf` = il mostro nemico
// contro cui si usano. Per aggiungerne altri basta una voce con un `id` nuovo.
const unit = (name, o = {}) => ({
  name, lead: false, runes: "", stats: "", statsFlexible: false, statsMinText: "", artifactLeft: [], artifactRight: [], relicMainStat: "", notes: [""], combatStats: null, ...o,
});
const riley = unit("Riley");
const hwadam = unit("Hwadam", { notes: ["Set Shield se vuoi andare sul sicuro."] });

const DRAFTS = [
  {
    id: "giggio-coco-riley-hwadam", from: "Giggio", counterOf: "Odin",
    units: [
      unit("Coco", {
        lead: true, runes: "Violent", statsFlexible: true, statsMinText: "HP 46k, SPD 229",
        artifactLeft: ["DMG taken from Wind -"],
        artifactRight: ["Add'l DMG Prop. to HP", "Add'l DMG Prop. to ATK", "[Skill 2] Accuracy +"],
        combatStats: { hp: 46444, atk: 2199, def: 1317, spd: 229, critRate: 15, critDmg: 62, resistance: 15, accuracy: 23 },
        notes: ["Violent + un secondo set che non sia Will: Odin la ruba. Artefatti: danno dal Vento in meno, poi danno aggiuntivo oppure Accuracy sulla skill del Branding (la 2ª)."],
      }),
      riley, hwadam,
    ],
    turnOrder: ["Coco", "Riley", "Hwadam"],
    strategy: "Counter per Odin. Coco parte prima di Riley: si mette in terza skill e poi prende l'ATK buff. Coco prende focus solo da Adriana. Odin in 2/3 colpi va giù. Variante: Coco full danno, parando il colpo con Hwadam.",
    warning: "Coco senza Will: Odin la ruba.",
  },
  {
    id: "giggio-riley-ashour-hwadam", from: "Giggio", counterOf: "Odin",
    units: [
      unit("Ashour", {
        lead: true, runes: "Violent / Destroy", statsFlexible: true, statsMinText: "come Coco: HP 46k, SPD 229",
        artifactLeft: ["DMG taken from Wind -"],
        artifactRight: ["Add'l DMG Prop. to HP", "Add'l DMG Prop. to ATK"],
        notes: ["Runata come Coco nell'altro team, ma con Destroy come secondo set."],
      }),
      riley, hwadam,
    ],
    turnOrder: ["Riley", "Ashour", "Hwadam"],
    strategy: "Counter per Odin. Variante del team con Coco: stesso concetto, con ancora più sustain. Qui parte Riley.",
    warning: "",
  },
];

export default DRAFTS;
