import { authenticatedBackendRequest } from "@/lib/backend-api";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; documentId: string }> },
) {
  const { id, documentId } = await params;
  if (!/^[1-9]\d*$/.test(id) || !/^[1-9]\d*$/.test(documentId)) {
    return Response.json(
      { success: false, data: null, message: "رقم الوثيقة غير صالح", errorCode: "INVALID_DOCUMENT_ID" },
      { status: 400 },
    );
  }
  const response = await authenticatedBackendRequest(
    `/applications/${id}/documents/${documentId}`,
  );
  return new Response(response.body, {
    status: response.status,
    headers: {
      "content-type": response.headers.get("content-type") ?? "application/octet-stream",
      "content-disposition": response.headers.get("content-disposition") ?? "attachment",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
