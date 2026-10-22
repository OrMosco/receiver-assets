import assert from "node:assert/strict";
import { test } from "node:test";
import { DataSourceError, resolveDataSource } from "./source.ts";

const url = "https://example.supabase.co";
const anonKey = "anon-key";

test("uses supabase when both public values are set", () => {
  assert.deepEqual(
    resolveDataSource({
      nodeEnv: "production",
      supabaseUrl: `  ${url}  `,
      supabaseAnonKey: anonKey,
      useMocks: "1",
    }),
    { kind: "supabase", url, anonKey },
  );
});

test("uses mocks only in development with NEXT_PUBLIC_USE_MOCKS=1", () => {
  assert.deepEqual(
    resolveDataSource({
      nodeEnv: "development",
      supabaseUrl: "",
      supabaseAnonKey: "   ",
      useMocks: "1",
    }),
    { kind: "mock" },
  );
});

test("refuses mocks in production even when the flag is set", () => {
  assert.throws(
    () =>
      resolveDataSource({
        nodeEnv: "production",
        supabaseUrl: "",
        supabaseAnonKey: "",
        useMocks: "1",
      }),
    DataSourceError,
  );
});

test("refuses mocks in development without the flag", () => {
  assert.throws(
    () =>
      resolveDataSource({
        nodeEnv: "development",
        supabaseUrl: "",
        supabaseAnonKey: "",
        useMocks: "",
      }),
    /NEXT_PUBLIC_USE_MOCKS=1/,
  );
});

test("refuses a partial supabase configuration outside development mocks", () => {
  assert.throws(
    () =>
      resolveDataSource({
        nodeEnv: "test",
        supabaseUrl: url,
        supabaseAnonKey: "",
        useMocks: "1",
      }),
    DataSourceError,
  );
});
