// When a saved schedule has an item's implementation start and its result be there. The bound dates are the same with
// the 80 % durations: the date it is there by even when the work takes longer than typical.
export interface PlannedDates {
  implementationStart: Date;
  result: Date;
  boundImplementationStart: Date;
  boundResult: Date;
  /** A PBI of the current sprint whose result's day, in the work hours' time zone, is after the sprint's finish. */
  late: boolean;
}
