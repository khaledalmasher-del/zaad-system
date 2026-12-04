import { authenticatedBackendRequest, jsonFromResponse } from "@/lib/backend-api";

export async function GET() {
  const response = await authenticatedBackendRequest("/business/restaurants");
  return jsonFromResponse(response);
}
