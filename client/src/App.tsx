import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/ThemeProvider";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { SiGoogle } from "react-icons/si";
import Home from "@/pages/Home";
import FictionToNonfiction from "@/pages/FictionToNonfiction";
import BookGenerator from "@/pages/BookGenerator";
import Workspace from "@/pages/Workspace";
import Diagnostic from "@/pages/Diagnostic";
import Administrative from "@/pages/Administrative";
import NotFound from "@/pages/not-found";

interface AuthUserResponse {
  authenticated: boolean;
  user: {
    id: string;
    username: string;
    email?: string | null;
    displayName?: string | null;
  } | null;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/fiction-to-nonfiction" component={FictionToNonfiction} />
      <Route path="/book" component={BookGenerator} />
      <Route path="/workspace" component={Workspace} />
      <Route path="/diagnostic" component={Diagnostic} />
      <Route path="/administrative" component={Administrative} />
      <Route component={NotFound} />
    </Switch>
  );
}

function LoginGate() {
  const { data: authConfig } = useQuery<{ googleEnabled: boolean }>({
    queryKey: ["/api/auth/config"],
    retry: false,
    staleTime: Infinity,
  });

  const googleEnabled = authConfig?.googleEnabled !== false;

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div
        className="w-full max-w-md rounded-xl border border-border bg-card p-8 text-center shadow-sm"
        data-testid="card-login-gate"
      >
        <h1 className="text-2xl font-semibold text-foreground" data-testid="text-login-title">
          Zhi Fiction Converter
        </h1>
        <p className="mt-3 text-sm text-muted-foreground" data-testid="text-login-subtitle">
          Sign in with your Google account to use the app. Your books, projects,
          and chats are private to your account.
        </p>

        <div className="mt-6">
          {googleEnabled ? (
            <a href="/api/auth/google" data-testid="link-login-google">
              <Button className="w-full" size="lg" data-testid="button-login-google">
                <SiGoogle className="h-4 w-4 mr-2" />
                Sign in with Google
              </Button>
            </a>
          ) : (
            <Button
              className="w-full"
              size="lg"
              disabled
              title="Google login is not configured yet"
              data-testid="button-login-google-disabled"
            >
              <SiGoogle className="h-4 w-4 mr-2" />
              Google login unavailable
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function AuthGate() {
  const { data, isLoading } = useQuery<AuthUserResponse>({
    queryKey: ["/api/auth/user"],
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" data-testid="loader-auth" />
      </div>
    );
  }

  if (!data?.authenticated || !data.user) {
    return <LoginGate />;
  }

  return <Router />;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <Toaster />
          <AuthGate />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
