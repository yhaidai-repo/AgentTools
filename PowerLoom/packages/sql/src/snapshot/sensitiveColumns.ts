import type { CatalogColumn } from "./models/CatalogColumn";

const TEXT_TYPES = new Set(["char", "varchar", "nchar", "nvarchar", "text", "ntext", "varbinary", "binary"]);
// Names of columns that hold a way in: they must never be copied as they are without a rule that says so.
const SECRET_NAME = /pass(word|wd)|secret|api_?key|activation_?key|reset_?key|access_?key|^key$|credential|token|ssn|(^|[a-z])pin$|hash/i;
// Names of columns that hold a person's details: copied as they are, they are only worth a warning.
const PERSONAL_NAME = /e_?mail|phone|first_?name|last_?name|birth|address|zip/i;

export function secretColumns(columns: CatalogColumn[]): CatalogColumn[] {
  return columns.filter((column) => isText(column) && SECRET_NAME.test(column.name));
}

export function personalColumns(columns: CatalogColumn[]): CatalogColumn[] {
  return columns.filter((column) => isText(column) && PERSONAL_NAME.test(column.name));
}

function isText(column: CatalogColumn): boolean {
  return TEXT_TYPES.has(column.type);
}
