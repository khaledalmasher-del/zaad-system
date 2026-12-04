import { authenticatedBackendRequest, jsonFromResponse } from "@/lib/backend-api";

export async function GET() {
  const response = await authenticatedBackendRequest("/finance/reports/captains/cod-custody");
  return jsonFromResponse(response);
}
