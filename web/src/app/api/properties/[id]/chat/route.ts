import { loadPropertyContext } from "@/lib/property-agent/load";
import { createSessionClient } from "@/lib/supabase/server";
import { authorizePropertyAgentModel } from "@/lib/property-agent/access";
import { propertyAgentEnabled } from "@/lib/property-agent/config";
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
    load: loadPropertyContext,
    authorizeModel: () => authorizePropertyAgentModel(request, {getUser: sessionUser}),
    write: writeAnswer,
    revise: reviseAnswer,
  });
}
