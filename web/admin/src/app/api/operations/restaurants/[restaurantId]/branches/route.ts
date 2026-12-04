import { NextResponse } from "next/server";

import { authenticatedBackendRequest, jsonFromResponse } from "@/lib/backend-api";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ restaurantId: string }> },
) {
  const { restaurantId } = await params;
  if (!/^[1-9]\d*$/.test(restaurantId)) {
    return NextResponse.json(
      { success: false, data: null, message: "رقم المطعم غير صالح", errorCode: "INVALID_RESTAURANT_ID" },
      { status: 400 },
    );
  }
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, data: null, message: "صيغة الطلب غير صالحة", errorCode: "INVALID_JSON" },
      { status: 400 },
    );
  }
  const response = await authenticatedBackendRequest(
    `/business/restaurants/${restaurantId}/branches`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  return jsonFromResponse(response);
}
