// The Tasks page's address as read from the URL (or a remembered copy of it): every part is optional text.
export interface TaskFilterParams {
  kind?: string;
  status?: string;
  pbi?: string;
  range?: string;
  sort?: string;
  page?: string;
  size?: string;
}
