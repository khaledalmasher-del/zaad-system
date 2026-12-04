import { NextRequest } from "next/server";
import { authenticatedBackendRequest, jsonFromResponse } from "@/lib/backend-api";

const POSITIVE_ID = /^[1-9]\d*$/;

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!POSITIVE_ID.test(id)) {
    return Response.json({ success: false, message: "رقم المطعم غير صالح" }, { status: 400 });
  }
  const body = await request.json().catch(() => null);
  if (!body) {
    return Response.json({ success: false, message: "بيانات النسبة غير صالحة" }, { status: 400 });
  }
  const response = await authenticatedBackendRequest(`/admin/restaurants/${id}/commission`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return jsonFromResponse(response);
}
