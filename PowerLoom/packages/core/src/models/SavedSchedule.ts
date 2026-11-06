export interface SavedSchedule {
  id: number;
  name: string;
  cron: string;
  enabled: boolean;
  flowId: string | null;
}
