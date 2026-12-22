/** Correcting a customer (name, phone, credit limit, note) is for the owner and managers, as in the database policy. */
export function canEditCustomer(role: string): boolean {
  return role === "owner" || role === "manager";
}
