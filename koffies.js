// De vaste koffies van DVLPR. Coffee.
// Erwin: vul hier 'smaak', 'zetmethodes' en 'recept' aan. Wat null is, toont de app als "volgt nog".
// Voorbeeld recept: { methode: 'espresso', dosis: 18, opbrengst: 36, tijd: 28, temp: 93 }
// Zonder vaste waarden mag recept ook gewone tekst zijn.
// Adres van de webshop. 'shop' per koffie is de productpagina.
export const SHOP = 'https://www.dvlprcoffee.nl';

export const KOFFIES = [
  {
    id: 'frontend', naam: 'FRONTEND', land: 'Guatemala', herkomst: 'Yulchen, Huehuetenango',
    smaak: 'Zoet, met chocolade en honing. Licht en schoon.',
    zetmethodes: 'filter · lungo · americano', methode: 'filter',
    recept: 'Espresso, ratio 1:2,5. Normale dosering, gemiddelde maalgraad. Filter: 18 g koffie op 290 g water in circa 3:00.', foto: 'img/frontend.jpg', shop: SHOP + '/products/guatemala-yulchen',
  },
  {
    id: 'source', naam: 'SOURCE', land: 'Peru', herkomst: 'Toterani, Chanchamayo',
    smaak: 'Pure chocolade, karamel en subtiele kruiden. Zoet en gebalanceerd, met een zachte afdronk.', zetmethodes: 'espresso · cappuccino · flat white', methode: 'espresso',
    recept: 'Espresso, ratio 1:2. Normale dosering, gemiddelde maalgraad.', foto: 'img/source.jpg', shop: SHOP + '/products/peru-toterani',
  },
  {
    id: 'legacy', naam: 'LEGACY', land: 'India', herkomst: 'Monsooned Malabar',
    smaak: 'Krachtig en kruidig, met een zware body en een romige afdronk. Weinig zuren.', zetmethodes: 'espresso · percolator', methode: 'espresso',
    recept: 'Espresso, ratio 1:2. Doseer 0,5 tot 1 g lager dan normaal en maal fijner dan gemiddeld.', foto: 'img/legacy.jpg', shop: SHOP + '/products/india-monsooned-malabar',
  },
];

// Soorten apparatuur. De id's staan in de logboeken van gebruikers: labels mag je wijzigen, id's niet.
export const APPARATUUR = {
  machine: {
    naam: 'Koffiemachine',
    types: { halfautomaat: 'Halfautomaat', piston: 'Espressomachine', volautomaat: 'Volautomaat', filter: 'Filterapparaat', hand: 'Handmatig, zoals V60 of AeroPress', anders: 'Anders' },
  },
  molen: {
    naam: 'Koffiemolen',
    types: { elektrisch: 'Elektrische molen', hand: 'Handmolen', ingebouwd: 'Ingebouwd in de machine', anders: 'Anders' },
  },
};

// water: je weegt het water dat je erin doet, niet wat er in de kop komt. Id's niet wijzigen.
export const METHODES = [
  { id: 'espresso', naam: 'espresso' },
  { id: 'lungo', naam: 'lungo' },
  { id: 'americano', naam: 'americano' },
  { id: 'filter', naam: 'filter', water: true },
  { id: 'percolator', naam: 'percolator', water: true },
];
