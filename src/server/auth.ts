import "server-only";

import { DrizzleAdapter } from "@auth/drizzle-adapter";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

import { getDb } from "@/db/client";
import { accounts, sessions, users, verificationTokens } from "@/db/schema";
import { env } from "@/lib/env";

const SESSION_MAX_AGE = 60 * 60 * 8; // expire after eight hours of inactivity
const SESSION_UPDATE_AGE = 60 * 60; // extend at most once an hour

/** True if the email is on the ALLOWED_EMAILS list (case-insensitive). */
export function isAllowedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return env.auth().ALLOWED_EMAILS.includes(email.trim().toLowerCase());
}

// Config is built lazily (per request) so the app runs before auth is configured.
export const { handlers, auth, signIn, signOut } = NextAuth(() => {
  const config = env.auth();

  return {
    secret: config.AUTH_SECRET,
    trustHost: config.AUTH_TRUST_HOST,
    adapter: DrizzleAdapter(getDb(), {
      usersTable: users,
      accountsTable: accounts,
      sessionsTable: sessions,
      verificationTokensTable: verificationTokens,
    }),
    providers: [
      Google({
        clientId: config.AUTH_GOOGLE_ID,
        clientSecret: config.AUTH_GOOGLE_SECRET,
      }),
    ],
    session: {
      strategy: "database",
      maxAge: SESSION_MAX_AGE,
      updateAge: SESSION_UPDATE_AGE,
    },
    pages: {
      signIn: "/login",
      error: "/login",
    },
    callbacks: {
      // Runs before any user row is created, so denied accounts leave no trace.
      signIn({ account, profile }) {
        return (
          account?.provider === "google" &&
          profile?.email_verified === true &&
          isAllowedEmail(profile.email)
        );
      },
      session({ session, user }) {
        session.user.id = user.id;
        return session;
      },
    },
  };
});
