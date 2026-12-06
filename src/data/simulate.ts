import { createStore } from "zustand/vanilla";
import { sleep } from "@/lib/utils";

export class ApiError extends Error {
  override name = "ApiError";
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class NotFoundError extends ApiError {
  constructor(entity: string, id: string) {
    super(`${entity} ${id} was not found`, 404, "not_found");
  }
}

export class ValidationError extends ApiError {
  constructor(message: string) {
    super(message, 422, "validation_failed");
  }
}

export class ForbiddenError extends ApiError {
  constructor(message = "You do not have permission to perform this action") {
    super(message, 403, "forbidden");
  }
}

export interface NetworkConfig {
  /** Minimum and maximum artificial latency in milliseconds. */
  minLatencyMs: number;
  maxLatencyMs: number;
  /** Probability in [0, 1] that a mutation fails with a simulated 503. */
  mutationFailureRate: number;
  /** Probability in [0, 1] that a read fails with a simulated 503. */
  queryFailureRate: number;
}

export const DEFAULT_NETWORK: NetworkConfig = {
  minLatencyMs: 150,
  maxLatencyMs: 450,
  mutationFailureRate: 0,
  queryFailureRate: 0,
};

/** Vanilla store so non React code (repositories) can read it. */
export const networkStore = createStore<
  NetworkConfig & { set: (patch: Partial<NetworkConfig>) => void; reset: () => void }
>((set) => ({
  ...DEFAULT_NETWORK,
  set: (patch) => set(patch),
  reset: () => set(DEFAULT_NETWORK),
}));

export interface SimulateOptions {
  kind?: "query" | "mutation";
  /** Override randomness, mainly for tests. */
  random?: () => number;
}

/**
 * Run a synchronous data operation as if it went over the network: adds
 * latency and optionally fails, so loading, error and rollback paths get
 * exercised without a backend.
 */
export async function simulate<T>(operation: () => T, options: SimulateOptions = {}): Promise<T> {
  const { minLatencyMs, maxLatencyMs, mutationFailureRate, queryFailureRate } =
    networkStore.getState();
  const random = options.random ?? Math.random;
  const latency = minLatencyMs + Math.floor(random() * Math.max(0, maxLatencyMs - minLatencyMs));
  if (latency > 0) await sleep(latency);
  const failureRate = options.kind === "mutation" ? mutationFailureRate : queryFailureRate;
  if (failureRate > 0 && random() < failureRate) {
    throw new ApiError("Service temporarily unavailable (simulated)", 503, "unavailable");
  }
  return operation();
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Something went wrong";
}
