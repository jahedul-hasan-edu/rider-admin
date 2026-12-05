import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/domain/page-header";
import { RangeFilter } from "@/components/domain/range-filter";
import { TabLinks } from "@/components/domain/tab-links";
import { Button } from "@/components/ui/button";
import { resolveRange, uuidOrUndefined } from "@/lib/date-range";
import { requirePagePermission } from "@/server/auth/context";
import { ANALYTICS_PAGES, getDrivers, getEconomics, getFilterRefs, getFinance, getFunnel, getPassengers, type AnalyticsPage } from "@/server/queries/insight";
import { DriversView, EconomicsView, FinanceView, FunnelView, PassengersView } from "./analytics-client";

export const metadata: Metadata = { title: "Analytics" };

export default async function AnalyticsPage({ searchParams }: PageProps<"/analytics">) {
  const [ctx, params, t] = await Promise.all([requirePagePermission("analytics.view"), searchParams, getTranslations("analytics")]);
  const page: AnalyticsPage = ANALYTICS_PAGES.find((p) => p === params.page) ?? "funnel";
  const range = resolveRange(params);
  const zone = uuidOrUndefined(params.zone);
  const category = uuidOrUndefined(params.category);
  const filters = { ...range, zone, category };
  const refs = await getFilterRefs(ctx);

  const href = (p: AnalyticsPage) => {
    const sp = new URLSearchParams();
    if (p !== "funnel") sp.set("page", p);
    for (const key of ["range", "from", "to", "zone", "category"] as const) {
      const v = params[key];
      if (typeof v === "string" && v) sp.set(key, v);
    }
    const s = sp.toString();
    return s ? `/analytics?${s}` : "/analytics";
  };

  let view: React.ReactNode;
  if (page === "funnel") view = <FunnelView data={await getFunnel(ctx, filters)} />;
  else if (page === "economics") view = <EconomicsView data={await getEconomics(ctx, filters)} />;
  else if (page === "drivers") view = <DriversView data={await getDrivers(ctx, filters)} />;
  else if (page === "passengers") view = <PassengersView data={await getPassengers(ctx, filters)} />;
  else view = <FinanceView data={await getFinance(ctx, filters)} />;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          ctx.permissions.has("analytics.export") ? (
            <Button variant="outline" asChild>
              <Link href={`/exports?from=${range.from}&to=${range.to}`}>
                <Download className="size-4" />
                {t("export")}
              </Link>
            </Button>
          ) : null
        }
      />
      <TabLinks
        active={page}
        tabs={ANALYTICS_PAGES.map((p) => ({ key: p, label: t(`tab_${p}`), href: href(p) }))}
      />
      <RangeFilter preset={range.preset} from={range.from} to={range.to} zone={zone} category={category} zones={refs.zones} categories={refs.categories} />
      {view}
    </>
  );
}
