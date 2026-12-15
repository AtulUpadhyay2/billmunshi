import { setUser, setSelectedOrganization } from "@/store/api/auth/authSlice";

export const isActiveOrganization = (org) =>
  String(org?.status || "").toLowerCase() === "active";

/**
 * Id of the organization last selected, from the `selected_org` object the
 * auth slice persists on every selection. Read live: the slice's own
 * `storedSelectedOrg` is only an initial-state seed.
 */
export const readLastOrganizationId = () => {
  try {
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
