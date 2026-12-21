import { CircleAlert, ShieldX } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isConfigured } from "@/lib/env";
import { safeCallbackUrl } from "@/lib/redirects";
import { signInWithGoogle } from "@/server/actions/auth";
import { getSessionUser } from "@/server/session";
import { PasswordLoginForm } from "@/components/password-login-form";

export const metadata: Metadata = { title: "Sign in" };

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.96 10.96 0 0 0 12 1 11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38z"
      />
    </svg>
  );
}

function SignInError({ code }: { code: string }) {
  if (code === "AccessDenied") {
    return (
      <Alert variant="destructive">
        <ShieldX aria-hidden />
        <AlertTitle>Access denied</AlertTitle>
        <AlertDescription>
          That Google account isn&apos;t allowed to use this Worklog.
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden />
      <AlertTitle>Sign-in didn&apos;t work</AlertTitle>
      <AlertDescription>Something went wrong. Please try again.</AlertDescription>
    </Alert>
  );
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { callbackUrl, error } = await searchParams;
  const configured = isConfigured("auth");

  if (await getSessionUser()) redirect(safeCallbackUrl(callbackUrl));

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <span
            aria-hidden
            className="bg-primary text-primary-foreground mx-auto mb-2 flex size-10 items-center justify-center rounded-xl text-lg font-semibold"
          >
            W
          </span>
          <CardTitle className="text-xl">Sign in to Worklog</CardTitle>
          <CardDescription>Your private daily work log.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {typeof error === "string" ? <SignInError code={error} /> : null}
          {configured ? (
            <>
              <PasswordLoginForm callbackUrl={safeCallbackUrl(callbackUrl)} />
              <div className="text-muted-foreground flex items-center gap-3 text-xs">
                <span className="bg-border h-px flex-1" />
                or
                <span className="bg-border h-px flex-1" />
              </div>
              <form action={signInWithGoogle}>
                <input type="hidden" name="callbackUrl" value={safeCallbackUrl(callbackUrl)} />
                <Button type="submit" variant="outline" size="lg" className="w-full">
                  <GoogleIcon />
                  Continue with Google
                </Button>
              </form>
            </>
          ) : (
            <Alert>
              <CircleAlert aria-hidden />
              <AlertTitle>Sign-in isn&apos;t set up yet</AlertTitle>
              <AlertDescription>
                Add AUTH_SECRET, AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET, and ALLOWED_EMAILS to .env,
                then restart the server.
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
