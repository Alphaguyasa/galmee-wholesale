import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatBirr } from "@/lib/money";
import { getSupplier, type SupplierDTO } from "@/server/dal/suppliers";
import { uuidParam } from "@/server/validation";

/** The supplier of a page's address, or "not found" (staff, another business, or no supplier book on this database). */
export async function supplierOr404(id: string): Promise<SupplierDTO> {
  const supplier = uuidParam.safeParse(id).success ? await getSupplier(id) : null;
  return supplier ?? notFound();
}

/** The frame of the screens under one supplier. */
export function SupplierScreen({ supplier, title, locale, children }: { supplier: SupplierDTO; title: string; locale: AppLocale; children: ReactNode }) {
  return (
    <section className="grid max-w-md gap-4 p-4 md:p-0">
      <Link href={`/suppliers/${supplier.id}`} className="inline-flex min-h-12 w-fit items-center break-words text-primary underline underline-offset-4">
        {supplier.name}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.375rem] font-bold">{title}</h1>
        <p className="money">{formatBirr(supplier.balance, locale)}</p>
      </div>
      {children}
    </section>
  );
}
