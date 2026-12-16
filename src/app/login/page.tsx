import { AuthCard } from "@/components/ui";
import { LoginForm } from "./login-form";

const NOTICES: Record<string, string> = {
  "no-access": "This login does not have access. Please contact Nordstar.",
  link: "That link is invalid or has expired. Please ask for a new one.",
  "signed-out": "You have been signed out.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  return (
    <AuthCard title="Sign in">
      <LoginForm notice={m ? NOTICES[m] : undefined} />
    </AuthCard>
  );
}
