import { modelCatalog, type CatalogModel } from "@agenttools/config";

/** A model as people read it: the catalog's label, else the id as recorded (a model the catalog no longer lists). */
export function modelLabelOf(model: string, catalog: CatalogModel[] = modelCatalog()): string {
  return catalog.find((entry) => entry.model === model)?.label ?? model;
}
