import { auth } from "@clerk/nextjs/server";
import { headers } from "next/headers";
import { demo, local, owner } from "./db";
export async function allowed() {
  if (demo || local)
    return /^(localhost|127\.0\.0\.1):\d+$/.test(
      (await headers()).get("host") || "",
    );
  return (
    !!owner &&
    !!process.env.CLERK_SECRET_KEY &&
    !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
    (await auth()).userId === owner
  );
}
