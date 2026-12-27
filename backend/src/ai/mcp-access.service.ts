import { randomInt, timingSafeEqual } from "node:crypto";

import { ForbiddenException, Inject, Injectable, Logger } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import { logError } from "../common/utils/log-text";
import type { HaEndpoint } from "../ha/ha-endpoint";
import { DEMO_ADDON, HA_ENDPOINT } from "../ha/ha.constants";
import { MESSAGE_ID } from "../messages/message-ids";
import { OVERLAY_REPOSITORY } from "../overlay/overlay.constants";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import {
  MCP_PATH,
  MCP_PORT,
  MCP_PORT_KEY,
  MCP_TOKEN_ALPHABET,
  MCP_TOKEN_LENGTH,
  MCP_TOKEN_PREFIX,
  SUPERVISOR_SELF_INFO_URL,
} from "./ai.constants";

const SUPERVISOR_TIMEOUT_MS = 5_000;
const BEARER_PREFIX = "Bearer ";

export type McpConnection = { client: string | null; at: string };

/** What the settings dialog shows. */
export type McpOverview = {
  isEnabled: boolean;
  token: string | null;
  path: string;
  /** Port inside the container. */
  containerPort: number;
  /**
   * Port on the HA host. In the app: the mapped port, or null when the user has not set one yet.
   * Outside the app (development, demo) the container port, since nothing maps it.
   */
  hostPort: number | null;
  isAddon: boolean;
  /** False in the demo app: there the AI access is off and cannot be switched on. */
  isAvailable: boolean;
  lastConnection: McpConnection | null;
  /**
   * A token is kept that HomeAce Studio did not make (typed into its data file by hand, a broken
   * file): it opens nothing, and the dialog says to create a new one.
   */
  isTokenForeign: boolean;
};

/** The form createMcpToken gives: the prefix, then MCP_TOKEN_LENGTH characters of the alphabet. */
const MCP_TOKEN_FORM = new RegExp(
  `^${MCP_TOKEN_PREFIX}[${MCP_TOKEN_ALPHABET}]{${MCP_TOKEN_LENGTH}}$`,
);

/**
 * True for a token in the form createMcpToken makes. A token in any other form (short, guessable,
 * typed by hand) never opens the AI access (owner 17.12.2026, BE-12 floor).
 */
export function hasMcpTokenForm(token: string): boolean {
  return MCP_TOKEN_FORM.test(token);
}

export function createMcpToken(): string {
  let token = MCP_TOKEN_PREFIX;

  for (let index = 0; index < MCP_TOKEN_LENGTH; index++) {
    token += MCP_TOKEN_ALPHABET[randomInt(MCP_TOKEN_ALPHABET.length)];
  }

  return token;
}

export type IsSameTokenOptions = {
  given: string;
  expected: string;
};

/** Compares in constant time, so the answer time tells nothing about the token. */
export function isSameToken({ given, expected }: IsSameTokenOptions): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);

  return a.length === b.length && timingSafeEqual(a, b);
}

/** Switch, token and last connection of the MCP access. */
@Injectable()
export class McpAccessService {
  private readonly logger = new Logger(McpAccessService.name);
  /** Only in memory: "last connected" is a hint, not worth a write on every request. */
  private lastConnection: McpConnection | null = null;
  /** The log says once that a foreign token refuses every request; again after a new token. */
  private hasLoggedForeignToken = false;

  constructor(
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
    @Inject(HA_ENDPOINT) private readonly endpoint: HaEndpoint,
    @Inject(MCP_PORT) readonly port: number,
    /** The demo app: the AI access is off there (ha.constants.ts). */
    @Inject(DEMO_ADDON) readonly isDemoAddon: boolean,
  ) {}

