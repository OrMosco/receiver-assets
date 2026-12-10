/**
 * Types for property-details.json. Null means the value was not checked or is unknown.
 * `sources` is internal provenance and is never rendered.
 */

export interface MockFeatureSet {
  property_type: string | null;
  property_type_he: string | null;
  rooms: number | null;
  area_sqm: number | null;
  registered_area_sqm: number | null;
  gross_area_sqm: number | null;
  plot_area_sqm: number | null;
  floor: number | null;
  building_floors: number | null;
  balcony: string | null;
  parking: string | null;
  parking_spaces: number | null;
  elevator: boolean | null;
  mamad: boolean | null;
  storage: string | null;
  year_built: number | null;
  building_age_note: string | null;
  condition: string | null;
  aspects: string[] | null;
  other_features: string[] | null;
  other_features_from_title: string[] | null;
  building_units: number | null;
  building_position: string | null;
}

export interface MockLegalOther {
  label: string;
  value: string;
}

export interface MockLegalStatus {
  rights: string | null;
  building_violations: boolean | null;
  occupancy: string | null;
  mortgage_liens: boolean | null;
  registry_notes: boolean | null;
  completion_certificate_year: number | null;
  other: MockLegalOther[] | null;
}

export interface MockReceiverDetails {
  name: string | null;
  office: string | null;
  phone: string | null;
  email: string | null;
}

export interface MockDocumentDetails {
  title: string;
  url: string | null;
  doc_type: string | null;
  doc_type_he: string | null;
  document_id: string | null;
  approved_for_publish: boolean | null;
}

export interface MockPropertyDetails {
  min_price: number | null;
  floor: number | null;
  building_floors: number | null;
  features: MockFeatureSet;
  legal_status: MockLegalStatus | null;
  receiver: MockReceiverDetails | null;
  documents: MockDocumentDetails[];
  source_url: string | null;
  /** Internal. Do not render. */
  sources?: unknown;
  notes: string[] | null;
}
