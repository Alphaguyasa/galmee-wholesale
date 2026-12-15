"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Prints the load-out sheet (the app's header and navigation are hidden on paper). */
export function LoadoutPrintButton({ label }: { label: string }) {
  return (
    <Button type="button" size="lg" className="h-11" onClick={() => window.print()}>
      <Printer aria-hidden="true" />
      {label}
    </Button>
  );
}
