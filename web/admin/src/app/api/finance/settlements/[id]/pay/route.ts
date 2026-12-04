import { NextRequest } from "next/server";
import { authenticatedBackendRequest, jsonFromResponse } from "@/lib/backend-api";

const POSITIVE_ID = /^[1-9]\d*$/;

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!POSITIVE_ID.test(id)) {
    return Response.json({ success: false, message: "رقم التسوية غير صالح" }, { status: 400 });
  }
  const body = await request.json().catch(() => ({}));
  const response = await authenticatedBackendRequest(`/finance/settlements/${id}/pay`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return jsonFromResponse(response);
}
