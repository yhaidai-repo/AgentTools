export type ServiceBus = typeof import("@azure/service-bus");

let library: Promise<ServiceBus> | undefined;

/** The Service Bus SDK, loaded on first use: most processes never peek a queue. */
export function loadServiceBus(): Promise<ServiceBus> {
  library ??= import("@azure/service-bus");

  return library;
}
