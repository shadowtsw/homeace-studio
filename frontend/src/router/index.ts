import { createRouter, createWebHashHistory } from "vue-router";

import { keepLoginCode } from "@/utils/auth/loginCode";

export const ROUTE_NAME = {
  studio: "studio",
} as const;

// HomeAce's own container: right after a login the hash carries a one-time code, not a route
keepLoginCode();

const router = createRouter({
  // Hash history: behind HA ingress the path prefix changes per session, the hash part does not.
  history: createWebHashHistory(),
  routes: [
    {
      path: "/",
      name: ROUTE_NAME.studio,
      component: () => import("@/views/StudioView.vue"),
    },
  ],
});

export default router;
