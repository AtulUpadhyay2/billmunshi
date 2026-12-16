import { setUser, setSelectedOrganization } from "@/store/api/auth/authSlice";
import { LAST_ORG_ID_KEY } from "@/utils/authStorage";

export const isActiveOrganization = (org) =>
  String(org?.status || "").toLowerCase() === "active";

/**
 * Id of the organization last selected. Prefers `bm_last_org_id`, which
 * survives sign-out; falls back to the `selected_org` object for a browser
 * that was mid-session when this shipped. Read live: the auth slice's
 * `storedSelectedOrg` is only an initial-state seed.
 */
export const readLastOrganizationId = () => {
  try {
    const id = localStorage.getItem(LAST_ORG_ID_KEY);
    if (id) return id;
    const raw = localStorage.getItem("selected_org");
    return raw ? JSON.parse(raw)?.id ?? null : null;
  } catch {
    return null;
  }
};

/** Last used if still present and ACTIVE, else the first ACTIVE one, else null. */
export const pickOrganization = (organizations = []) => {
  const lastId = readLastOrganizationId();
  const lastUsed =
    lastId == null
      ? null
      : organizations.find(
          (org) =>
            String(org?.id) === String(lastId) && isActiveOrganization(org),
        );
  return lastUsed || organizations.find(isActiveOrganization) || null;
};

/**
 * Finish a login against a chosen organization. The user payload is hydrated
 * with the fetched orgs so RequireAuth's `user.organizations.length` check
 * passes immediately instead of bouncing to /auth/no-organization.
 */
export const applyOrganizationSelection = (
  dispatch,
  loginData,
  organizations,
  organization,
) => {
  dispatch(
    setUser({
      user: { ...loginData.user, organizations },
      access: loginData.access,
      refresh: loginData.refresh,
    }),
  );
  dispatch(setSelectedOrganization(organization));
};
