// A start that put shipped values over stored ones: which fields and when (ISO time). `edited`: the fields among them the
// user had changed themselves, which the API tells the user about (absent in a note an older version wrote).
export interface ShippedNote {
  fields: string[];
  edited?: string[];
  at: string;
}
