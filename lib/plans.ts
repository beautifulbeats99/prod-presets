export type BillingInterval = "monthly" | "yearly";

export type CheckoutPlan =
  | "beginner_monthly"
  | "beginner_yearly"
  | "pro_monthly"
  | "pro_yearly"
  | "trial";

export type LegacySubscriptionPlan = "monthly" | "annual";

export type ProfileSubscriptionPlan = CheckoutPlan | LegacySubscriptionPlan;

export interface CheckoutPlanMeta {
  plan: CheckoutPlan;
  tier: "beginner" | "pro";
  interval: BillingInterval;
  isTrial: boolean;
  label: string;
  contentName: string;
  priceUsd: number;
  creditsPerMonth: number;
  initialCredits: number;
}

export const CHECKOUT_PLAN_META: Record<CheckoutPlan, CheckoutPlanMeta> = {
  beginner_monthly: {
    plan: "beginner_monthly",
    tier: "beginner",
    interval: "monthly",
    isTrial: false,
    label: "Beginner Monthly",
    contentName: "Virtual Presets Beginner Monthly",
    priceUsd: 9.99,
    creditsPerMonth: 60,
    initialCredits: 60,
  },
  beginner_yearly: {
    plan: "beginner_yearly",
    tier: "beginner",
    interval: "yearly",
    isTrial: false,
    label: "Beginner Yearly",
    contentName: "Virtual Presets Beginner Yearly",
    priceUsd: 99.9,
    creditsPerMonth: 60,
    initialCredits: 60,
  },
  pro_monthly: {
    plan: "pro_monthly",
    tier: "pro",
    interval: "monthly",
    isTrial: false,
    label: "Pro Monthly",
    contentName: "Virtual Presets Pro Monthly",
    priceUsd: 14.99,
    creditsPerMonth: 120,
    initialCredits: 120,
  },
  pro_yearly: {
    plan: "pro_yearly",
    tier: "pro",
    interval: "yearly",
    isTrial: false,
    label: "Pro Yearly",
    contentName: "Virtual Presets Pro Yearly",
    priceUsd: 149.9,
    creditsPerMonth: 120,
    initialCredits: 120,
  },
  trial: {
    plan: "trial",
    tier: "beginner",
    interval: "monthly",
    isTrial: true,
    label: "$1 7-Day Trial",
    contentName: "Virtual Presets $1 7-Day Trial",
    priceUsd: 1.0,
    creditsPerMonth: 60,
    initialCredits: 10,
  },
};

export function normalizeCheckoutPlan(raw?: string | null): CheckoutPlan | null {
  switch (raw) {
    case "beginner_monthly":
    case "beginner_yearly":
    case "pro_monthly":
    case "pro_yearly":
    case "trial":
      return raw;
    case "monthly":
      return "beginner_monthly";
    case "annual":
      return "beginner_yearly";
    default:
      return null;
  }
}

export function isProfileSubscriptionPlan(
  raw: unknown
): raw is ProfileSubscriptionPlan {
  return (
    raw === "beginner_monthly" ||
    raw === "beginner_yearly" ||
    raw === "pro_monthly" ||
    raw === "pro_yearly" ||
    raw === "trial" ||
    raw === "monthly" ||
    raw === "annual"
  );
}

export function formatSubscriptionPlanLabel(
  plan: ProfileSubscriptionPlan | null,
  status?: string | null
): string {
  if (status === "trialing") {
    return "7-Day Trial (Beginner)";
  }
  switch (plan) {
    case "beginner_monthly":
      return "Beginner Monthly Member";
    case "beginner_yearly":
      return "Beginner Yearly Member";
    case "pro_monthly":
      return "Pro Monthly Member";
    case "pro_yearly":
      return "Pro Yearly Member";
    case "trial":
      return "7-Day Trial (Beginner)";
    case "annual":
      return "Annual Member";
    case "monthly":
      return "Monthly Member";
    default:
      return "Active Member";
  }
}

export function formatSubscriptionPlanBadge(
  plan: ProfileSubscriptionPlan | null,
  status?: string | null
): string {
  if (status === "trialing") {
    return "TRIAL • BEGINNER";
  }
  switch (plan) {
    case "beginner_monthly":
      return "ACTIVE • BEGINNER MO";
    case "beginner_yearly":
      return "ACTIVE • BEGINNER YR";
    case "pro_monthly":
      return "ACTIVE • PRO MO";
    case "pro_yearly":
      return "ACTIVE • PRO YR";
    case "trial":
      return "TRIAL • BEGINNER";
    case "annual":
      return "ACTIVE • ANNUAL";
    case "monthly":
      return "ACTIVE • MONTHLY";
    default:
      return "ACTIVE • MEMBER";
  }
}
