// Mirrors can() in supabase/migrations/20261216120000_staff_roles.sql. This copy
// only decides what to show; the database enforces the same rules.
export type Role = "owner" | "admin" | "outlet_manager" | "cashier" | "staff";
export type Permission =
  | "settings"
  | "outlets"
  | "programme"
  | "data"
  | "staff"
  | "sell"
  | "void"
  | "vouchers_cancel"
  | "reports"
  | "members";

const MATRIX: Record<Permission, Role[]> = {
  settings: ["owner", "admin"],
  outlets: ["owner", "admin"],
  programme: ["owner", "admin"],
  data: ["owner", "admin"],
  staff: ["owner", "admin", "outlet_manager"],
  sell: ["owner", "admin", "outlet_manager", "cashier"],
  void: ["owner", "admin", "outlet_manager"],
  vouchers_cancel: ["owner", "admin", "outlet_manager"],
  reports: ["owner", "admin", "outlet_manager", "cashier"],
  members: ["owner", "admin", "outlet_manager", "cashier", "staff"],
};

export function can(role: string | null | undefined, perm: Permission): boolean {
  return Boolean(role) && MATRIX[perm].includes(role as Role);
}

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  outlet_manager: "Outlet manager",
  cashier: "Cashier",
  staff: "Staff",
};
