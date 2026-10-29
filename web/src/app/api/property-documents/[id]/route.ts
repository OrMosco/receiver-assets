import "server-only";

import { connection } from "next/server";
import {
  createApprovedDocumentSignedUrl,
  handlePropertyDocumentUrl,
  toPropertyDocumentsClient,
} from "@/lib/server/property-documents";
import { getServiceRoleClient } from "@/lib/server/service-role";

/**
 * Short-lived signed URL for one approved document on a public listing.
 * 404 when the id is unknown, the document is not approved, or the listing
 * is not publicly visible. The body is only `{ url, expiresAt }`.
 */
export async function GET(
  _request: Request,
  context: RouteContext<"/api/property-documents/[id]">,
): Promise<Response> {
  await connection();
  const { id } = await context.params;
  return handlePropertyDocumentUrl(id, async (documentId) => {
    try {
      return await createApprovedDocumentSignedUrl(
        documentId,
        toPropertyDocumentsClient(getServiceRoleClient()),
      );
    } catch (error) {
      console.error("[receiver-properties] document signed url failed");
      throw error;
    }
  });
}
