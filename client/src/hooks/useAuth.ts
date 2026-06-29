import { useQuery } from "@tanstack/react-query";

interface AuthUser {
  id: string;
  username: string;
  email?: string | null;
  openaiCredits?: number;
  anthropicCredits?: number;
  perplexityCredits?: number;
  deepseekCredits?: number;
}

export function useAuth() {
  const { data, isLoading } = useQuery<{ user: AuthUser | null }>({
    queryKey: ["/api/user"],
    retry: false,
  });

  return {
    user: data?.user ?? null,
    isLoading,
    isAuthenticated: !!data?.user,
  };
}
