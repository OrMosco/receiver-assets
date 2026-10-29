import type { PropertyListItem } from "@/lib/data/repository";

export type HeroListing = Pick<
  PropertyListItem,
  | "id"
  | "city"
  | "address"
  | "name"
  | "property_type"
  | "min_price"
  | "auction_at"
  | "days_to_auction"
  | "image_url"
  | "image_is_illustrative"
  | "gush"
>;

export type HeroContent = {
  /** The listing with the nearest deadline that has not passed. */
  spotlight: HeroListing | null;
  /** The next deadlines after the spotlight, soonest first. */
  upcoming: HeroListing[];
};

const UPCOMING = 3;

/**
 * Picks what the mobile hero shows. Only listings with a deadline today or later
 * count, so a passed or undated sale is never promoted as "coming up".
 * There is no paid placement yet: the spotlight is chosen by date alone.
 */
export function heroContent(listings: readonly PropertyListItem[]): HeroContent {
  const dated = comingListings(listings);
  const [spotlight = null, ...rest] = dated;
  return { spotlight, upcoming: rest.slice(0, UPCOMING) };
}

/** Every listing that shares the soonest upcoming deadline. A later day stays off this slide. */
export function nearestDeadlineListings(listings: readonly PropertyListItem[]): HeroListing[] {
  const dated = comingListings(listings);
  const nearest = dated[0];
  if (!nearest) return [];
  return dated.filter((listing) => listing.days_to_auction === nearest.days_to_auction);
}

function comingListings(listings: readonly PropertyListItem[]): HeroListing[] {
  return listings
    .filter((listing) => listing.auction_at !== null && listing.days_to_auction !== null && listing.days_to_auction >= 0)
    .sort((left, right) => new Date(left.auction_at ?? 0).getTime() - new Date(right.auction_at ?? 0).getTime())
    .map(pick);
}

/** Only the fields the client component needs cross the server boundary. */
function pick(listing: PropertyListItem): HeroListing {
  return {
    id: listing.id,
    city: listing.city,
    address: listing.address,
    name: listing.name,
    property_type: listing.property_type,
    min_price: listing.min_price,
    auction_at: listing.auction_at,
    days_to_auction: listing.days_to_auction,
    image_url: listing.image_url,
    image_is_illustrative: listing.image_is_illustrative,
    gush: listing.gush,
  };
}
