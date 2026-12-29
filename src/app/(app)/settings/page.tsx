import { redirect } from "next/navigation";
import { getBillingOverview, listSocialAccounts } from "./actions";
import { BillingView } from "./billing-view";
import { SocialAccountsView } from "./social-accounts-view";

export const instant = false;

export default async function SettingsPage() {
  const [overview, socialAccounts] = await Promise.all([getBillingOverview(), listSocialAccounts()]);
  if (!overview) redirect("/login");

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Plan, uso real y créditos de IA — sin cobro real activado todavía.</p>
      </div>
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
