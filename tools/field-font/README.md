# Field-card export font

The export-only Noto Sans TC subset comes from Google Fonts commit `3be1884c48c3e45b52ecc725676a08f87776373e`. Its source TTF has SHA-256 `864727d210d54f2537bbe23b3a839436c3992af72de9322af5270897246bd44f`. It is used with the included SIL Open Font License. [Pinned source](https://github.com/google/fonts/tree/3be1884c48c3e45b52ecc725676a08f87776373e/ofl/notosanstc)

The subset contains printable ASCII, glyphs used in `src/CampusLinkDetails.tsx`, and the field symbols `−‑→←↗↓↑`. If field copy adds characters, build that character list again and run `pyftsubset <source.ttf> --text-file=<glyph-list> --flavor=woff --output-file=tools/field-font/noto-sans-tc.woff`. Review both language PDFs after changing the export font. This file is used by the exporter outside the public asset tree.
