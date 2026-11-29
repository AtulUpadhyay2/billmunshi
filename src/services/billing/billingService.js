import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/utils/apiClient";

/**
 * Subscription and payment, from the organisation's side.
 *
 *   GET  plans/public/                 the plans on sale (no auth)
 *   GET  subscriptions/current/        this org's plan, status and usage
 *   POST subscriptions/checkout/       open a Cashfree order for a plan
 *
 * Activation does NOT happen here. The browser is told the payment
 * succeeded by Cashfree, but what actually grants the plan is the
 * signed server-to-server webhook — a return URL can be forged, a
 * signed webhook cannot. So the page polls `current` after checkout
 * instead of trusting what the SDK handed back.
 */

export const billingKeys = {
  plans: ["billing", "plans"],
  current: (orgId) => ["billing", "current", orgId],
  payments: (orgId) => ["billing", "payments", orgId],
};

export const usePlans = (options = {}) =>
  useQuery({
    queryKey: billingKeys.plans,
    queryFn: () => apiFetch("plans/public/", { method: "GET" }),
    staleTime: 5 * 60 * 1000,
    ...options,
  });

export const useCurrentSubscription = (organizationId, options = {}) =>
  useQuery({
    queryKey: billingKeys.current(organizationId),
    queryFn: () =>
      apiFetch(`subscriptions/current/?org_id=${organizationId}`, { method: "GET" }),
    enabled: Boolean(organizationId),
    ...options,
  });

export const usePaymentHistory = (organizationId, options = {}) =>
  useQuery({
    queryKey: ["billing", "payments", organizationId],
    queryFn: () =>
      apiFetch(`subscriptions/payments/?org_id=${organizationId}`, { method: "GET" }),
    enabled: Boolean(organizationId),
    ...options,
  });

export const useStartCheckout = () =>
  useMutation({
    mutationFn: ({ planCode, organizationId }) =>
      apiFetch("subscriptions/checkout/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan_code: planCode, org_id: organizationId }),
      }),
  });

/** Cashfree will not open an order without a customer phone number. */
export const useSavePhoneNumber = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (phoneNumber) =>
      apiFetch("me/", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone_number: phoneNumber }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["me"] }),
  });
};

/**
 * Hand the order to Cashfree's hosted checkout.
 *
 * The SDK is imported on demand rather than at module load: it is only
 * needed by whoever actually clicks Upgrade, and it should not sit in
 * the bundle every signed-in user downloads.
 */
export const openCashfreeCheckout = async ({ paymentSessionId, environment, returnUrl }) => {
  const { load } = await import("@cashfreepayments/cashfree-js");
  const cashfree = await load({ mode: environment === "production" ? "production" : "sandbox" });
  return cashfree.checkout({
    paymentSessionId,
    redirectTarget: "_self",
    returnUrl,
  });
};
