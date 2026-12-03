import { supabaseEnv } from "@/lib/data";
import { createSupabaseRepository } from "@/lib/data/supabase";
import { createSessionClient } from "@/lib/supabase/server";
import { authorizePropertyAgentModel } from "@/lib/property-agent/access";
import { propertyAgentEnabled } from "@/lib/property-agent/config";
import { loadEvidence } from "@/lib/property-agent/evidence";
import { propertyChat } from "@/lib/property-agent/handler";
import { askModel } from "@/lib/property-agent/model";
import { writeAnswer } from "@/lib/property-agent/writer";

async function sessionUser() {
  const client = await createSessionClient();
  if (!client) throw new Error("session_unavailable");
  const {data, error} = await client.auth.getUser();
  if (error && error.name !== "AuthSessionMissingError" && error.status !== 401 && error.status !== 403) {
    throw new Error("auth_unavailable");
  }
  return {user: data.user ? {id: data.user.id} : null, error: error ? {name: error.name, status: error.status} : null};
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
    authorizeModel: () => authorizePropertyAgentModel(request, {getUser: sessionUser}),
    ask: askModel,
    write: writeAnswer,
  });
}
