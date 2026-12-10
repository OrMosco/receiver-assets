import test from "node:test";
import assert from "node:assert/strict";
import { propertyAgentAnonymousPreviewAllowed, propertyAgentEnabled } from "@/lib/property-agent/config";

function withEnv(values: Record<string, string | undefined>, run: () => void) {
  const keys = Object.keys(values);
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("property agent stays off in production even when the flag is on", () => {
  withEnv({PROPERTY_AGENT_ENABLED: "true", VERCEL_ENV: "production"}, () => {
    assert.equal(propertyAgentEnabled(), false);
  });
  withEnv({PROPERTY_AGENT_ENABLED: "true", VERCEL_ENV: "preview"}, () => {
    assert.equal(propertyAgentEnabled(), true);
  });
});

test("anonymous paid routing is allowed only on Vercel Preview", () => {
  withEnv({PROPERTY_AGENT_ALLOW_ANONYMOUS_PREVIEW: "true", VERCEL_ENV: "preview"}, () => {
    assert.equal(propertyAgentAnonymousPreviewAllowed(), true);
  });
  withEnv({PROPERTY_AGENT_ALLOW_ANONYMOUS_PREVIEW: "true", VERCEL_ENV: "production"}, () => {
    assert.equal(propertyAgentAnonymousPreviewAllowed(), false);
  });
  withEnv({PROPERTY_AGENT_ALLOW_ANONYMOUS_PREVIEW: "true", VERCEL_ENV: "development"}, () => {
    assert.equal(propertyAgentAnonymousPreviewAllowed(), false);
  });
  withEnv({PROPERTY_AGENT_ALLOW_ANONYMOUS_PREVIEW: "true", VERCEL_ENV: undefined}, () => {
    assert.equal(propertyAgentAnonymousPreviewAllowed(), false);
  });
  withEnv({PROPERTY_AGENT_ALLOW_ANONYMOUS_PREVIEW: "false", VERCEL_ENV: "preview"}, () => {
    assert.equal(propertyAgentAnonymousPreviewAllowed(), false);
  });
  withEnv({PROPERTY_AGENT_ALLOW_ANONYMOUS_PREVIEW: undefined, VERCEL_ENV: "preview"}, () => {
    assert.equal(propertyAgentAnonymousPreviewAllowed(), false);
  });
});
