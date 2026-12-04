import { NextResponse } from "next/server";

import { authenticatedBackendRequest, jsonFromResponse } from "@/lib/backend-api";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ branchId: string }> },
) {
  const { branchId } = await params;
  if (!/^[1-9]\d*$/.test(branchId)) {
    return NextResponse.json(
      { success: false, data: null, message: "رقم الفرع غير صالح", errorCode: "INVALID_BRANCH_ID" },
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
  const response = await authenticatedBackendRequest(`/business/branches/${branchId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return jsonFromResponse(response);
}
