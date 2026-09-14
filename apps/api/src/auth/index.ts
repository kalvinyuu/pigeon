import { createAuth } from "@shopg41/auth";
import { hookBus } from "../plugins/hooks.js";

const plans = [
  {
    name: "pigeon Free",
  },
];

export const { auth, db } = createAuth({
  plans,
  freePlanName: "pigeon Free",
  onUserCreated: async (userId, tenantId) => {
    await hookBus.emit("tenant.provisioned", { userId, tenantId });
  },
});
