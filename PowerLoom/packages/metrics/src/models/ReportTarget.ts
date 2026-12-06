/** Where a sampler posts: PowerLoom's address and its service token (empty where the API doesn't ask for one). */
export interface ReportTarget {
  url: string;
  token: string;
}
