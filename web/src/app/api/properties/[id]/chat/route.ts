import { supabaseEnv } from "@/lib/data";
import { createSupabaseRepository } from "@/lib/data/supabase";
import { createSessionClient } from "@/lib/supabase/server";
import { authorizePropertyAgentModel } from "@/lib/property-agent/access";
import { propertyAgentEnabled } from "@/lib/property-agent/config";
import { buildContext, packContext } from "@/lib/property-agent/context";
import { loadDocumentExcerpts } from "@/lib/property-agent/document-excerpts";
import { loadEvidence } from "@/lib/property-agent/evidence";
import { propertyChat } from "@/lib/property-agent/handler";
import { reviseAnswer, writeAnswer } from "@/lib/property-agent/writer";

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
      const repo = createSupabaseRepository(env.url, env.anonKey);
      const property = await repo.getActiveProperty(propertyId);
      const facts = await loadEvidence(repo, propertyId);
      if (!property || !facts) return null;
      const appraisal = await repo.getAppraisalFacts(propertyId);
      const excerpts = await loadDocumentExcerpts(propertyId);
      return {facts, ...packContext(buildContext({property, appraisal, excerpts}))};
    },
    authorizeModel: () => authorizePropertyAgentModel(request, {getUser: sessionUser}),
    write: writeAnswer,
    revise: reviseAnswer,
  });
}
