import { NextRequest } from "next/server";
import { authenticatedBackendRequest, jsonFromResponse } from "@/lib/backend-api";

const POSITIVE_ID = /^[1-9]\d*$/;

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!POSITIVE_ID.test(id)) {
    return Response.json({ success: false, message: "رقم الكابتن غير صالح" }, { status: 400 });
  }
  const body = await request.json().catch(() => null);
  if (!body) {
    return Response.json({ success: false, message: "بيانات التوريد غير صالحة" }, { status: 400 });
  }
  const response = await authenticatedBackendRequest(`/finance/captains/${id}/cod-deposit`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return jsonFromResponse(response);
}
