import { cookies } from "next/headers";

const ACCESS_COOKIE = "zaad_access";
const REFRESH_COOKIE = "zaad_refresh";
const ACCESS_MAX_AGE = 15 * 60;
const REFRESH_MAX_AGE = 30 * 24 * 60 * 60;

export function backendUrl(path: string) {
  const baseUrl =
    process.env.ZAAD_API_BASE_URL ??
    process.env.NEXT_PUBLIC_API_BASE_URL ??
    "http://127.0.0.1:3000/api/v1";
  return `${baseUrl.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge,
  };
}

export async function setAuthCookies(accessToken: string, refreshToken: string) {
  const cookieStore = await cookies();
  cookieStore.set(ACCESS_COOKIE, accessToken, cookieOptions(ACCESS_MAX_AGE));
  cookieStore.set(REFRESH_COOKIE, refreshToken, cookieOptions(REFRESH_MAX_AGE));
}

export async function clearAuthCookies() {
  const cookieStore = await cookies();
  cookieStore.delete(ACCESS_COOKIE);
  cookieStore.delete(REFRESH_COOKIE);
}

export async function authenticatedBackendRequest(
  path: string,
  init: RequestInit = {},
) {
  const cookieStore = await cookies();
  let accessToken = cookieStore.get(ACCESS_COOKIE)?.value;
  const refreshToken = cookieStore.get(REFRESH_COOKIE)?.value;

  const send = (token?: string) =>
    fetch(backendUrl(path), {
      ...init,
      cache: "no-store",
      headers: {
        ...init.headers,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });

  let response = await send(accessToken);
  if (response.status !== 401 || !refreshToken) return response;

  const refreshResponse = await fetch(backendUrl("/auth/refresh"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ refreshToken }),
    cache: "no-store",
  });
  if (!refreshResponse.ok) {
    await clearAuthCookies();
    return response;
  }

  const refreshed = (await refreshResponse.json()) as {
    data?: { accessToken?: string; refreshToken?: string };
  };
  accessToken = refreshed.data?.accessToken;
  const nextRefreshToken = refreshed.data?.refreshToken;
  if (!accessToken || !nextRefreshToken) {
    await clearAuthCookies();
    return response;
  }

  await setAuthCookies(accessToken, nextRefreshToken);
  response = await send(accessToken);
  return response;
}

export async function jsonFromResponse(response: Response) {
  const body = await response.json().catch(() => ({
    success: false,
    data: null,
    message: "تعذر قراءة استجابة الخادم",
    errorCode: "INVALID_BACKEND_RESPONSE",
  }));
  return Response.json(body, { status: response.status });
}
