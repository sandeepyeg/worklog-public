"use server";

import { safeCallbackUrl } from "@/lib/redirects";
import { signIn, signOut } from "@/server/auth";

export async function signInWithGoogle(formData: FormData) {
  await signIn("google", { redirectTo: safeCallbackUrl(formData.get("callbackUrl")) });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}
