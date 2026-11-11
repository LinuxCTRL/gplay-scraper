/**
 * Result model for `app()` — a fully parsed Play Store app details page.
 *
 * Field names mirror upstream `AppParser.format_app_data` so data migrated
 * from the Python library maps 1:1. Fields absent from the page are
 * `undefined`; fields upstream zero-fills keep their zero values.
 */

/** Play Store ratings histogram: counts for 1★..5★ reviews. */
export type RatingsHistogram = [number, number, number, number, number] | number[];

/** Permissions grouped by category. */
export type Permissions = Record<string, string[]>;

/** Complete app details — 57 named fields (upstream parity; 65+ data points
 * counting histogram slots and permission groups). */
export interface AppInfo {
  /** Package id, e.g. `"com.whatsapp"`. */
  appId: string;
  /** App display name. */
  title?: string;
  /** Short tagline under the title. */
  summary?: string;
  /** Full description (HTML stripped, entities decoded). */
  description?: string;
  /** Primary category, e.g. `"Communication"`. */
  genre?: string;
  /** Primary category id, e.g. `"COMMUNICATION"`. */
  genreId?: string;
  /** All category names (upstream returns a single-element array). */
  categories: string[];
  /** Whether the app is available for the requesting device. */
  available: boolean;
  /** Release date, `"Jan 15, 2020"` style (English `lang` only). */
  released?: string;
  /** Whole days since release. */
  appAgeDays?: number;
  /** Last update date (or raw value when not a timestamp). */
  lastUpdated?: string | number;
  /** Icon URL, sized per the `assets` option. */
  icon?: string;
  /** Hero banner URL, sized per the `assets` option. */
  headerImage?: string;
  /** Screenshot URLs, sized per the `assets` option. */
  screenshots: string[];
  /** Promotional video URL. */
  video?: string;
  /** Video poster image URL, sized per the `assets` option. */
  videoImage?: string;
  /** Installs as displayed (`"1,000,000+"`), or `0` when missing. */
  installs: string | number;
  /** Install count bucket, e.g. `1000000`. */
  minInstalls: number;
  /** Precise install count when exposed. */
  realInstalls?: number;
  /** Average installs/day since release. */
  dailyInstalls?: number;
  minDailyInstalls?: number;
  realDailyInstalls?: number;
  /** Average installs/month since release. */
  monthlyInstalls?: number;
  minMonthlyInstalls?: number;
  realMonthlyInstalls?: number;
  /** Average rating (0 when unavailable). */
  score: number;
  /** Total ratings count (0 when unavailable). */
  ratings: number;
  /** Written reviews count (0 when unavailable). */
  reviews: number;
  /** Rating counts for 1★..5★ reviews. */
  histogram: RatingsHistogram;
  /** Whether ads are supported. */
  adSupported?: boolean;
  containsAds: boolean;
  /** App version string. */
  version?: string;
  /** Minimum Android version (number or display string). */
  androidVersion?: string | number;
  /** Max Android API level. */
  maxAndroidApi?: string | number;
  /** Min Android API level. */
  minAndroidApi?: string | number;
  appBundle?: string;
  /** Content rating, e.g. `"Everyone"`. */
  contentRating?: string;
  contentRatingDescription?: string;
  /** Changelog lines of the latest update. */
  whatsNew?: string[];
  /** Permissions grouped by category. */
  permissions: Permissions;
  /** Data-safety summary lines. */
  dataSafety: string[];
  /** Price in major currency units (0 for free). */
  price?: number;
  currency?: string;
  free: boolean;
  offersIAP: boolean;
  /** In-app purchase price range, when exposed. */
  inAppProductPrice?: string;
  /** Whether the price is currently discounted. */
  sale?: boolean;
  /** Pre-discount price, when discounted. */
  originalPrice?: number;
  developer?: string;
  /** Numeric developer id from the developer link. */
  developerId?: string;
  developerEmail?: string;
  developerWebsite?: string;
  developerAddress?: string;
  developerPhone?: string;
  /** Country guessed from developer contact info. */
  publisherCountry: string;
  privacyPolicy?: string;
  /** Canonical Play Store details URL. */
  appUrl: string;
}
