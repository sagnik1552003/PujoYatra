// Hand-picked, geographically sensible routes through real, well-known
// pandals — every name below is verbatim from data/pandals.json (nothing
// invented; see Landing.jsx's own SHOWCASE_NAMES for the same discipline).
// Shown on the landing page grouped by region. Each route resolves to a
// ?share= link at render time via lib/shareRoute.js's buildShareUrl — the
// exact same mechanism a visitor's own shared routes use, so "View route"
// gets the established "don't silently clobber an in-progress route"
// confirmation behaviour for free, with no separate loading path to
// maintain.
//
// pandalNames are in suggested visiting order, not database order.
export const CURATED_ROUTES = [
  {
    id: 'north-shobhabazar-bagbazar',
    region: 'North Kolkata',
    name: 'Shobhabazar to Bagbazar',
    blurb: "The old city's heritage crowd, a walk apart — Sovabazar Rajbari to the ghat.",
    pandalNames: [
      'Sovabazar Rajbari',
      'Jagat Mukherjee Park',
      'Kumartuli Park Sarbojanin Durgotsab',
      'Bagbazar Sarbojanin Durgotsav',
      'Hatibagan Sarbojonin',
    ],
  },
  {
    id: 'central-college-street-sealdah',
    region: 'Central Kolkata',
    name: 'College Street to Sealdah',
    blurb: "Student-para classics around College Square, down to Santosh Mitra Square.",
    pandalNames: [
      'Muhammad Ali Park',
      'College Square Sarbojanin Durgotsab',
      'Simla Byayam Samity',
      'Chorebagan Sarbojonin',
      'Santosh Mitra Square',
    ],
  },
  {
    id: 'south-gariahat-kalighat',
    region: 'South Kolkata',
    name: 'Gariahat to Kalighat',
    blurb: "South Kolkata's biggest names, from Gariahat's clubs down toward Kalighat.",
    pandalNames: [
      'Hindustan Park',
      'Gariahat Hindusthan Club',
      'Singhi Park Sarbojanin',
      'Ekdalia Evergreen Club',
      'Maddox Square',
      'Badamtala Ashar Sangha',
    ],
  },
  {
    id: 'southwest-behala',
    region: 'South-West Kolkata',
    name: 'Behala’s Sonar Durga',
    blurb: 'A tight Behala cluster built around the famous gold-idol puja.',
    pandalNames: [
      'Beha Jagatram Mukherjee Durga Puja (Sonar Durga)',
      'Amarendra Bhavan Durga Puja (Roy House Puja)',
      'Behala Nutan Dal',
    ],
  },
  {
    id: 'northeast-laketown-dumdum',
    region: 'North-East Kolkata',
    name: 'Lake Town to Dum Dum',
    blurb: "Sree Bhumi's big-theme pandal and the Dum Dum Park clubs nearby.",
    pandalNames: [
      'Sree Bhumi Sporting Club',
      'Dum Dum Park Tarun Sangha',
      'Dum Dum Park Bharat Chakra',
      'Dakshinpara Durgotsab Committee',
    ],
  },
];
