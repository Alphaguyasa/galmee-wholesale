"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Prints the page (the app's header, navigation and anything marked print:hidden stay off the paper). */
export function PagePrintButton({ label }: { label: string }) {
  return (
    <Button type="button" size="lg" className="h-11" onClick={() => window.print()}>
      <Printer aria-hidden="true" />
      {label}
    </Button>
  );
}
