import { authenticatedBackendRequest, jsonFromResponse } from "@/lib/backend-api";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const qs = searchParams.toString();
  const response = await authenticatedBackendRequest(`/finance/settlements${qs ? `?${qs}` : ""}`);
  return jsonFromResponse(response);
}

export async function POST(request: Request) {
  const body = await request.json();
  const response = await authenticatedBackendRequest("/finance/settlements", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return jsonFromResponse(response);
}
