import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";

export function PublicVisitorCount() {
  const { data } = useQuery<{ count: number }>({
    queryKey: ["/api/visitors/count"],
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });

  if (typeof data?.count !== "number") return null;

  return (
    <span
      className="inline-flex items-center justify-center gap-1.5"
      aria-label={`${data.count.toLocaleString()} unique visitors`}
      data-testid="text-public-visitor-count"
    >
      <Users className="h-4 w-4" aria-hidden="true" />
      {data.count.toLocaleString()} unique visitors
    </span>
  );
}