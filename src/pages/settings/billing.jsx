import React, { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import { Icon } from "@iconify/react";
import { globalToast } from "@/utils/toast";
import Modal from "@/components/ui/Modal";
import {
  useCurrentSubscription,
  usePlans,
  useSavePhoneNumber,
  useStartCheckout,
  openCashfreeCheckout,
} from "@/services/billing/billingService";
import {
  BADGE,
  BTN_PRIMARY,
  BTN_SECONDARY,
  CONTROL,
  LABEL_CAPS,
  PAGE_TITLE,
} from "@/constants/ui";

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

const STATUS_TONE = {
  ACTIVE: "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 ring-emerald-100 dark:ring-emerald-900/60",
  TRIAL: "text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 ring-blue-100 dark:ring-blue-900/60",
  EXPIRED: "text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 ring-rose-100 dark:ring-rose-900/60",
  CANCELED: "text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 ring-slate-200 dark:ring-slate-700",
};

const featureList = (features) => {
  if (Array.isArray(features)) return features.filter((f) => typeof f === "string");
  if (features && typeof features === "object") {
    return Object.values(features).filter((f) => typeof f === "string");
  }
  return [];
};

/** Usage bar. Amber from 80%, rose once the month's allowance is gone. */
const UsageBar = ({ used, quota }) => {
  if (!quota) return null;
  const pct = Math.min(100, Math.round((used / quota) * 100));
  const tone =
    pct >= 100 ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-blue-600";
  return (
    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
};

const Billing = () => {
  const { selectedOrganization, user } = useSelector((state) => state.auth);
  const orgId = selectedOrganization?.id;
  const [params, setParams] = useSearchParams();

  const { data: sub, isLoading, refetch } = useCurrentSubscription(orgId);
  const { data: plans } = usePlans();
  const checkout = useStartCheckout();
  const savePhone = useSavePhoneNumber();

  const [phoneOpen, setPhoneOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [pendingPlan, setPendingPlan] = useState(null);
  const [busyPlan, setBusyPlan] = useState(null);

  const returnedOrder = params.get("order_id");

  /* Back from Cashfree. The browser's word is not what grants the plan —
     the signed webhook is — so this waits for the subscription to change
     rather than announcing success on the strength of a URL parameter. */
  useEffect(() => {
    if (!returnedOrder) return;
    let tries = 0;
    let stop = false;
    const tick = async () => {
      const { data } = await refetch();
      tries += 1;
      if (stop) return;
      if (data?.status === "ACTIVE") {
        globalToast.success("Payment received — your plan is active.");
        params.delete("order_id");
        setParams(params, { replace: true });
        return;
      }
      if (tries >= 10) {
        globalToast.info(
          "Payment is still being confirmed. This page will show the new plan once it is.",
        );
        params.delete("order_id");
        setParams(params, { replace: true });
        return;
      }
      setTimeout(tick, 2000);
    };
    tick();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returnedOrder]);

  const currentCode = sub?.plan?.code;
  const purchasable = useMemo(
    () => (plans || []).filter((p) => Number(p.price) > 0),
    [plans],
  );

  const beginCheckout = async (planCode) => {
    setBusyPlan(planCode);
    try {
      const order = await checkout.mutateAsync({ planCode, organizationId: orgId });
      await openCashfreeCheckout({
        paymentSessionId: order.payment_session_id,
        environment: order.environment,
        returnUrl: `${window.location.origin}/settings/billing?order_id=${order.order_id}`,
      });
    } catch (err) {
      const code = err?.response?.data?.error_code || err?.data?.error_code;
      if (code === "PHONE_REQUIRED") {
        setPendingPlan(planCode);
        setPhone(user?.phone_number || "");
        setPhoneOpen(true);
        return;
      }
      globalToast.error(
        err?.response?.data?.detail || err?.data?.detail || err?.message ||
          "Could not start the payment.",
      );
    } finally {
      setBusyPlan(null);
    }
  };

  const submitPhone = async () => {
    const value = phone.trim();
    if (value.length < 10) {
      globalToast.error("Enter a 10-digit mobile number.");
      return;
    }
    try {
      await savePhone.mutateAsync(value);
      setPhoneOpen(false);
      if (pendingPlan) beginCheckout(pendingPlan);
    } catch (err) {
      globalToast.error(err?.data?.detail || "Could not save the number.");
    }
  };

  if (!orgId) {
    return (
      <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
        No workspace selected.
      </p>
    );
  }

  const quota = sub?.monthly_bill_quota || 0;
  const used = sub?.bills_used || 0;

  return (
    <div className="space-y-3">
      <div>
        <h1 className={PAGE_TITLE}>Plan &amp; billing</h1>
        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          What {selectedOrganization?.name} is on, and what it has used this month.
        </p>
      </div>

      {/* Current plan */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        {isLoading ? (
          <div className="h-16 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
        ) : !sub?.has_subscription ? (
          <div className="flex items-start gap-2">
            <Icon icon="heroicons:information-circle" className="mt-0.5 text-base text-slate-400" />
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                No plan on this workspace
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Uploads are not metered. Pick a plan below to start one.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {sub.plan?.name}
                  </h2>
                  <span className={`${BADGE} ring-1 ${STATUS_TONE[sub.status] || STATUS_TONE.CANCELED}`}>
                    {sub.status_display || sub.status}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {Number(sub.plan?.price) > 0
                    ? `₹${inr.format(Number(sub.plan.price))} per month`
                    : "Free"}
                  {sub.days_remaining != null && ` · ${sub.days_remaining} days left`}
                </p>
              </div>
              <div className="text-right">
                <p className={LABEL_CAPS}>Bills this month</p>
                <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                  {used}
                  {quota > 0 && (
                    <span className="text-sm font-normal text-slate-400"> / {quota}</span>
                  )}
                </p>
              </div>
            </div>
            <UsageBar used={used} quota={quota} />
            {quota > 0 && sub.bills_remaining === 0 && (
              <p className="mt-2 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                This month's bills are used up. Upgrade to upload more.
              </p>
            )}
          </>
        )}
      </div>

      {/* Plans */}
      {purchasable.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2">
          {purchasable.map((plan) => {
            const isCurrent = plan.code === currentCode && sub?.status === "ACTIVE";
            return (
              <div
                key={plan.code}
                className={`rounded-xl border bg-white dark:bg-slate-900 p-4 ${
                  isCurrent
                    ? "border-emerald-300 dark:border-emerald-800"
                    : "border-slate-200 dark:border-slate-800"
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">{plan.name}</h3>
                  <p className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                    ₹{inr.format(Number(plan.price))}
                    <span className="text-[11px] font-normal text-slate-400"> /month</span>
                  </p>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {plan.description}
                </p>
                <ul className="mt-3 space-y-1.5">
                  {featureList(plan.features).map((f) => (
                    <li key={f} className="flex gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                      <Icon icon="heroicons:check" className="mt-0.5 shrink-0 text-xs text-emerald-600" />
                      {f}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled={isCurrent || busyPlan === plan.code}
                  onClick={() => beginCheckout(plan.code)}
                  className={`${isCurrent ? BTN_SECONDARY : BTN_PRIMARY} mt-4 w-full justify-center`}
                >
                  {isCurrent ? (
                    "Current plan"
                  ) : busyPlan === plan.code ? (
                    <>
                      <Icon icon="heroicons:arrow-path" className="text-sm animate-spin" />
                      Opening checkout…
                    </>
                  ) : (
                    <>
                      <Icon icon="heroicons:credit-card" className="text-sm" />
                      Upgrade
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}

      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Payments are handled by Cashfree. Prices exclude GST.
      </p>

      <Modal
        activeModal={phoneOpen}
        onClose={() => setPhoneOpen(false)}
        title="Add a mobile number"
        label="Add a mobile number"
        className="max-w-sm"
      >
        <div className="space-y-3">
          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            The payment gateway needs a contact number for the order. It is saved to your
            profile.
          </p>
          <input
            type="tel"
            inputMode="numeric"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, ""))}
            placeholder="10-digit mobile number"
            className={CONTROL}
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPhoneOpen(false)} className={BTN_SECONDARY}>
              Cancel
            </button>
            <button
              type="button"
              onClick={submitPhone}
              disabled={savePhone.isPending}
              className={BTN_PRIMARY}
            >
              Save and continue
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Billing;
