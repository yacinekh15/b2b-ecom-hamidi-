/** CSV import / export columns (shared by the browser parser and the server). */
export const CSV_COLUMNS = [
  "reference",
  "categorie",
  "nom_fr",
  "nom_ar",
  "description_fr",
  "description_ar",
  "unite_fr",
  "unite_ar",
  "format_fr",
  "format_ar",
  "contient",
  "prix",
  "visible",
] as const;

export type CsvColumn = (typeof CSV_COLUMNS)[number];

export const MAX_IMPORT_ROWS = 5000;
