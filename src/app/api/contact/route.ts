import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireAdmin } from "@/lib/supabase/requireAdmin";

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    return NextResponse.json(
      { error: "Contact message delivery is not configured." },
      { status: 500 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Enter your name, email, and message." },
      { status: 400 },
    );
  }

  const name =
    typeof body === "object" && body !== null && "name" in body
      ? body.name
      : null;
  const email =
    typeof body === "object" && body !== null && "email" in body
      ? body.email
      : null;
  const message =
    typeof body === "object" && body !== null && "message" in body
      ? body.message
      : null;

  if (
    typeof name !== "string" ||
    name.trim().length < 2 ||
    name.trim().length > 100 ||
    typeof email !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    email.trim().length > 254 ||
    typeof message !== "string" ||
    message.trim().length < 10 ||
    message.trim().length > 5000
  ) {
    return NextResponse.json(
      { error: "Enter a valid name, email, and message of at least 10 characters." },
      { status: 400 },
    );
  }

  const client = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.from("contact_messages").insert({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    message: message.trim(),
  });

  if (error) {
    return NextResponse.json(
      { error: "Could not send your message. Please try again." },
      { status: 502 },
    );
  }

  return NextResponse.json({ sent: true });
}

export async function GET(request: Request) {
  const access = await requireAdmin(request);
  if (access.response) {
    return access.response;
  }

  const client = createClient(access.url, access.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await client
    .from("contact_messages")
    .select("id, name, email, message, created_at, read_at")
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    return NextResponse.json(
      { error: "Could not load contact messages." },
      { status: 502 },
    );
  }

  return NextResponse.json({ messages: data ?? [] });
}
