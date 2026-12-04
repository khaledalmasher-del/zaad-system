import { authenticatedBackendRequest, jsonFromResponse } from "@/lib/backend-api";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const qs = searchParams.toString();
  const response = await authenticatedBackendRequest(`/admin/complaints${qs ? `?${qs}` : ""}`);
  return jsonFromResponse(response);
}
