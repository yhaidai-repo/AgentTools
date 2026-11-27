// When a PBI's or task's implementation starts and its result is there, typical and 80% bound (UTC). late: a PBI of the
// current sprint whose result is after the sprint's finish.
export interface WorkScheduleItemDates {
  pbiId: number | null;
  taskId: string | null;
  implementationStart: string;
  result: string;
  boundImplementationStart: string;
  boundResult: string;
  late: boolean;
}
