export const EMC_SHOPPING_MART_ID = "emc-shopping-mart";

export function getBusinessLandingPath(businessId: string | null) {
  if (businessId === EMC_SHOPPING_MART_ID) {
    return "/emc-shopping-mart/overview";
  }
  return null;
}

export function getBusinessLoginPath(
  role: "admin" | "staff",
  businessId: string | null,
) {
  const search = businessId
    ? `?business=${encodeURIComponent(businessId)}`
    : "";
  return `/${role}/login${search}`;
}
