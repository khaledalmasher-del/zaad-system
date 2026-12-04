import { NextRequest } from "next/server";
import { authenticatedBackendRequest, jsonFromResponse } from "@/lib/backend-api";

export async function GET() {
  const response = await authenticatedBackendRequest("/finance/rules");
  return jsonFromResponse(response);
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body) {
    return Response.json({ success: false, message: "بيانات القاعدة غير صالحة" }, { status: 400 });
  }
  const response = await authenticatedBackendRequest("/finance/rules", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return jsonFromResponse(response);
}
