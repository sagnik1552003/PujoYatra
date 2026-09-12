// Hand-authored editorial content for the pandal blog pages
// (public/pandal/<slug>/index.html, built by scripts/buildPandalPages.mjs).
//
// Keyed by the exact `n` field from src/data/pandals.json — every fact below
// was pulled from real, cited sources during research for this feature, not
// invented (see the project's established honesty rule: routeGeometry.js
// never fakes distances, Landing.jsx's SHOWCASE_NAMES are all verbatim data —
// this file follows the same discipline for prose). Where a source didn't
// confirm something (an exact founding year, a specific claim), it's simply
// left out rather than guessed.
//
// This is a PILOT BATCH — 12 flagship pandals with real researched history.
// Every other pandal in pandals.json gets a page built from data fields only
// (name, area, locality, map) plus an honest "history not yet researched"
// note, once this pilot is reviewed and the batch is expanded.
//
// Each entry:
//   summary   — 1–2 sentence hook for meta description + page intro
//   history   — array of prose paragraphs (plain text, no markup)
//   sources   — [{ title, url }] the facts above were drawn from
export const PANDAL_CONTENT = {
  'Sovabazar Rajbari': {
    summary:
      "Kolkata's oldest recorded Durga Puja, begun in 1757 by Raja Nabakrishna Deb in the aftermath of the Battle of Plassey — still run inside the same rajbari, with rituals unchanged for over two and a half centuries.",
    history: [
      "The Sovabazar Rajbari puja is usually cited as the first Durga Puja held in Kolkata by an Indian family, dating to 1757 — the same year the East India Company defeated Siraj-ud-Daulah at the Battle of Plassey. Its founder, Raja Nabakrishna Dev, had worked closely with the British in the years leading up to that battle (he had served as a munshi, or clerical assistant, to Warren Hastings), and the puja is remembered as much as a victory celebration as a religious one — thrown, by most accounts, partly to host Robert Clive and other East India Company officers at the newly built Sovabazar palace.",
      "More than 250 years on, the puja still runs to its own fixed customs rather than the yearly theme changes that define most modern pandals. The idol is made in the traditional ekchala style — all of Durga and her children framed within a single arched backdrop — every year, without variation. One local detail that regularly surprises visitors: the lion at the goddess's feet is given a horse's face (locally called Gotokmukhi Singha) rather than the usual lion's head, a quirk specific to this rajbari's idol.",
      "The ritual calendar has its own fixed set-pieces too: a Kalabou Snan procession that carries the ceremonial banana-plant \"bride\" to the Ganges under a red velvet umbrella, 108 earthen lamps lit on Ashtami night preceded by ceremonial gunfire, and — on immersion day — a custom in which two boats are used and deliberately allowed to separate mid-river. The puja is held inside a thakur dalan, an open columned hall built specifically for this kind of worship, within the rajbari itself.",
    ],
    sources: [
      { title: 'Sovabazar Raj — Wikipedia', url: 'https://en.wikipedia.org/wiki/Sovabazar_Raj' },
      {
        title: 'Sovabazar Rajbari Durga Puja 2025: Kolkata’s Oldest Heritage — The Holiday Story',
        url: 'https://www.theholidaystory.com/sovabazar-rajbari-durga-puja/',
      },
    ],
  },

  'Deshapriya Park': {
    summary:
      "A South Kolkata sarbojanin puja running since 1938, best known for 2015's 88-foot Durga — once the tallest in the world and still the reason a lot of visitors know the name.",
    history: [
      "The sarbojanin (community) Durga Puja on Rasbehari Avenue opposite Deshapriya Park has been running since 1938, making it one of the older community pujas in South Kolkata. For most of its history it drew a steady local crowd; that changed in 2015, when the organisers built a Durga idol 88 feet tall — at the time, the tallest Durga idol ever made. The scale of the project (reported at around ₹2.5 crore, with cement major Star Cement contributing roughly ₹5 crore in sponsorship) meant the sculptors, led by Mintu Pal, built it in fibreglass and cement rather than the traditional clay, simply because clay couldn't have held its own weight at that height.",
      "The 88-foot idol went on to be listed in the Limca Book of Records, the Indian Book of Records and the Asia Book of Records, and photos of it circulated widely enough that Amitabh Bachchan himself shared them. The puja leaned into the scale in the years after: a 1,000-armed idol battling a hundred demons in 2016, a Mahishmati-palace pandal inspired by the film Baahubali in 2017, and continued large-scale annual builds since (Jyoti in 2023, Jalchobi in 2025).",
    ],
    sources: [
      {
        title: 'Deshapriya Park Durga Puja 2025: Kolkata’s Iconic Pandal Guide — The Holiday Story',
        url: 'https://www.theholidaystory.com/deshapriya-park-durga-puja/',
      },
      {
        title: 'Biggest Durga idol in Kolkata Deshapriya Park — India TV News',
        url: 'https://www.indiatvnews.com/news/india/biggest-durga-idol-in-kolkata-deshapriya-park-55373.html',
      },
    ],
  },

  'Muhammad Ali Park': {
    summary:
      'A Central Kolkata puja running since 1969 on Chittaranjan Avenue, known for grand architectural-replica pandals — and, since 2019, for a real structural scare underneath the park itself.',
    history: [
      "The Durga Puja at Muhammad Ali Park, on Chittaranjan Avenue near College Square and Calcutta University, has been organised since 1969. It's built a reputation over the decades as a reliable crowd-puller specifically for its architecture-focused pandals — builds that recreate real monuments and temples in detail, paired with elaborate stretches of lighting across the park.",
      "In 2019, the puja's home ran into an unusual problem: the wall of a British-era underground reservoir beneath the park collapsed, and experts from Jadavpur University subsequently declared the structure unsafe for public gatherings. The organisers were forced to shift that year's celebrations to an adjacent fire station on Central Avenue while repairs to the park were worked out — a rare case of a Kolkata puja's history being shaped by the ground underneath it rather than the pandal above it.",
    ],
    sources: [
      {
        title: 'Mohammad Ali Park Durga Puja — Kolkata Dekho',
        url: 'https://kolkatadekho.com/culture-food/mohammad-ali-park-durga-puja/',
      },
    ],
  },

  'Chetla Agrani Club': {
    summary:
      "A Chetla puja known for elaborate, big-budget devotional builds and for the political weight it draws every year — the club's chief patron is Kolkata's mayor.",
    history: [
      "Chetla Agrani Club, on Peary Mohan Roy Road in Chetla, South Kolkata, runs one of the city's higher-profile Durga Pujas — the kind that regularly draws the state's top political figures on inauguration day, a pattern that's been widely reported year after year. Kolkata mayor Firhad Hakim serves as the puja's chief patron.",
      "The club leans toward large-scale devotional set-pieces rather than pop-culture themes. Its 2025 pandal, titled \"Amrit Kumbher Shondhane\" (In Search of the Nectar), depicted the Samudra Manthan — the mythological churning of the cosmic ocean — built around a Shivalinga constructed from more than 3 crore (30 million) rudraksha beads, with a goddess idol presented in her Brahmacharini form and live percussion performers brought in from Allahabad and Varanasi for the festival.",
    ],
    sources: [
      {
        title: 'Chetla Agrani Durga Puja pandal showcases ‘Samudra Manthan’ theme with over 3 crore rudraksha — ANI News',
        url: 'https://aninews.in/news/national/general-news/chetla-agrani-durga-puja-pandal-showcases-samudra-manthan-theme-with-over-3-crore-rudraksha20250926042043/',
      },
      { title: 'Chetla Agrani Club — official site', url: 'https://chetlaagraniclub.com/' },
    ],
  },

  'Sree Bhumi Sporting Club': {
    summary:
      'A Lake Town puja running since 1969, famous for near-full-scale replicas of global landmarks every single year — from the Vatican to Disneyland to Burj Khalifa.',
    history: [
      "Sree Bhumi Sporting Club, on Canal Street in Lake Town, South Dumdum, has been holding its Durga Puja since 1969. It's built its identity almost entirely around scale and spectacle: nearly every year since the mid-2010s, the club has recreated a famous global landmark as its pandal, at a size and level of detail unusual even by Kolkata's own high standards for theme pandals.",
      "The list of past builds reads like a world tour: the Jagannath Temple (2016), a Baahubali-inspired build (2017), Rani Padmavati's palace (2018), a Chandragupta Maurya palace (2019), the Kedarnath Temple (2020), the Burj Khalifa (2021), Vatican City (2022), Disneyland (2023), the Tirupati Balaji Temple (2024), and a replica of the BAPS Swaminarayan Akshardham temple in New Jersey (2025). The consistency of that ambition is a big part of why Sree Bhumi is regularly named among North Kolkata's most-visited pujas.",
    ],
    sources: [
      {
        title: 'Sreebhumi Sporting Club Durga Puja 2025: Theme & Pandal Guide — The Holiday Story',
        url: 'https://www.theholidaystory.com/sreebhumi-sporting-club-durga-puja/',
      },
    ],
  },

  'Mudiali Club': {
    summary:
      'A puja marking its 91st year in 2025, known for the opposite of Sree Bhumi’s scale — handcrafted, traditionally styled pandals built in clay and terracotta by the same family of artisans for three generations.',
    history: [
      "Mudiali Club's Durga Puja celebrated its 91st year in 2025, putting its founding at roughly 1934 or 1935 — making it one of South Kolkata's longer-running community pujas. Where clubs like Sree Bhumi have built their reputation on scale, Mudiali has built its on craftsmanship: its pandals are known for leaning on natural materials — clay and terracotta in particular — worked in a traditional Daaker Saaj-influenced style, rather than the fibreglass-and-steel builds common elsewhere.",
      "The idol itself has reportedly been crafted by the third generation of the same family of artisans, a continuity that's central to how the club frames its Puja: as a deliberate act of preserving Bengali craft traditions rather than chasing a new theme every year. The 2025 theme, \"Atmashuddhi\" (self-purification), extended that same idea into the pandal's design. Construction typically begins immediately after the previous year's immersion and involves 50 to 75 workers across the build.",
    ],
    sources: [
      {
        title:
          'Durga Puja: Kolkata’s Mudiali Club Pandal honors Bengali craftsmanship, highlights use of natural elements — ANI News',
        url: 'https://aninews.in/news/national/general-news/durga-puja-kolkatas-mudiali-club-pandal-honors-bengali-craftsmanship-highlights-use-of-natural-elements20250930210843/',
      },
    ],
  },

  'College Square Sarbojanin Durgotsab': {
    summary:
      "The puja that turns College Square's historic pond into part of the pandal itself — an illuminated reflection few other Kolkata pujas can copy simply because few have a body of water to work with.",
    history: [
      "College Square Sarbojanin Durgotsab sits in the middle of Central Kolkata's College Street neighbourhood, beside Calcutta University and Presidency University, built around the large rectangular tank at the centre of College Square itself. What sets it apart from almost every other pandal in the city is purely geographic: the pond gives the organisers a still, reflective surface to light up, and the puja has leaned into that every year with elaborate waterside illumination that mirrors the pandal back at itself across the water.",
      "That reflection effect is the reason the puja draws a steady stream of tourists and photographers on top of its regular local crowd of students and College Street regulars. Recent builds have used the water even more deliberately — the 2025 theme, an Angkor Wat-inspired temple build, was designed specifically with the pond's reflection of its architecture in mind.",
    ],
    sources: [
      {
        title: 'College Square Sarbojanin Durgotsab Durga Puja Pandal — Pandalgo',
        url: 'https://pandalgo.in/pandals/college-square-sarbojanin-durgotsab',
      },
    ],
  },

  'Bagbazar Sarbojanin Durgotsav': {
    summary:
      'One of Kolkata’s oldest community pujas, tracing back to 1919 and shaped directly by Netaji Subhas Chandra Bose, who was its president for two years in the run-up to World War II.',
    history: [
      "Bagbazar Sarbojanin Durgotsav traces its origins to 1919, when it began under the name Nebubagan Baroyari Durga-puja at Sarkar House on Baghbazar Street. Over the following decade it moved several times — to Bagbazar Street in 1924, to Kantapukur in 1925, and to the Bagbazar Kali temple in 1927 — before social worker Nagendra Nath Ghoshal formalised the organisation and gave it its current name around 1926.",
      "The puja's growth into a major public event is credited to Durgacharan Bandyopadhyay, elected president in 1930, who expanded it into a large-scale exhibition with backing from the Calcutta Corporation. That same year, Netaji Subhas Chandra Bose approved the committee's use of a site formerly used as a metal yard; Bose went on to serve as the puja's president from 1938 to 1939, and personally donated 500 rupees to it.",
      "More than a century on, the puja still keeps to its old calendar — opening on Shukla Panchami and closing on Lakshmi Puja day — with its Birastami and Sindur Utsab celebrations still central to how it's marked every year, alongside the public exhibition component that's been part of it since 1929–30.",
    ],
    sources: [
      { title: 'Welcome to Baghbazar (Bagbazar) Sarbojanin Durgotsav and Exhibition', url: 'https://www.bsde.org/about.php' },
    ],
  },

  'Santosh Mitra Square': {
    summary:
      "Named for a 31-year-old freedom fighter executed by the British in 1931, this Bowbazar square has become one of Kolkata's biggest stages for giant replica pandals.",
    history: [
      "Santosh Mitra Square, near Lebutala in Bowbazar, is named after Santosh Kumar Mitra — born in Kolkata on 15 August 1900, and executed by British police at Hijli Detention Camp on 16 September 1931, aged 31, alongside fellow prisoner Tarakeswar Sengupta. Mitra had joined the Indian National Congress before turning to more direct resistance after the Non-Cooperation Movement was called off; he founded the Swaraj Sevak Sangha and was arrested in 1923 in connection with the Shankharitola Murder Case. He had graduated from the University of Calcutta in 1919 and gone on to complete an M.A. and an LL.B.",
      "The square that carries his name has, in the decades since, become one of the city's most reliable venues for large-scale replica pandals — builds that recreate real landmarks in painstaking detail, such as a 2024 pandal modelled on the Ram Mandir in Ayodhya. It's also served, at various points in its history, as a site for political rallies, a role that sits alongside its identity as a Puja venue.",
    ],
    sources: [
      { title: 'Santosh Kumar Mitra — Wikipedia', url: 'https://en.wikipedia.org/wiki/Santosh_Kumar_Mitra' },
      {
        title: 'Santosh Mitra Square Kolkata — Kolkata Tourism',
        url: 'https://kolkatatourism.travel/santosh-mitra-square-kolkata',
      },
    ],
  },

  'Ekdalia Evergreen Club': {
    summary:
      "A Gariahat puja running since 1943 that has built its name on faithful temple-replica pandals — the Golden Temple, Meenakshi Temple, Brihadisvara Temple — rather than chasing pop-culture themes.",
    history: [
      "Ekdalia Evergreen Club has held its Durga Puja on Ekdalia Road in Ballygunge, near Gariahat in South Kolkata, since 1943. Among the neighbourhood's cluster of famous pujas, it's carved out a distinct identity by consistently building close architectural replicas of real temples rather than film sets or global landmarks: the Golden Temple of Vellore in 2012, the Meenakshi Temple in 2016, the Brihadisvara Temple of Thanjavur in 2018, and the Arunachaleswarar Temple of Tiruvannamalai in 2025 are among the builds it's known for.",
      "That temple-replica approach is usually paired with an elaborate chandelier-lit interior and a traditionally styled idol rather than an experimental one. The puja also had a long-standing patron in West Bengal minister Subrata Mukherjee, who supported it from 1972 until his death.",
    ],
    sources: [
      {
        title: 'Ekdalia Evergreen Club Durga Puja 2025: Award-Winning Pandal — The Holiday Story',
        url: 'https://www.theholidaystory.com/ekdalia-evergreen-club-durga-puja/',
      },
    ],
  },

  'Suruchi Sangha': {
    summary:
      'A New Alipore puja since 1952, and one of the earlier Kolkata clubs to put real money behind making its publicity materials less wasteful.',
    history: [
      "Suruchi Sangha has run its Durga Puja in the New Alipore area of South Kolkata since 1952, marking its 70th anniversary in 2023 with the theme \"Maa Tor Eki Onge Eto Roop\" (Mother, you hold so many forms within one body). The club's chief patrons include a West Bengal cabinet minister and the local MLA for Tollygunge.",
      "In 2023 the club took a concrete step on sustainability that set it apart from most Kolkata pujas: it replaced the roughly 350 publicity hoardings it puts up across Kolkata and its suburbs every year — normally printed on vinyl — with versions made of cotton and canvas, using lead-free ink. It's a small but genuinely measurable change, in a festival where plastic and vinyl waste from just this kind of publicity material is a well-documented problem every October.",
    ],
    sources: [
      {
        title: "Kolkata's Suruchi Sangha Durga Puja goes Green with eco-friendly hoardings — The CSR Journal",
        url: 'https://thecsrjournal.in/kolkata-suruchi-sangha-durga-puja-goes-green-eco-friendly-hoardings/',
      },
    ],
  },

  'Kumartuli Park Sarbojanin Durgotsab': {
    summary:
      "Founded in 1931 a few lanes from Kumortuli's potters' colony, and shaped in 1938 by a president who happened to be Netaji Subhas Chandra Bose.",
    history: [
      "Kumartuli Park Sarbojanin Durgotsab was established in 1931 at Hatkhola, close to Bagbazar and the Sovabazar ferry ghat in North Kolkata (its address today is 1/A Durgacharan Banerjee Street). In 1938, the committee appointed Netaji Subhas Chandra Bose as its president — and it was Bose who proposed a specific, lasting change to the idol itself: switching it from the older ekchala form (Durga and her children framed within a single arch) to the more elaborate panchachala form, as a way of keeping the tradition from growing stagnant.",
      "The puja sits right beside Kumortuli, the riverside colony of potters and sculptors who hand-build the clay idols worshipped not just across Kolkata but in pandals well beyond the city and, increasingly, abroad. That proximity gives the puja a particular resonance: it's organised, in effect, on the doorstep of the very artisans whose work makes the whole festival possible.",
    ],
    sources: [
      {
        title: 'Kumartuli Sarbojanin Durga Puja 2025: Artistic Heritage Guide — The Holiday Story',
        url: 'https://www.theholidaystory.com/kumartuli-sarbojanin-durga-puja/',
      },
    ],
  },
};
