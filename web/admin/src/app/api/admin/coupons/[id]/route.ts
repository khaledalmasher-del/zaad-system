import { authenticatedBackendRequest, jsonFromResponse } from "@/lib/backend-api";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = await request.json();
  const response = await authenticatedBackendRequest(`/admin/coupons/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return jsonFromResponse(response);
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const response = await authenticatedBackendRequest(`/admin/coupons/${id}`, {
    method: "DELETE",
  });
  return jsonFromResponse(response);
}
