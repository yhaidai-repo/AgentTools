import type sql from "mssql";

let driver: Promise<typeof sql> | undefined;

/** The SQL Server driver, loaded on first use: it brings tedious and the Azure sign-in libraries with it. */
export function loadMssql(): Promise<typeof sql> {
  driver ??= import("mssql").then((module) => module.default);

  return driver;
}
