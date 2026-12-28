import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireAdmin } from "@/lib/supabase/requireAdmin";

const pageSize = 1000;

export async function GET(request: Request) {
  const access = await requireAdmin(request);
  if (access.response) {
    return access.response;
  }

  const client = createClient(access.url, access.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const users = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await client.auth.admin.listUsers({
      page,
      perPage: pageSize,
    });

    if (error) {
      return NextResponse.json(
        { error: "Could not load user accounts." },
        { status: 502 },
      );
    }

    users.push(...data.users);
    if (data.users.length < pageSize) {
      break;
    }
  }

  const profiles: Array<{
    id: string;
    display_name: string | null;
    role: string;
    created_at: string;
  }> = [];
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await client
      .from("profiles")
      .select("id, display_name, role, created_at")
      .order("created_at", { ascending: false })
      .range(start, start + pageSize - 1);

    if (error) {
      return NextResponse.json(
        { error: "Could not load staff profiles." },
        { status: 502 },
      );
    }

    profiles.push(...data);
    if (data.length < pageSize) {
      break;
    }
  }

  const authUsersById = new Map(users.map((user) => [user.id, user]));
  const staff = profiles.flatMap((profile) => {
    const user = authUsersById.get(profile.id);
    if (!user) {
      return [];
    }

    return [
      {
        id: profile.id,
        email: user.email ?? "",
        displayName: profile.display_name,
        role: profile.role,
        createdAt: profile.created_at,
      },
    ];
  });

  return NextResponse.json({ users: staff, currentUserId: access.userId });
}

export async function POST(request: Request) {
  const access = await requireAdmin(request);
  if (access.response) {
    return access.response;
  }

  const client = createClient(access.url, access.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Provide the new administrator's name and email." },
      { status: 400 },
    );
  }

  const displayName =
    typeof body === "object" && body !== null && "displayName" in body
      ? body.displayName
      : null;
  const email =
    typeof body === "object" && body !== null && "email" in body
      ? body.email
      : null;
  const password =
    typeof body === "object" && body !== null && "password" in body
      ? body.password
      : null;
  const confirmPassword =
    typeof body === "object" && body !== null && "confirmPassword" in body
      ? body.confirmPassword
      : null;

  if (
    typeof displayName !== "string" ||
    displayName.trim().length < 2 ||
    typeof email !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof password !== "string" ||
    password.length < 8 ||
    typeof confirmPassword !== "string" ||
    password !== confirmPassword
  ) {
    return NextResponse.json(
      {
        error:
          "Enter a valid name and email, and matching passwords of at least 8 characters.",
      },
      { status: 400 },
    );
  }

  const { data, error } = await client.auth.admin.createUser({
    email: email.trim().toLowerCase(),
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName.trim() },
  });
  if (error || !data.user) {
    return NextResponse.json(
      { error: error?.message ?? "Could not create the administrator account." },
      { status: 502 },
    );
  }

  const { data: profile, error: profileError } = await client
    .from("profiles")
    .update({ role: "admin" })
    .eq("id", data.user.id)
    .select("id")
    .maybeSingle();

  if (profileError || !profile) {
    const { error: cleanupError } = await client.auth.admin.deleteUser(
      data.user.id,
    );
    return NextResponse.json(
      {
        error: cleanupError
          ? "The account was created, but administrator access could not be assigned or safely rolled back. Contact the project owner."
          : "Administrator access could not be assigned; the incomplete account was removed.",
      },
      { status: 502 },
    );
  }

  return NextResponse.json({ created: true });
}

export async function DELETE(request: Request) {
  const access = await requireAdmin(request);
  if (access.response) {
    return access.response;
  }

  const client = createClient(access.url, access.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Provide the account ID to delete." },
      { status: 400 },
    );
  }

  const userId =
    typeof body === "object" && body !== null && "userId" in body
      ? body.userId
      : null;
  if (
    typeof userId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      userId,
    )
  ) {
    return NextResponse.json(
      { error: "Provide a valid account ID." },
      { status: 400 },
    );
  }

  if (userId === access.userId) {
    return NextResponse.json(
      { error: "You cannot delete your own account here." },
      { status: 400 },
    );
  }

  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) {
    return NextResponse.json(
      { error: "Could not verify the account before deletion." },
      { status: 502 },
    );
  }

  if (profile?.role !== "staff" && profile?.role !== "admin") {
    return NextResponse.json(
      { error: "That account was not found." },
      { status: 404 },
    );
  }

  if (profile.role === "admin") {
    const { count, error: countError } = await client
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin");

    if (countError) {
      return NextResponse.json(
        { error: "Could not verify the number of administrator accounts." },
        { status: 502 },
      );
    }
    if (count !== null && count <= 1) {
      return NextResponse.json(
        { error: "The last administrator account cannot be deleted." },
        { status: 409 },
      );
    }
  }

  const { error: deleteError } =
    await client.auth.admin.deleteUser(userId);
  if (deleteError) {
    return NextResponse.json(
      { error: "Could not delete the account." },
      { status: 502 },
    );
  }

  return NextResponse.json({ deleted: true });
}
