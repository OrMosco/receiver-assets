import { supabaseEnv } from "@/lib/data";
import { createSupabaseRepository } from "@/lib/data/supabase";
import { buildContext, packContext } from "@/lib/property-agent/context";
import { loadDocumentExcerpts } from "@/lib/property-agent/document-excerpts";
import { loadEvidence } from "@/lib/property-agent/evidence";

export async function loadPropertyContext(propertyId: string) {
  const env = supabaseEnv();
  if (!env) throw new Error("data_unavailable");
  const repo = createSupabaseRepository(env.url, env.anonKey);
  const property = await repo.getActiveProperty(propertyId);
  const facts = await loadEvidence(repo, propertyId);
  if (!property || !facts) return null;
  const appraisal = await repo.getAppraisalFacts(propertyId);
  const excerpts = await loadDocumentExcerpts(propertyId);
  return {facts, ...packContext(buildContext({property, appraisal, excerpts}))};
}
