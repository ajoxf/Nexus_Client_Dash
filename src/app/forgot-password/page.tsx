import { AuthCard } from "@/components/ui";
import { ForgotForm } from "./form";

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Reset your password">
      <ForgotForm />
    </AuthCard>
  );
}
