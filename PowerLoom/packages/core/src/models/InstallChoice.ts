// An app or option the release offers that this install was never asked about (the update popup lists them beside Update): its
// name as install.ps1 knows it, the title shown, its kind (app, option or host) and whether the install already has it, which
// starts its box ticked (user decision 2026-12-01).
export interface InstallChoice {
  name: string;
  title: string;
  kind: string;
  installed?: boolean;
}
