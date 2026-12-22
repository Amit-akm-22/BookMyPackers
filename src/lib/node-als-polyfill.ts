import { AsyncLocalStorage } from "node:async_hooks";

if (typeof globalThis !== "undefined" && !("AsyncLocalStorage" in globalThis)) {
  (globalThis as typeof globalThis & { AsyncLocalStorage?: typeof AsyncLocalStorage }).AsyncLocalStorage =
    AsyncLocalStorage;
}
