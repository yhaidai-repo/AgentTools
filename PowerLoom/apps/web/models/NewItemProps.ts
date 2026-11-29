export interface NewItemProps {
  vault: string;
  /** Opens on the Task pill: the Tasks page's New item. */
  startsAsTask?: boolean;
  cancelHref: string;
  listCrumb: { label: string; href: string };
}
