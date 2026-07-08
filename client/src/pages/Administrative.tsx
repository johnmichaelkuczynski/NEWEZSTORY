import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ArrowLeft, Loader2, ShieldAlert, Users } from "lucide-react";

interface SeriesPoint {
  label: string;
  count: number;
}

interface VisitsResponse {
  stats: {
    allTime: number;
    last24Hours: number;
    lastWeek: number;
    lastMonth: number;
    lastYear: number;
  };
  series: {
    last24Hours: SeriesPoint[];
    lastWeek: SeriesPoint[];
    lastMonth: SeriesPoint[];
    lastYear: SeriesPoint[];
    allTime: SeriesPoint[];
  };
  visits: { id: string; email: string | null; visitedAt: string }[];
}

const PERIODS = [
  { key: "last24Hours", statLabel: "Last 24 Hours", tabLabel: "Day" },
  { key: "lastWeek", statLabel: "Last 7 Days", tabLabel: "Week" },
  { key: "lastMonth", statLabel: "Last 30 Days", tabLabel: "Month" },
  { key: "lastYear", statLabel: "Last Year", tabLabel: "Year" },
  { key: "allTime", statLabel: "All Time", tabLabel: "All Time" },
] as const;

type PeriodKey = (typeof PERIODS)[number]["key"];

function formatDateTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function LoginChart({ data, kind }: { data: SeriesPoint[]; kind: "area" | "bar" }) {
  if (kind === "bar") {
    return (
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            interval="preserveStartEnd"
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
          />
          <RechartsTooltip
            contentStyle={{
              background: "hsl(var(--popover))",
              border: "1px solid hsl(var(--border))",
              borderRadius: 8,
              color: "hsl(var(--popover-foreground))",
              fontSize: 12,
            }}
            cursor={{ fill: "hsl(var(--muted))" }}
          />
          <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} name="Logins" />
        </BarChart>
      </ResponsiveContainer>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={300}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 8 }}>
        <defs>
          <linearGradient id="loginFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.4} />
            <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
          interval="preserveStartEnd"
        />
        <YAxis
          allowDecimals={false}
          tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
        />
        <RechartsTooltip
          contentStyle={{
            background: "hsl(var(--popover))",
            border: "1px solid hsl(var(--border))",
            borderRadius: 8,
            color: "hsl(var(--popover-foreground))",
            fontSize: 12,
          }}
          cursor={{ stroke: "hsl(var(--border))" }}
        />
        <Area
          type="monotone"
          dataKey="count"
          stroke="hsl(var(--primary))"
          strokeWidth={2}
          fill="url(#loginFill)"
          name="Logins"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export default function Administrative() {
  const { data, isLoading, error } = useQuery<VisitsResponse>({
    queryKey: ["/api/admin/visits"],
    retry: false,
  });

  const notAuthorized =
    error instanceof Error && /403|not authorized/i.test(error.message);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Users className="h-7 w-7 text-primary" />
              <div>
                <h1 className="text-2xl font-bold" data-testid="text-admin-title">
                  Administrative
                </h1>
                <p className="text-sm text-muted-foreground">
                  Google sign-in activity &amp; analytics
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Link href="/">
                <Button variant="outline" size="sm" data-testid="button-back-home">
                  <ArrowLeft className="h-4 w-4 mr-2" />
                  Back to App
                </Button>
              </Link>
              <ThemeToggle />
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-6 py-8">
        {isLoading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" data-testid="loader-admin" />
          </div>
        ) : notAuthorized ? (
          <div className="flex flex-col items-center justify-center py-24 text-center" data-testid="text-not-authorized">
            <ShieldAlert className="h-10 w-10 text-destructive mb-4" />
            <h2 className="text-lg font-semibold">Not authorized</h2>
            <p className="text-sm text-muted-foreground mt-1">
              This page is restricted to the site owner.
            </p>
          </div>
        ) : error || !data ? (
          <div className="flex flex-col items-center justify-center py-24 text-center" data-testid="text-admin-error">
            <ShieldAlert className="h-10 w-10 text-destructive mb-4" />
            <h2 className="text-lg font-semibold">Couldn't load analytics</h2>
            <p className="text-sm text-muted-foreground mt-1">Please try again shortly.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-8">
            {/* Stat cards */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {PERIODS.map((p) => (
                <Card key={p.key} data-testid={`card-stat-${p.key}`}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                      {p.statLabel}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div
                      className="text-3xl font-bold tabular-nums"
                      data-testid={`text-stat-${p.key}`}
                    >
                      {data.stats[p.key as keyof VisitsResponse["stats"]].toLocaleString()}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">Google logins</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            {/* Charts */}
            <Card>
              <CardHeader>
                <CardTitle>Logins over time</CardTitle>
              </CardHeader>
              <CardContent>
                <Tabs defaultValue="lastWeek">
                  <TabsList className="mb-4">
                    {PERIODS.map((p) => (
                      <TabsTrigger
                        key={p.key}
                        value={p.key}
                        data-testid={`tab-${p.key}`}
                      >
                        {p.tabLabel}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  {PERIODS.map((p) => (
                    <TabsContent key={p.key} value={p.key}>
                      <LoginChart
                        data={data.series[p.key as PeriodKey]}
                        kind={p.key === "last24Hours" || p.key === "lastWeek" ? "bar" : "area"}
                      />
                    </TabsContent>
                  ))}
                </Tabs>
              </CardContent>
            </Card>

            {/* Login log */}
            <Card>
              <CardHeader>
                <CardTitle>
                  Recent sign-ins{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    ({data.visits.length})
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {data.visits.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-8 text-center">
                    No sign-ins recorded yet.
                  </p>
                ) : (
                  <div className="max-h-[480px] overflow-auto rounded-md border border-border">
                    <Table>
                      <TableHeader className="sticky top-0 bg-card">
                        <TableRow>
                          <TableHead>Gmail account</TableHead>
                          <TableHead className="text-right">Signed in</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.visits.map((v) => (
                          <TableRow key={v.id} data-testid={`row-visit-${v.id}`}>
                            <TableCell className="font-medium" data-testid={`text-visit-email-${v.id}`}>
                              {v.email || "(unknown)"}
                            </TableCell>
                            <TableCell
                              className="text-right text-muted-foreground tabular-nums"
                              data-testid={`text-visit-time-${v.id}`}
                            >
                              {formatDateTime(v.visitedAt)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}
