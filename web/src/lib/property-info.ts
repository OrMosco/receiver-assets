export const saleKinds = ["regular", "auction"] as const;
export type SaleKind = (typeof saleKinds)[number];

export type DocumentFact = {
  fact: string;
  source: string;
};

export type DownloadableDocument = {
  title: string;
  typeLabel: string;
  extension: "pdf" | "xlsx";
  date: string;
  dateLabel: string;
  href: string;
  fileName: string;
};

export type PropertyUpdate = {
  date: string;
  label: string;
  text: string;
};
