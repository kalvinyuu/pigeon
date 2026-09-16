import { createAuth } from "@shopg41/auth";
import { hookBus } from "../plugins/hooks.js";

const plans = [
  { name: "pigeon Free" },
  { name: "pigeon Pro", priceId: "price_1UGL16Lt8ZHkUOknS7Eu0OM2" },
  { name: "pigeon Business", priceId: "price_1UGL17Lt8ZHkUOkn1jb0XK6M" },
];

export const { auth, db } = createAuth({
  plans,
  freePlanName: "pigeon Free",
  onUserCreated: async (userId, tenantId) => {
    await hookBus.emit("tenant.provisioned", { userId, tenantId });
  },
});
