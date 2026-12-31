import { menuItems } from "@/constants/data";

/**
 * Filters child menu items based on enabled modules
 * @param {Array} children - Array of child menu items
 * @param {Array} enabledModuleNames - Array of enabled module names
 * @returns {Array} Filtered child menu items
 */
export const getFilteredChildItems = (
  children = [],
  enabledModuleNames = [],
) => {
  return children.filter((child) => {
    // Filter out Zoho children if Zoho is not enabled
    if (child.childlink && child.childlink.startsWith("/zoho/")) {
      return enabledModuleNames.includes("zoho");
    }

    // Filter out Tally children if Tally is not enabled
    if (child.childlink && child.childlink.startsWith("/tally/")) {
      return enabledModuleNames.includes("tally");
    }

    // Default: show other children
    return true;
  });
};

/**
 * Filters menu items based on enabled modules
 * @param {Array} enabledModules - Array of module objects from API
 * @returns {Array} Filtered menu items
 */
/**
 * Build the sidebar for this workspace.
 *
 * ``isAdmin`` gates entries that are internal instruments rather than
 * product features. Nothing uses it at the moment — Accuracy, the only
 * entry it ever gated, is now hidden from every menu — but both callers
 * pass it and the next such entry will want it, so it stays.
 */
export const getFilteredMenuItems = (enabledModules = [], isAdmin = true) => {
  // Extract enabled module names
  const enabledModuleNames = enabledModules
    .filter((module) => module.is_enabled)
    .map((module) => module.module.toLowerCase());

  return menuItems
    .filter((item) => {
      // Always show main menu header
      if (item.isHeadr && item.title === "menu") {
        return true;
      }

      // Always show Dashboard
      if (item.title === "Dashboard") {
        return true;
      }

      // Handle Zoho section header - only show if Zoho is enabled
      if (item.isHeadr && item.title === "Zoho") {
        return enabledModuleNames.includes("zoho");
      }

      // Handle any item with direct Zoho link - only show if Zoho is enabled
      if (item.link && item.link.startsWith("/zoho/")) {
        return enabledModuleNames.includes("zoho");
      }

      // Handle Zoho Journal Entry specifically
      if (
        item.title === "Journal Entry" &&
        item.link === "/zoho/journal-entry"
      ) {
        return enabledModuleNames.includes("zoho");
      }

      // Zoho and Tally both have a "Purchase" and a "Sales" group, so
      // neither can be matched on title alone — the child links decide
      // which module's group this is.
      if (
        (item.title === "Purchase" || item.title === "Sales") &&
        item.child &&
        item.child.some(
          (child) => child.childlink && child.childlink.startsWith("/zoho/"),
        )
      ) {
        return enabledModuleNames.includes("zoho");
      }

      // Handle Zoho Settings with children (Credentials, Chart of account, etc.)
      if (
        item.title === "Zoho Settings" &&
        item.child &&
        item.child.some(
          (child) => child.childlink && child.childlink.startsWith("/zoho/"),
        )
      ) {
        return enabledModuleNames.includes("zoho");
      }

      // Handle Tally section header - only show if Tally is enabled
      if (item.isHeadr && item.title === "Tally") {
        return enabledModuleNames.includes("tally");
      }

      // Handle the Tally "Purchase" group (Purchase Voucher, Payment Voucher)
      if (
        item.title === "Purchase" &&
        item.child &&
        item.child.some(
          (child) => child.childlink && child.childlink.startsWith("/tally/"),
        )
      ) {
        return enabledModuleNames.includes("tally");
      }

      // Handle Tally Journal Entry. ``expense-bill`` is the old path,
      // still routed so existing links keep working, so both are
      // accepted here.
      if (
        item.title === "Journal Entry" &&
        (item.link === "/tally/journal-entry" ||
          item.link === "/tally/expense-bill")
      ) {
        return enabledModuleNames.includes("tally");
      }

      // Handle the Tally Banking group (Transactions, Statements) and the
      // GST group (Import 2A, Transactions).
      //
      // Enumeration debt, deliberately taken: every Tally group gets its
      // own branch here, so adding one means remembering this file. The
      // honest fix is to derive the gate from the children's path prefix
      // instead of matching titles — the same mistake that once dropped
      // the sales/receipt parent groups. Not done in the same pass that
      // introduced these two, because the Tally Settings group would be
      // caught by the derived rule and needs its own gate.
      if (
        (item.title === "Banking" || item.title === "GST") &&
        item.child &&
        item.child.some(
          (child) => child.childlink && child.childlink.startsWith("/tally/"),
        )
      ) {
        return enabledModuleNames.includes("tally");
      }

      // Handle the Tally Sales group (Sales Voucher, Receipt Voucher)
      if (
        item.title === "Sales" &&
        item.child &&
        item.child.some(
          (child) => child.childlink && child.childlink.startsWith("/tally/"),
        )
      ) {
        return enabledModuleNames.includes("tally");
      }

      // Approvals and Activity are organisation-wide, not Tally's. Both
      // the queue and the log are keyed on the organisation and carry
      // bills from either package, so gating them on Tally hid them
      // from a Zoho-only workspace that they work perfectly well for.
      // Shown as soon as there is any module to produce a bill.
      if (
        (item.title === "Approvals" && item.link === "/approvals") ||
        (item.title === "Activity" && item.link === "/activity")
      ) {
        return enabledModuleNames.length > 0;
      }

      // Accuracy is out of the menu entirely. It was admin-only already,
      // but a client admin is still an admin, and it is our instrument,
      // not theirs. The route is untouched, so /accuracy still opens for
      // anyone who types it and passes the endpoint's own permission.
      if (item.title === "Accuracy" && item.link === "/accuracy") {
        return false;
      }

      // Trash covers every module, not just Tally: Zoho bills are
      // recoverable too now, and the screen merges both feeds. Gating it
      // on Tally hid a Zoho-only workspace's own trash from it.
      if (item.title === "Trash" && item.link === "/trash") {
        return enabledModuleNames.length > 0;
      }

      // Handle Tally Config with children (Account Info, Config, Ledgers, Masters)
      if (
        item.title === "Config" &&
        item.child &&
        item.child.some(
          (child) => child.childlink && child.childlink.startsWith("/tally/"),
        )
      ) {
        return enabledModuleNames.includes("tally");
      }

      // Handle Tally Settings with children (Account Info, Config, Ledgers, Masters).
      // Matched on the title, so the rename had to come here too or the
      // entry would have vanished from the menu for every Tally org.
      if (
        item.title === "Tally Settings" &&
        item.child &&
        item.child.some(
          (child) => child.childlink && child.childlink.startsWith("/tally/"),
        )
      ) {
        return enabledModuleNames.includes("tally");
      }

      // Handle Settings section header - always show
      if (item.isHeadr && item.title === "Settings") {
        return true;
      }

      // Handle individual Settings items (Members, Organizations,
      // Subscriptions). Correction 1 renamed the Clients entry to
      // Organizations; this gate matches on the title, so it had to
      // move with it or the item would have disappeared from the menu.
      if (
        item.title === "Members" ||
        item.title === "Organizations" ||
        item.title === "Subscriptions"
      ) {
        return true;
      }

      // Default: show items that don't match any specific module filtering
      return true;
    })
    .map((item) => {
      // Filter children if the item has children
      if (item.child) {
        return {
          ...item,
          child: getFilteredChildItems(item.child, enabledModuleNames),
        };
      }
      return item;
    });
};

/**
 * Hook to get filtered menu items based on current organization's enabled modules
 */
export const useFilteredMenuItems = (enabledModules, isAdmin = true) => {
  return getFilteredMenuItems(enabledModules, isAdmin);
};
