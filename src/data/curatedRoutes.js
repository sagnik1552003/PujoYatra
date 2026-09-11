// Geographically sensible routes through real, well-known pandals — every
// name below is verbatim from data/pandals.json (nothing invented; see
// Landing.jsx's own SHOWCASE_NAMES for the same discipline). Shown on the
// landing page grouped by region. Each route resolves to a ?share= link at
// render time via lib/shareRoute.js's buildShareUrl — the exact same
// mechanism a visitor's own shared routes use, so "View route" gets the
// established "don't silently clobber an in-progress route" confirmation
// behaviour for free, with no separate loading path to maintain.
//
// GENERATED FILE — do not hand-edit. Source of truth is ANCHORS in
// scripts/buildCuratedRoutes.mjs (each route's identity, name, blurb, and
// start/end landmarks); this file is produced by folding in every other
// pandal within 180m of the straight-line path between
// consecutive anchors and re-sorting by projected position along that path
// — otherwise a route would silently walk right past a pandal a couple of
// doors down from the road it's already on. Anchors keep their original
// start/end position (the route still reads as "X to Y"); the infill just
// fills the gaps. Regenerate with:
//
//   node scripts/buildCuratedRoutes.mjs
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
      'Grey Street Sarbojanin Durgotsab Committee',
      'Jagat Mukherjee Park',
      'Kumartuli Park Sarbojanin Durgotsab',
      'Kumortuli Sarbojonin Durgotsab',
      'Bagbazar Sarbojanin Durgotsav',
      'Baghbazar Haldar Bari Puja',
      'Bagbazar Palli Durga Pujo',
      'Shyam Square Sarbojanin Durgotsab',
      'Shyambazar Palli Sangha',
      'Shyampukur Adi Sarbojanin Durgotsab Committee',
      'Sikdar Bagan Durga Puja',
      'Hatibagan Sarbojonin',
    ],
  },
  {
    id: 'central-college-street-sealdah',
    region: 'Central Kolkata',
    name: 'College Street to Sealdah',
    blurb: 'Student-para classics around College Square, down to Santosh Mitra Square.',
    pandalNames: [
      'Muhammad Ali Park',
      'College Square Sarbojanin Durgotsab',
      'Thanthania Dutta Bari',
      'Thanthania Mahajati Shakti Sangha',
      'Simla Byayam Samity',
      'Tarun Sporting Club',
      'Chorebagan Sarbojonin',
      'Chorbagan Mitra Bari',
      'Chorbagan Chatterjee Bari',
      'Pataldanga Basu Mullick Family Durgapujo',
      'Adhibasibrinda - Kanai Dhar Lane',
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
      'Falguni Sangha',
      'Harijan Kalyan Sangh',
      'Maddox Square',
      'Beltala Road Shakti Sangha',
      'Hazra Udayan Sangha',
      '64 Pally Durgotsav Committee',
      'Sanghasree Kalighat',
      'Dilip Smriti Sangha',
      'Badamtala Ashar Sangha',
      '66 Pally Sarbojanin Durgotsab',
    ],
  },
  {
    id: 'southwest-behala',
    region: 'South-West Kolkata',
    name: 'Behala’s Sonar Durga',
    blurb: 'A Behala cluster built around the famous gold-idol puja.',
    pandalNames: [
      'Beha Jagatram Mukherjee Durga Puja (Sonar Durga)',
      'Behala Brahmo Samaj',
      'Debdaru Fatak Sarbojanin Durgotsav',
      'Amarendra Bhavan Durga Puja (Roy House Puja)',
      'Behala Natun Sangha',
      "Behala Friends' Club",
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
      'Bangur Avenue Pratirodh Bahini',
      'Dum Dum Park Tarun Sangha',
      'Dum Dum Park Bharat Chakra',
      'Dum Dum Park Tarun Dal',
      'Dakshinpara Durgotsab Committee',
    ],
  },
];
