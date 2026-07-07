import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { LogIn, LogOut, Loader2 } from "lucide-react";
import { SiGoogle } from "react-icons/si";

interface AuthUserResponse {
  authenticated: boolean;
  user: {
    id: string;
    username: string;
    email?: string | null;
    displayName?: string | null;
  } | null;
}

export function AuthControls() {
  const { data, isLoading } = useQuery<AuthUserResponse>({
    queryKey: ["/api/auth/user"],
    retry: false,
  });

  const { data: authConfig } = useQuery<{ googleEnabled: boolean }>({
    queryKey: ["/api/auth/config"],
    retry: false,
    staleTime: Infinity,
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Logout failed");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
    },
  });

  if (isLoading) {
    return (
      <Button variant="outline" size="sm" disabled data-testid="button-auth-loading">
        <Loader2 className="h-4 w-4 animate-spin" />
      </Button>
    );
  }

  if (data?.authenticated && data.user) {
    const name = data.user.displayName || data.user.username;
    return (
      <div className="flex items-center gap-2">
        <span
          className="text-sm text-muted-foreground max-w-[140px] truncate hidden md:inline"
          title={data.user.email || name}
          data-testid="text-logged-in-user"
        >
          {name}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => logoutMutation.mutate()}
          disabled={logoutMutation.isPending}
          data-testid="button-logout"
        >
          {logoutMutation.isPending ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <LogOut className="h-4 w-4 mr-2" />
          )}
          Log out
        </Button>
      </div>
    );
  }

  if (authConfig && !authConfig.googleEnabled) {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled
        title="Google login is not configured yet"
        data-testid="button-login-google-disabled"
      >
        <SiGoogle className="h-4 w-4 mr-2" />
        Google login unavailable
      </Button>
    );
  }

  return (
    <a href="/api/auth/google" data-testid="link-login-google">
      <Button variant="outline" size="sm" data-testid="button-login-google">
        <SiGoogle className="h-4 w-4 mr-2" />
        Sign in with Google
      </Button>
    </a>
  );
}
