import { SignIn } from "@clerk/clerk-react";

export default function Login() {
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center bg-background p-4 gap-6"
      data-testid="page-login"
    >
      <div className="text-center space-y-1">
        <h1 className="text-2xl font-bold" data-testid="text-login-title">
          Zhi Fiction Converter
        </h1>
        <p className="text-sm text-muted-foreground" data-testid="text-login-subtitle">
          Sign in to continue
        </p>
      </div>
      <SignIn routing="hash" />
    </div>
  );
}
