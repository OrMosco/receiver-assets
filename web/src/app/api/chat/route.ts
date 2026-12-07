import { loadPropertyContext } from "@/lib/property-agent/load";
import { writeAnswer, reviseAnswer } from "@/lib/property-agent/writer";
import { supabaseEnv } from "@/lib/data";
import { createSupabaseRepository } from "@/lib/data/supabase";
import { createSessionClient } from "@/lib/supabase/server";
import { authorizeSiteChat } from "@/lib/site-chat/access";
import { siteChatEnabled, siteChatModelEnabled } from "@/lib/site-chat/config";
import { siteChat } from "@/lib/site-chat/handler";
import { planTurn } from "@/lib/site-chat/planner";
import { recordSpend } from "@/lib/site-chat/quota";
import { loadWorkspace } from "@/lib/site-chat/workspace";
import { writeSiteAnswer } from "@/lib/site-chat/writer";

async function sessionUser() {
  const client = await createSessionClient();
  if (!client) return { user: null };
  const { data } = await client.auth.getUser();
  return { user: data.user ? { id: data.user.id } : null };
}

export async function POST(request: Request) {
  return siteChat(request, {
    enabled: siteChatEnabled(),
    modelEnabled: siteChatModelEnabled(),
    loadPropertyContext,
    writeProperty: (q, history, sections, signal) => writeAnswer(q, history, sections, signal, undefined, recordSpend),
    reviseProperty: (q, history, sections, signal) => reviseAnswer(q, history, sections, signal, undefined, recordSpend),
    async workspace() {
      const env = supabaseEnv();
      if (!env) throw new Error("data_unavailable");
      return loadWorkspace(createSupabaseRepository(env.url, env.anonKey));
    },
    authorizeModel: () => authorizeSiteChat(request, sessionUser),
    async plan(...args) {
      const result = await planTurn(...args);
      recordSpend(result.usd);
      return result;
    },
    write: (question, history, facts, note, signal) => writeSiteAnswer(question, history, facts, note, signal, recordSpend),
  });
}
