import { NextResponse } from "next/server";

import { authenticatedBackendRequest, clearAuthCookies } from "@/lib/backend-api";

export async function POST() {
  try {
    await authenticatedBackendRequest("/auth/logout", { method: "POST" });
  } finally {
    await clearAuthCookies();
  }
  return NextResponse.json({
    success: true,
    data: null,
    message: "تم تسجيل الخروج",
    errorCode: null,
  });
}
