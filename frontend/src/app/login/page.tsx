import type { Metadata } from "next";
import { LoginView } from "@/components/auth/LoginView";

export const metadata: Metadata = {
  title: "Sign In — AgriPulse",
  description: "JWT authentication and demo RBAC role switcher",
};

export default function LoginPage() {
  return <LoginView />;
}
