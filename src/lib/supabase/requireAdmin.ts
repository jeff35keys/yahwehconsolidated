import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/supabase/requirePortalUser";

type AdminAccess =
  | {
      userId: string;
      url: string;
      serviceRoleKey: string;
      response?: never;
    }
  | {
      response: NextResponse;
      userId?: never;
      url?: never;
      serviceRoleKey?: never;
    };

export async function requireAdmin(request: Request): Promise<AdminAccess> {
  const access = await requirePortalUser(request);
  if (access.response) {
    return { response: access.response };
  }

  if (access.role !== "admin") {
    return {
      response: NextResponse.json(
        { error: "Administrator access is required." },
        { status: 403 },
      ),
    };
  }

  return {
    url: access.url,
    serviceRoleKey: access.serviceRoleKey,
    userId: access.userId,
  };
}
