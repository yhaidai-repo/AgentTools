export interface CatalogColumn {
  name: string;
  type: string;
  nullable: boolean;
  identity: boolean;
  computed: boolean;
}
