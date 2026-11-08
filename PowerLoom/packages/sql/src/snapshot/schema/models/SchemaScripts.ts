// Both scripts are T-SQL batches separated by lines holding only GO.
export interface SchemaScripts {
  preData: string;
  postData: string;
  warnings: string[];
}
