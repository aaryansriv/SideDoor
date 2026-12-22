import { clerkMiddleware } from "@clerk/nextjs/server";
import {
  NextResponse,
  type NextRequest,
  type NextFetchEvent,
} from "next/server";
const clerk = clerkMiddleware();
export default function proxy(req: NextRequest, event: NextFetchEvent) {
  if (
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
    process.env.CLERK_SECRET_KEY &&
    !(
      process.env.DEMO === "true" &&
      !process.env.VERCEL &&
      process.env.NODE_ENV === "development"
    )
  )
    return clerk(req, event);
  return NextResponse.next();
}
export const config = { matcher: ["/", "/api/state"] };
