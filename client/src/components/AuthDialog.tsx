import { useQuery } from "@tanstack/react-query";
import { useClerk } from "@clerk/clerk-react";
import { Button } from "@/components/ui/button";
import { LogOut, User } from "lucide-react";

export function AuthDialog() {
  const { signOut } = useClerk();
  const { data: userData } = useQuery<{
    user: { id: string; username: string; email?: string } | null;
  }>({
    queryKey: ["/api/user"],
    refetchOnWindowFocus: true,
  });

  const user = userData?.user;

  if (!user) return null;

  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <User className="h-4 w-4" />
        <span data-testid="text-username">{user.username}</span>
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={async () => {
          try {
            await fetch("/api/logout", { credentials: "include" });
          } catch {
            // ignore — we still clear the Clerk session below
          }
          await signOut();
          window.location.href = "/";
        }}
        data-testid="button-logout"
      >
        <LogOut className="h-4 w-4 mr-2" />
        Logout
      </Button>
    </div>
  );
}
