import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { LogIn } from "lucide-react";
import { SiReplit } from "react-icons/si";

export default function Login() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center space-y-2">
          <CardTitle className="text-2xl" data-testid="text-login-title">
            Zhi Fiction Converter
          </CardTitle>
          <CardDescription data-testid="text-login-subtitle">
            Sign in with your Replit account to continue
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button
            className="w-full"
            onClick={() => {
              window.location.href = "/api/login";
            }}
            data-testid="button-replit-login"
          >
            <SiReplit className="mr-2 h-4 w-4" />
            Log in with Replit
          </Button>
          <p className="text-xs text-center text-muted-foreground">
            <LogIn className="inline h-3 w-3 mr-1" />
            You can sign in to Replit with Google, GitHub, X, Apple, or email.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