  async overview(): Promise<McpOverview> {
    if (this.isDemoAddon) {
      return {
        isEnabled: false,
        token: null,
        path: MCP_PATH,
        containerPort: this.port,
        hostPort: null,
        isAddon: this.endpoint.isAddon,
        isAvailable: false,
        lastConnection: null,
        isTokenForeign: false,
      };
    }

    const [overlay, hostPort] = await Promise.all([this.overlay.read(), this.findHostPort()]);
    const { token } = overlay.mcp;

    return {
      isEnabled: overlay.mcp.isEnabled,
      token,
      path: MCP_PATH,
      containerPort: this.port,
      hostPort,
      isAddon: this.endpoint.isAddon,
      isAvailable: true,
      lastConnection: this.lastConnection,
      isTokenForeign: token !== null && !hasMcpTokenForm(token),
    };
  }

  /** Switching on the first time creates a token. */
  async setEnabled(isEnabled: boolean): Promise<McpOverview> {
    this.requireAvailable();
    await this.overlay.update((current) => ({
      ...current,
      mcp: { isEnabled, token: current.mcp.token ?? (isEnabled ? createMcpToken() : null) },
    }));
    this.logger.log(`MCP access ${isEnabled ? "on" : "off"}`);

    return this.overview();
  }

  /** The old token stops working at once. */
  async renewToken(): Promise<McpOverview> {
    this.requireAvailable();
    await this.overlay.update((current) => ({
      ...current,
      mcp: { ...current.mcp, token: createMcpToken() },
    }));
    this.lastConnection = null;
    this.hasLoggedForeignToken = false;
    this.logger.log("MCP token renewed");

    return this.overview();
  }

  /**
   * Checks a request's Authorization header.
   *
   * @returns "off" while access is switched off, "denied" for a missing or wrong token and for any
   *   request while the kept token is foreign (hasMcpTokenForm). The caller learns no reason.
   */
  async authorize(header: string | undefined): Promise<"ok" | "off" | "denied"> {
    if (this.isDemoAddon) return "off";

    const { mcp } = await this.overlay.read();

    if (!mcp.isEnabled) return "off";
    if (!mcp.token) return "denied";

    const given = header?.startsWith(BEARER_PREFIX)
      ? header.slice(BEARER_PREFIX.length).trim()
      : "";
    // Compared in constant time as before, every time; a foreign token gets a wrong one's answer
    const isSame = isSameToken({ given, expected: mcp.token });

    if (!hasMcpTokenForm(mcp.token)) {
      this.logForeignTokenOnce();
      return "denied";
    }

    return isSame ? "ok" : "denied";
  }

  private logForeignTokenOnce(): void {
    if (this.hasLoggedForeignToken) return;

    this.hasLoggedForeignToken = true;
    this.logger.warn(
      "AI access refused: the kept token was not made by HomeAce Studio, so it opens nothing. " +
        "Create a new one: Settings → AI access → Create new.",
    );
  }

  private requireAvailable(): void {
    if (!this.isDemoAddon) return;

    throw new ForbiddenException(apiError({ message: MESSAGE_ID.demoUnavailable }));
  }

  /** Client of the latest connection; tool calls come without a name, only the handshake has it. */
  get lastClient(): string | null {
    return this.lastConnection?.client ?? null;
  }

  recordConnection(client: string | null): void {
    this.lastConnection = {
      client: client ?? this.lastConnection?.client ?? null,
      at: new Date().toISOString(),
    };
  }

  /** Asks the Supervisor which host port the user mapped; outside the app the port is direct. */
  private async findHostPort(): Promise<number | null> {
    if (!this.endpoint.isAddon) return this.port;

    try {
      const response = await fetch(SUPERVISOR_SELF_INFO_URL, {
        headers: { Authorization: `Bearer ${this.endpoint.token}` },
        signal: AbortSignal.timeout(SUPERVISOR_TIMEOUT_MS),
      });
      const body = (await response.json()) as {
        data?: { network?: Record<string, number | null> };
      };
      const mapped = body.data?.network?.[MCP_PORT_KEY];

      return typeof mapped === "number" ? mapped : null;
    } catch (error) {
      this.logger.warn(`Could not read the app's network settings: ${logError(error)}`);
      return null;
    }
  }
}
