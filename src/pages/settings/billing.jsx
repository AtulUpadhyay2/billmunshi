import { formatDayLabel } from "@/utils/dateInput";
import React, { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import { Icon } from "@iconify/react";
import { globalToast } from "@/utils/toast";
import { extractErrorData, extractErrorMessage } from "@/utils/apiErrorHandler";
import Modal from "@/components/ui/Modal";
import ConfirmDialog from "@/components/modals/ConfirmDialog";
import {
  useCurrentSubscription,
  usePaymentHistory,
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

const fmtDate = (value) =>
  value
    ? formatDayLabel(value, { day: "numeric", month: "short", year: "numeric" }, "en-IN")
    : "—";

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
  const { data: payments } = usePaymentHistory(orgId);
  const checkout = useStartCheckout();
  const savePhone = useSavePhoneNumber();

  const [phoneOpen, setPhoneOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [pendingPlan, setPendingPlan] = useState(null);
  const [busyPlan, setBusyPlan] = useState(null);
  const [confirmDowngrade, setConfirmDowngrade] = useState(null);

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
  const currentPrice = sub?.status === "ACTIVE" ? Number(sub?.plan?.price ?? 0) : null;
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
      const code = extractErrorData(err)?.error_code;
      if (code === "PHONE_REQUIRED") {
        setPendingPlan(planCode);
        setPhone(user?.phone_number || "");
        setPhoneOpen(true);
        return;
      }
      globalToast.error(extractErrorMessage(err, "Could not start the payment."));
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
            const price = Number(plan.price);
            const isCurrent = plan.code === currentCode && sub?.status === "ACTIVE";
            /* Which way the move goes, by price. A cheaper plan is not an
               "upgrade" and calling it one is how somebody ends up paying
               to get less without noticing. */
            const cheaper = currentPrice != null && price < currentPrice;
            const action = isCurrent ? "current" : cheaper ? "downgrade" : "upgrade";
            return (
              <div
                key={plan.code}
                className={`relative flex flex-col rounded-xl border bg-white dark:bg-slate-900 p-4 transition-colors ${
                  isCurrent
                    ? "border-emerald-300 dark:border-emerald-800 ring-1 ring-emerald-200 dark:ring-emerald-900/60"
                    : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                {isCurrent && (
                  <span className="absolute -top-2 left-4 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-white">
                    <Icon icon="heroicons:check" className="text-[10px]" />
                    Your plan
                  </span>
                )}
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">{plan.name}</h3>
                  <p className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                    ₹{inr.format(price)}
                    <span className="text-[11px] font-normal text-slate-400"> /month</span>
                  </p>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {plan.description}
                </p>

                <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
                  {[
                    [inr.format(plan.monthly_bill_quota || 0), "bills / month"],
                    [plan.max_users, "users"],
                  ].map(([value, label]) => (
                    <div key={label} className="bg-white dark:bg-slate-900 px-2.5 py-1.5">
                      <p className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                        {value}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">{label}</p>
                    </div>
                  ))}
                </div>

                <ul className="mt-3 flex-1 space-y-1.5">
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
                  onClick={() =>
                    action === "downgrade"
                      ? setConfirmDowngrade(plan)
                      : beginCheckout(plan.code)
                  }
                  className={`${action === "upgrade" ? BTN_PRIMARY : BTN_SECONDARY} mt-4 w-full justify-center`}
                >
                  {isCurrent ? (
                    "Current plan"
                  ) : busyPlan === plan.code ? (
                    <>
                      <Icon icon="heroicons:arrow-path" className="text-sm animate-spin" />
                      Opening checkout…
                    </>
                  ) : action === "downgrade" ? (
                    <>
                      <Icon icon="heroicons:arrow-down-circle" className="text-sm" />
                      Downgrade
                    </>
                  ) : (
                    <>
                      <Icon icon="heroicons:arrow-up-circle" className="text-sm" />
                      Upgrade
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Receipts. The page was a plan picker with no record of what had
          been paid; "did that payment go through?" is the first thing
          anyone asks a billing screen. */}
      {payments?.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-2.5">
            <Icon icon="heroicons:receipt-percent" className="text-sm text-slate-400" />
            <h2 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-400">
              Payment history
            </h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {payments.map((p) => (
              <div key={p.order_id} className="flex items-center gap-3 px-4 py-2">
                <Icon
                  icon={p.status === "SUCCESS" ? "heroicons:check-circle" : "heroicons:x-circle"}
                  className={`shrink-0 text-base ${
                    p.status === "SUCCESS"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-slate-400 dark:text-slate-600"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">{p.plan}</p>
                  <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {p.order_id}
                  </p>
                </div>
                <p className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                  {fmtDate(p.paid_at || p.created_at)}
                </p>
                <p className="shrink-0 w-20 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                  ₹{inr.format(Number(p.amount))}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* A downgrade is not a smaller upgrade. Switching plan restarts
          the period from today, so paying for the cheaper plan while a
          dearer one still has days on it buys less AND throws the
          remaining days away. That has to be said before the money
          moves, not discovered afterwards. */}
      <ConfirmDialog
        open={Boolean(confirmDowngrade)}
        onClose={() => setConfirmDowngrade(null)}
        onConfirm={() => {
          const plan = confirmDowngrade;
          setConfirmDowngrade(null);
          if (plan) beginCheckout(plan.code);
        }}
        title={`Move to ${confirmDowngrade?.name || ""}?`}
        confirmText="Downgrade anyway"
        cancelText="Keep my plan"
        variant="warning"
        message={
          `You have ${sub?.days_remaining ?? 0} day(s) left on ${sub?.plan?.name || "your plan"}. ` +
          `Paying for ${confirmDowngrade?.name || "the cheaper plan"} starts a fresh month from today, ` +
          `so those days are lost and the monthly bill limit drops to ` +
          `${inr.format(confirmDowngrade?.monthly_bill_quota || 0)}. ` +
          `To keep what you have paid for, wait until the current period ends and pick this plan then.`
        }
      />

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
