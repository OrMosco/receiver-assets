import { supabaseEnv } from "@/lib/data";
import { createSupabaseRepository } from "@/lib/data/supabase";
import { createSessionClient } from "@/lib/supabase/server";
import { propertyAgentEnabled } from "@/lib/property-agent/config";
import { loadEvidence } from "@/lib/property-agent/evidence";
import { propertyChat } from "@/lib/property-agent/handler";
import { askModel } from "@/lib/property-agent/model";

// Internal preview only. This per-instance counter limits accidental repeated calls;
// the provider account's spending limit supplies the cross-instance ceiling.
const testers = new Map<string, {day: string; count: number}>();

async function authorizeModel(): Promise<"allowed" | "guest" | "forbidden" | "limited"> {
  const allow = process.env.PROPERTY_AGENT_TESTER_IDS?.split(",").map(id => id.trim());
  if (!allow?.length) return "forbidden";
  const client = await createSessionClient();
  if (!client) throw new Error("session_unavailable");
  const {data, error} = await client.auth.getUser();
  if (error && error.name !== "AuthSessionMissingError" && error.status !== 401 && error.status !== 403) {
    throw new Error("auth_unavailable");
  }
  if (!data.user) return "guest";
  if (!allow.includes(data.user.id)) return "forbidden";
  const day = new Date().toISOString().slice(0, 10);
  const prior = testers.get(data.user.id);
  const count = prior?.day === day ? prior.count : 0;
  if (count >= 10) return "limited";
  testers.set(data.user.id, {day, count: count + 1});
  return "allowed";
}

export async function POST(request: Request, context: RouteContext<"/api/properties/[id]/chat">) {
  const {id} = await context.params;
  return propertyChat(request, id, {
    enabled: propertyAgentEnabled(),
    modelEnabled: process.env.PROPERTY_AGENT_MODEL_ENABLED === "true",
    async load(propertyId) {
      const env = supabaseEnv();
      if (!env) throw new Error("data_unavailable");
      return loadEvidence(createSupabaseRepository(env.url, env.anonKey), propertyId);
    },
    authorizeModel,
    ask: askModel,
  });
}
