export type DataSource =
  | { kind: "supabase"; url: string; anonKey: string }
  | { kind: "mock" };

export class DataSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DataSourceError";
  }
}

const MISSING_SUPABASE =
  "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY. " +
  "Demo listings are not shown. In-memory mocks are available only when NODE_ENV=development and NEXT_PUBLIC_USE_MOCKS=1.";

/**
 * Supabase wins when both public values are set.
 * Mocks are only the development flag, never a production fallback.
 */
export function resolveDataSource(input: {
  nodeEnv: string | undefined;
  supabaseUrl: string;
  supabaseAnonKey: string;
  useMocks: string;
}): DataSource {
  const url = input.supabaseUrl.trim();
  const anonKey = input.supabaseAnonKey.trim();
  if (url && anonKey) return { kind: "supabase", url, anonKey };
  if (input.nodeEnv === "development" && input.useMocks.trim() === "1") {
    return { kind: "mock" };
  }
  throw new DataSourceError(MISSING_SUPABASE);
}
