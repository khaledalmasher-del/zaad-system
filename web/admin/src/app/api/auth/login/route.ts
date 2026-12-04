import { NextResponse } from "next/server";

import { backendUrl, setAuthCookies } from "@/lib/backend-api";

export async function POST(request: Request) {
  let input: { login?: unknown; password?: unknown };
  try {
    input = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, data: null, message: "صيغة الطلب غير صالحة", errorCode: "INVALID_JSON" },
      { status: 400 },
    );
  }

  if (typeof input.login !== "string" || typeof input.password !== "string") {
    return NextResponse.json(
      { success: false, data: null, message: "أدخل بيانات الدخول", errorCode: "INVALID_CREDENTIALS" },
      { status: 400 },
    );
  }

  let response: Response;
  try {
    response = await fetch(backendUrl("/auth/login"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json(
      { success: false, data: null, message: "تعذر الاتصال بخادم المصادقة", errorCode: "AUTH_SERVER_UNAVAILABLE" },
      { status: 502 },
    );
  }

  const payload = await response.json().catch(() => null);
  const session = payload?.data;
  const roles: unknown = session?.user?.roles;
  if (!response.ok || !Array.isArray(roles)) {
    return NextResponse.json(
      payload ?? { success: false, data: null, message: "تعذر تسجيل الدخول", errorCode: "LOGIN_FAILED" },
      { status: response.status || 502 },
    );
  }

  if (!roles.some((role: unknown) => role === "admin" || role === "manager")) {
    if (typeof session.accessToken === "string") {
      await fetch(backendUrl("/auth/logout"), {
        method: "POST",
        headers: { authorization: `Bearer ${session.accessToken}` },
        cache: "no-store",
      }).catch(() => undefined);
    }
    return NextResponse.json(
      { success: false, data: null, message: "الحساب لا يملك صلاحية دخول لوحة الإدارة", errorCode: "FORBIDDEN" },
      { status: 403 },
    );
  }

  if (typeof session.accessToken !== "string" || typeof session.refreshToken !== "string") {
    return NextResponse.json(
      { success: false, data: null, message: "جلسة الدخول غير صالحة", errorCode: "INVALID_SESSION" },
      { status: 502 },
    );
  }

  await setAuthCookies(session.accessToken, session.refreshToken);
  return NextResponse.json({
    success: true,
    data: session.user,
    message: "تم تسجيل الدخول",
  });
}
