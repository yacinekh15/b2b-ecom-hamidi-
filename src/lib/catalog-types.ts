/** Already localized product data handed to client components. */
export type CatalogFormat = {
  id: number;
  label: string;
  units: number;
  inStock: boolean;
  /** null when the viewer may not see prices (never sent to visitors) */
  price: number | null;
  /** normal price, set only when the viewer's price differs (special/discount) */
  basePrice: number | null;
};

export type CatalogProduct = {
  id: number;
  sku: string | null;
  name: string;
  /** name in the other language (search suggestions show both) */
  altName: string;
  description: string | null;
  categoryId: number | null;
  categoryName: string | null;
  /** name of one item: "bouteille" */
  unit: string;
  /** large photos (product page, Détails) */
  images: string[];
  /** thumbnails, same order (list rows, suggestions, cards) */
  thumbs: string[];
  formats: CatalogFormat[];
};

export type CatalogCategory = { id: number; name: string; parentId: number | null };
