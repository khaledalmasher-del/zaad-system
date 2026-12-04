import { NextResponse } from "next/server";

import {
  authenticatedBackendRequest,
  jsonFromResponse,
} from "@/lib/backend-api";

export async function POST(request: Request) {
  let input: { id?: unknown; decision?: unknown; reason?: unknown };
  try {
    input = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, data: null, message: "صيغة الطلب غير صالحة", errorCode: "INVALID_JSON" },
      { status: 400 },
    );
  }
  if (
    (typeof input.id !== "string" && typeof input.id !== "number") ||
    !/^[1-9]\d*$/.test(String(input.id)) ||
    !["approved", "rejected"].includes(String(input.decision))
  ) {
    return NextResponse.json(
      { success: false, data: null, message: "قرار المراجعة غير صالح", errorCode: "INVALID_DECISION" },
      { status: 400 },
    );
  }

  const response = await authenticatedBackendRequest(
    `/applications/${String(input.id)}/decision`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        decision: input.decision,
        reason: input.reason,
      }),
    },
  );
  return jsonFromResponse(response);
}
