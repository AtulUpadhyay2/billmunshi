import React, { lazy, Suspense } from "react";
import { Routes, Route, Navigate, Outlet } from "react-router-dom";
import PerBill from "@/components/bills/PerBill";
import { SupportAccessBanner as ImpersonationBanner } from "@/components/support/AccessPanel";
import { useIsSupportAgent } from "@/services/support/supportDeskService";

// Dashboard
const Dashboard = lazy(() => import("./pages/dashboard"));

const Landing = lazy(() => import("./pages/Landing"));
const BookDemo = lazy(() => import("./pages/BookDemo"));
const TermsAndConditions = lazy(() => import("./pages/TermsAndConditions"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const CookiePolicy = lazy(() => import("./pages/CookiePolicy"));
const Login = lazy(() => import("./pages/auth/login"));
const Register = lazy(() => import("./pages/auth/register"));
const ForgotPass = lazy(() => import("./pages/auth/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/auth/ResetPassword"));
const VerifyEmail = lazy(() => import("./pages/auth/VerifyEmail"));
const NoOrganization = lazy(() => import("./pages/auth/NoOrganization"));
const SelectOrganization = lazy(
  () => import("./pages/auth/SelectOrganization"),
);
const Error = lazy(() => import("./pages/NotFound"));

import Layout from "./layouts/Layout";
import AuthLayout from "./layouts/AuthLayout";
import RequireAuth from "./layouts/RequireAuth";

// utility pages
const Profile = lazy(() => import("./pages/utility/profile"));

// Zoho
const ZohoVendorBill = lazy(() => import("./pages/zoho/vendor-bill"));
const ZohoVendorBillDetail = lazy(
  () => import("./pages/zoho/vendor-bill/detail"),
);

const ZohoExpenseBill = lazy(() => import("./pages/zoho/expense-bill"));
const ZohoExpenseBillDetail = lazy(
  () => import("./pages/zoho/expense-bill/detail"),
);
const ZohoSalesBill = lazy(() => import("./pages/zoho/sales-bill"));
const ZohoSalesBillDetail = lazy(
  () => import("./pages/zoho/sales-bill/detail"),
);
const ZohoReceiptVoucher = lazy(() => import("./pages/zoho/receipt-voucher"));
const ZohoReceiptVoucherDetail = lazy(
  () => import("./pages/zoho/receipt-voucher/detail"),
);
const ZohoPaymentVoucher = lazy(() => import("./pages/zoho/payment-voucher"));
const ZohoPaymentVoucherDetail = lazy(
  () => import("./pages/zoho/payment-voucher/detail"),
);
const ZohoJournalEntry = lazy(() => import("./pages/zoho/journal-entry"));
const ZohoJournalEntryDetail = lazy(
  () => import("./pages/zoho/journal-entry/detail"),
);
const ZohoCredentials = lazy(() => import("./pages/zoho/config/credentials"));
const ZohoChartOfAccounts = lazy(
  () => import("./pages/zoho/config/ChartOfAccount"),
);
const ZohoTaxes = lazy(() => import("./pages/zoho/config/taxes"));
const ZohoTdsTcs = lazy(() => import("./pages/zoho/config/TdsTcs"));
const ZohoVendors = lazy(() => import("./pages/zoho/config/vendors"));
const ZohoCustomers = lazy(() => import("./pages/zoho/config/customers"));
const ZohoVendorsCredits = lazy(
  () => import("./pages/zoho/config/VendorsCredits"),
);

// Tally
const TallyVendorBill = lazy(() => import("./pages/tally/vendor-bill"));
const TallyVendorBillDetail = lazy(
  () => import("./pages/tally/vendor-bill/detail"),
);

const TallySalesBill = lazy(() => import("./pages/tally/sales-bill"));
const TallyReceiptVoucher = lazy(
  () => import("./pages/tally/receipt-voucher"),
);
const TallyReceiptVoucherDetail = lazy(
  () => import("./pages/tally/receipt-voucher/detail"),
);
const TallySalesBillDetail = lazy(
  () => import("./pages/tally/sales-bill/detail"),
);

const TallyExpenseBill = lazy(() => import("./pages/tally/expense-bill"));
const TallyBankTransactions = lazy(
  () => import("./pages/tally/banking/transactions"),
);
const TallyBankStatements = lazy(
  () => import("./pages/tally/banking/statements"),
);
const TallyGstImport2A = lazy(() => import("./pages/tally/gst/import-2a"));
const TallyGstTransactions = lazy(
  () => import("./pages/tally/gst/transactions"),
);
const TallyExpenseBillDetail = lazy(
  () => import("./pages/tally/expense-bill/detail"),
);
const TallyPaymentVoucher = lazy(() => import("./pages/tally/payment-voucher"));
const TallyPaymentVoucherDetail = lazy(
  () => import("./pages/tally/payment-voucher/detail"),
);
const TallyLedgers = lazy(() => import("./pages/tally/config/ledgers"));
const TallySetups = lazy(() => import("./pages/tally/config/setup"));
const TallyMaster = lazy(() => import("./pages/tally/config/master"));
const TallyAccountInfo = lazy(() => import("./pages/tally/account-info"));
const Trash = lazy(() => import("./pages/workspace/trash"));
const Activity = lazy(() => import("./pages/workspace/activity"));
const Approvals = lazy(() => import("./pages/workspace/approvals"));
const Accuracy = lazy(() => import("./pages/workspace/accuracy"));
const Tutorials = lazy(() => import("./pages/workspace/tutorials"));

// Settings
const Members = lazy(() => import("./pages/settings/members"));
const SupportAccess = lazy(() => import("./pages/settings/support-access"));
const Billing = lazy(() => import("./pages/settings/billing"));

// Clients
const Clients = lazy(() => import("./pages/client"));
const SupportTicketList = lazy(() => import("./pages/support/TicketList"));

// Support desk — the agent-facing side of support. Gated below by
// RequireSupportAgent, and lazy so a client's bundle never carries it.
const SupportDeskQueue = lazy(() => import("./pages/support-desk"));
const SupportDeskTicket = lazy(() => import("./pages/support-desk/detail"));

import Loading from "@/components/Loading";
// The theme used to be applied only by components that happened to call
// useDarkmode — the header switch, the settings panel. None of those
// mount on /auth/login, /auth/register or the landing page, so those
// screens rendered light whatever the saved choice was. Applying it once
// at the root makes the setting hold on every route.
import useDarkmode from "@/hooks/useDarkMode";
// The CLIENT-side live-session bar: what an account member sees while a
// support agent is inside their books. Not lazy, and deliberately outside
// <Routes>, so it is not tied to a route and does not remount — and restart
// its poll — on navigation. It renders nothing unless the access-status
// endpoint reports a live session, so mounting it app-wide costs one
// 30-second poll per signed-in tab.
//
// `AccessPanel` exports a banner for the other side of the same session,
// imported above as `ImpersonationBanner`: that one is gated on
// `useIsSupportAgent` and tells the *agent* whose account they are in. Two
// audiences, two bars; agents are never members of a client organisation,
// so in practice only one of them is ever on screen.
import SupportAccessBanner from "@/components/support/SupportAccessBanner";

/**
 * Route gate for the support desk.
 *
 * `is_staff` is the only half of the agent check a browser can see — the
 * active `SupportAgent` row lives server-side, and every desk endpoint
 * answers 403 without one, which the desk screens render as "you are not an
 * active support agent". So this is not the security boundary; it is what
 * keeps the desk out of sight of the clients who make up almost everyone
 * signed in. A non-agent who types the URL lands on /404.
 */
const RequireSupportAgent = () => {
  const isAgent = useIsSupportAgent();
  if (!isAgent) return <Navigate to="/404" replace />;
  return <Outlet />;
};

function App() {
  useDarkmode();
  return (
    <main className="App  relative">
      {/* Two banners, two audiences, both outside the route tree so
          neither depends on which page you are on.

          ImpersonationBanner — tells a SUPPORT AGENT they are working
          inside a client's account right now.
          SupportAccessBanner — tells a CLIENT that support is in
          theirs, and gives them the button to end it.

          Each renders nothing for the other audience. */}
      <ImpersonationBanner />
      <SupportAccessBanner />
      <Routes>
        <Route
          path="/"
          element={
            <Suspense fallback={<Loading />}>
              <Landing />
            </Suspense>
          }
        />
        <Route
          path="/book-demo"
          element={
            <Suspense fallback={<Loading />}>
              <BookDemo />
            </Suspense>
          }
        />
        <Route
          path="/book-demo/verify"
          element={
            <Suspense fallback={<Loading />}>
              <VerifyEmail mode="demo" />
            </Suspense>
          }
        />
        <Route
          path="/terms"
          element={
            <Suspense fallback={<Loading />}>
              <TermsAndConditions />
            </Suspense>
          }
        />
        <Route
          path="/privacy-policy"
          element={
            <Suspense fallback={<Loading />}>
              <PrivacyPolicy />
            </Suspense>
          }
        />
        <Route
          path="/cookie-policy"
          element={
            <Suspense fallback={<Loading />}>
              <CookiePolicy />
            </Suspense>
          }
        />
        <Route path="/auth" element={<AuthLayout />}>
          <Route path="/auth/login" element={<Login />} />
          <Route path="/auth/register" element={<Register />} />
          <Route path="/auth/forgot-password" element={<ForgotPass />} />
          <Route path="/auth/reset-password" element={<ResetPassword />} />
          <Route path="/auth/verify-email" element={<VerifyEmail />} />
          <Route path="/auth/no-organization" element={<NoOrganization />} />
          <Route
            path="/auth/select-organization"
            element={<SelectOrganization />}
          />
        </Route>
        <Route element={<RequireAuth />}>
        <Route path="/*" element={<Layout />}>
          <Route path="dashboard" element={<Dashboard />} />

          {/* App pages */}
          <Route path="profile" element={<Profile />} />

          {/** Zoho */}
          <Route path="zoho/vendor-bill" element={<ZohoVendorBill />} />
          <Route
            path="zoho/vendor-bill/:id"
            element={
              <PerBill><ZohoVendorBillDetail /></PerBill>
            }
          />
          <Route path="zoho/expense-bill" element={<ZohoExpenseBill />} />
          <Route
            path="zoho/expense-bill/:id"
            element={
              <PerBill><ZohoExpenseBillDetail /></PerBill>
            }
          />
          <Route path="zoho/sales-bill" element={<ZohoSalesBill />} />
          <Route
            path="zoho/sales-bill/:id"
            element={
              <PerBill><ZohoSalesBillDetail /></PerBill>
            }
          />
          <Route
            path="zoho/receipt-voucher"
            element={<ZohoReceiptVoucher />}
          />
          <Route
            path="zoho/receipt-voucher/:id"
            element={
              <PerBill><ZohoReceiptVoucherDetail /></PerBill>
            }
          />
          <Route
            path="zoho/payment-voucher"
            element={<ZohoPaymentVoucher />}
          />
          <Route
            path="zoho/payment-voucher/:id"
            element={
              <PerBill><ZohoPaymentVoucherDetail /></PerBill>
            }
          />
          <Route path="zoho/journal-entry" element={<ZohoJournalEntry />} />
          <Route
            path="zoho/journal-entry/:id"
            element={
              <PerBill><ZohoJournalEntryDetail /></PerBill>
            }
          />
          <Route path="zoho/config/credentials" element={<ZohoCredentials />} />
          <Route
            path="zoho/chart-of-account"
            element={<ZohoChartOfAccounts />}
          />
          <Route path="zoho/taxes" element={<ZohoTaxes />} />
          <Route path="zoho/tds-tcs" element={<ZohoTdsTcs />} />
          <Route path="zoho/vendors" element={<ZohoVendors />} />
          <Route path="zoho/customers" element={<ZohoCustomers />} />
          <Route path="zoho/vendors-credits" element={<ZohoVendorsCredits />} />

          {/** Tally */}
          <Route path="tally/vendor-bill" element={<TallyVendorBill />} />
          <Route
            path="tally/vendor-bill/:id"
            element={
              <PerBill><TallyVendorBillDetail /></PerBill>
            }
          />
          <Route path="tally/sales-bill" element={<TallySalesBill />} />
          <Route
            path="tally/receipt-voucher"
            element={<TallyReceiptVoucher />}
          />
          <Route
            path="tally/receipt-voucher/:id"
            element={
              <PerBill><TallyReceiptVoucherDetail /></PerBill>
            }
          />
          <Route
            path="tally/sales-bill/:id"
            element={
              <PerBill><TallySalesBillDetail /></PerBill>
            }
          />
          {/* Journal Entry. ``expense-bill`` is kept as an alias, not
              redirected: the narration on every voucher already posted
              to Tally carries that URL, and those links have to keep
              working. */}
          <Route path="tally/journal-entry" element={<TallyExpenseBill />} />
          <Route
            path="tally/journal-entry/:id"
            element={
              <PerBill><TallyExpenseBillDetail /></PerBill>
            }
          />
          <Route
            path="tally/banking/transactions"
            element={<TallyBankTransactions />}
          />
          <Route
            path="tally/banking/statements"
            element={<TallyBankStatements />}
          />
          <Route path="tally/gst/import-2a" element={<TallyGstImport2A />} />
          <Route
            path="tally/gst/transactions"
            element={<TallyGstTransactions />}
          />
          <Route path="tally/expense-bill" element={<TallyExpenseBill />} />
          <Route
            path="tally/expense-bill/:id"
            element={
              <PerBill><TallyExpenseBillDetail /></PerBill>
            }
          />
          <Route path="tally/payment-voucher" element={<TallyPaymentVoucher />} />
          <Route
            path="tally/payment-voucher/:id"
            element={
              <PerBill><TallyPaymentVoucherDetail /></PerBill>
            }
          />
          {/* Approvals, Trash, Activity and Accuracy read across Tally
              AND Zoho — they are keyed on the organisation, not a module —
              so they sit at the top level rather than under /tally. The
              old paths redirect: they have been in the sidebar, so some
              are bookmarked. */}
          <Route path="approvals" element={<Approvals />} />
          <Route path="trash" element={<Trash />} />
          <Route path="activity" element={<Activity />} />
          <Route path="accuracy" element={<Accuracy />} />
          <Route path="tutorials" element={<Tutorials />} />
          <Route
            path="tally/trash"
            element={<Navigate to="/trash" replace />}
          />
          <Route
            path="tally/approvals"
            element={<Navigate to="/approvals" replace />}
          />
          <Route
            path="tally/activity"
            element={<Navigate to="/activity" replace />}
          />
          <Route
            path="tally/accuracy"
            element={<Navigate to="/accuracy" replace />}
          />
          <Route path="tally/ledgers" element={<TallyLedgers />} />
          <Route path="tally/setup" element={<TallySetups />} />
          <Route path="tally/masters" element={<TallyMaster />} />
          <Route path="tally/account-info" element={<TallyAccountInfo />} />

          {/** Settings */}
          <Route path="members" element={<Members />} />
          <Route path="settings/support-access" element={<SupportAccess />} />
          <Route path="settings/billing" element={<Billing />} />

          {/* Clients */}
          <Route path="clients" element={<Clients />} />
          <Route path="support/tickets" element={<SupportTicketList />} />

          {/* Support desk */}
          <Route element={<RequireSupportAgent />}>
            <Route path="support-desk" element={<SupportDeskQueue />} />
            <Route path="support-desk/:id" element={<SupportDeskTicket />} />
          </Route>

          <Route path="*" element={<Navigate to="/404" />} />
        </Route>
        </Route>
        <Route
          path="/404"
          element={
            <Suspense fallback={<Loading />}>
              <Error />
            </Suspense>
          }
        />
      </Routes>
    </main>
  );
}

export default App;
