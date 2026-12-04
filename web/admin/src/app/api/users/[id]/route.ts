import { authenticatedBackendRequest, jsonFromResponse } from "@/lib/backend-api";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const response = await authenticatedBackendRequest(`/users/${id}`);
  return jsonFromResponse(response);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = await request.json();
  const response = await authenticatedBackendRequest(`/users/${id}/status`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return jsonFromResponse(response);
}
