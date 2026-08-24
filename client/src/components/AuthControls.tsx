import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { ShieldCheck } from "lucide-react";

export function AuthControls() {
  return (
    <Link href="/administrative">
      <Button
        size="sm"
        className="bg-gradient-to-r from-slate-700 to-slate-900 hover:from-slate-800 hover:to-black text-white"
        data-testid="button-administrative"
      >
        <ShieldCheck className="h-4 w-4 mr-2" />
        Administrative
      </Button>
    </Link>
  );
}
