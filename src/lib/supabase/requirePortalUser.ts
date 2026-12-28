import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

type PortalAccess =
  | {
      userId: string;
      url: string;
      serviceRoleKey: string;
      role: "admin" | "staff";
      response?: never;
    }
  | {
      response: NextResponse;
      userId?: never;
      url?: never;
      serviceRoleKey?: never;
      role?: never;
    };

export async function requirePortalUser(
  request: Request,
): Promise<PortalAccess> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceRoleKey) {
    return {
      response: NextResponse.json(
        {
          error:
            "Portal APIs are not configured. Set the Supabase URL, anon key, and server-only service role key.",
        },
        { status: 500 },
      ),
    };
  }

  const authorization = request.headers.get("authorization") ?? "";
  const bearerToken = /^Bearer\s+(.+)$/i.exec(authorization)?.[1];
  if (!bearerToken) {
    return {
      response: NextResponse.json(
        { error: "Sign in to continue." },
        { status: 401 },
      ),
    };
  }

  const verifier = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const {
    data: { user },
    error: authError,
  } = await verifier.auth.getUser(bearerToken);

  if (authError || !user) {
    return {
      response: NextResponse.json(
        { error: "Your session is invalid or has expired. Sign in again." },
        { status: 401 },
      ),
    };
  }

  const adminClient = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    return {
      response: NextResponse.json(
        { error: "Could not verify portal access." },
        { status: 500 },
      ),
    };
  }

  if (profile?.role !== "admin" && profile?.role !== "staff") {
    return {
      response: NextResponse.json(
        { error: "A staff or administrator account is required." },
        { status: 403 },
      ),
    };
  }

  return { url, serviceRoleKey, userId: user.id, role: profile.role };
}
