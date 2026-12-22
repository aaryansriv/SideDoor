import { allowed } from "../lib/auth";
import { read, demo } from "../lib/db";
import { ClerkProvider, SignInButton } from "@clerk/nextjs";
import Workspace from "./workspace";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  if (!(await allowed()))
    return (
      <main>
        <h1>SideDoor</h1>
        {!demo &&
        process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
        process.env.CLERK_SECRET_KEY ? (
          <ClerkProvider>
            <p>Private workspace · Owner access required</p>
            <SignInButton mode="modal" />
          </ClerkProvider>
        ) : (
          <p>Configure owner access or start the local demo. See README.</p>
        )}
      </main>
    );
  return (
    <Workspace
      route={new URLSearchParams(await searchParams).toString()}
      initial={await read()}
    />
  );
}
