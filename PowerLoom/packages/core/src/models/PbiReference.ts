// Something related to a PBI that the context lists by reference: ref_read(ref) returns all of it.
export interface PbiReference {
  ref: string;
  kind: string;
  status: string;
  title: string;
}
