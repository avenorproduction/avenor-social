import { redirect } from "next/navigation";
import { getBillingOverview, listSocialAccounts } from "./actions";
import { BillingView } from "./billing-view";
import { SocialAccountsView } from "./social-accounts-view";

export const instant = false;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ meta_connected?: string; meta_error?: string }> }) {
  const [overview, socialAccounts, params] = await Promise.all([getBillingOverview(), listSocialAccounts(), searchParams]);
  if (!overview) redirect("/login");

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Plan, uso real y créditos de IA — sin cobro real activado todavía.</p>
      </div>
      {params.meta_connected ? (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-600 dark:text-emerald-400">
          Se conectó {params.meta_connected} cuenta(s) de Instagram Business real(es).
        </div>
      ) : null}
      {params.meta_error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">No se pudo conectar: {params.meta_error}</div>
      ) : null}
      <SocialAccountsView accounts={socialAccounts} />
      <BillingView
        currentPlan={overview.currentPlan}
        billingStatus={overview.billingStatus}
        subscription={overview.subscription}
        allPlans={overview.allPlans}
        usage={overview.usage}
        creditBalance={overview.creditBalance}
        recentTransactions={overview.recentTransactions}
      />
    </div>
  );
}
