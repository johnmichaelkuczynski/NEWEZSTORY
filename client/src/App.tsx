import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/ThemeProvider";
import Home from "@/pages/Home";
import FictionToNonfiction from "@/pages/FictionToNonfiction";
import BookGenerator from "@/pages/BookGenerator";
import Workspace from "@/pages/Workspace";
import Diagnostic from "@/pages/Diagnostic";
import Login from "@/pages/Login";
import NotFound from "@/pages/not-found";
import { useAuth } from "@/hooks/useAuth";
import { useAuth as useClerkAuth } from "@clerk/clerk-react";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/fiction-to-nonfiction" component={FictionToNonfiction} />
      <Route path="/book" component={BookGenerator} />
      <Route path="/workspace" component={Workspace} />
      <Route path="/diagnostic" component={Diagnostic} />
      <Route component={NotFound} />
    </Switch>
  );
}

function Spinner() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

function Gate() {
  const { isLoaded, isSignedIn, getToken } = useClerkAuth();
  const { isAuthenticated, isLoading } = useAuth();
  const [bridging, setBridging] = useState(false);

  // Once signed in with Clerk, exchange the Clerk token for an app session
  // so the existing session-based API gate unlocks.
  useEffect(() => {
    if (isLoaded && isSignedIn && !isAuthenticated && !bridging) {
      setBridging(true);
      (async () => {
        try {
          const token = await getToken();
          await fetch("/api/auth/clerk", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            credentials: "include",
          });
          await queryClient.invalidateQueries({ queryKey: ["/api/user"] });
        } finally {
          setBridging(false);
        }
      })();
    }
  }, [isLoaded, isSignedIn, isAuthenticated, bridging, getToken]);

  if (!isLoaded || isLoading || bridging) return <Spinner />;
  if (!isSignedIn) return <Login />;
  if (!isAuthenticated) return <Spinner />;

  return <Router />;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <Toaster />
          <Gate />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
