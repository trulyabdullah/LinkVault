import { onRequest as __api_linkvault_ts_onRequest } from "C:\\D drive\\linkvault\\functions\\api\\linkvault.ts"

export const routes = [
    {
      routePath: "/api/linkvault",
      mountPath: "/api",
      method: "",
      middlewares: [],
      modules: [__api_linkvault_ts_onRequest],
    },
  ]