/** The runs and tasks a problem report carries; what is logged about them goes with them, not in its other errors. */
export interface ReportedSubjects {
  runIds: Set<number>;
  taskIds: Set<string>;
}
