Drop a real photo you have the rights to use here, named exactly after the
pandal's slug (see the URL / the console output of buildPandalPages.mjs):

  sovabazar-rajbari.jpg
  deshapriya-park.jpg
  ...

Supported extensions: .jpg, .jpeg, .png, .webp — first match wins.
buildPandalPages.mjs picks these up automatically, no code change needed.

To credit the photographer/license (required for most Creative Commons
photos), add a "photo" field to that pandal's entry in
scripts/pandalContent.mjs:

  photo: {
    alt: 'Description of the photo',
    credit: 'Photo by Jane Doe, CC BY-SA 4.0',
    creditUrl: 'https://link-to-the-original-or-license',
  },

Do not put in a photo you found on another site/social media without
checking you actually have the right to reuse it — most pandal photos
online belong to the photographer or publication that took them, and this
site carries ads, which raises the stakes on getting that wrong.
