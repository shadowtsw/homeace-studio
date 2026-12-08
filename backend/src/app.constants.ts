/** All routes live under /api so the same server can serve the UI from / later. */
export const API_PREFIX = "api";

export const DEFAULT_PORT = 3000;

/** Largest request body; set on purpose, so an update of Nest or Express cannot change it. */
export const API_BODY_LIMIT = "100kb";

/** Local development reads the shared .env in the project root; the add-on has no .env file. */
export const LOCAL_ENV_FILE = "../.env";

export const APP_ENV = {
  port: "PORT",
  /** Folder with the built frontend. Set in the add-on image; unset locally (Vite serves the UI). */
  staticDir: "STATIC_DIR",
} as const;
