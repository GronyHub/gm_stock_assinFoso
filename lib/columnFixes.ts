// The original columns of the Live list and the To fix task behind each (15 Dec 2026). A column with a fix task already (No group, No SP) keeps its own task and
// law; a column without one gets a general "empty" case, off until the owner turns it on in the column's settings (hold its header, or tap the gear).
//   chip: the key of the fix task in Live's To do list; law: the flag key of the law that holds its points; generic: made by the app, nothing on file yet.
export type ColumnFix = { label: string; chip: string; law?: string; generic?: boolean; what: string }
export const COLUMN_FIXES: Record<string, ColumnFix> = {
  egrp: { label: 'Group', chip: 'nogrp', law: 'no_group', what: 'An item has no group.' },
  esp: { label: 'SP (selling price)', chip: 'nosp', law: 'no_sp', what: 'An item has no selling price.' },
  unit: { label: 'Unit', chip: 'empty_unit', generic: true, what: 'A goods item has no unit name.' },
  upp: { label: 'Per pack', chip: 'empty_upp', generic: true, what: 'A goods item has no units-per-pack figure.' },
  tunit: { label: 'Time/unit', chip: 'empty_tunit', generic: true, what: 'An item has no time-per-unit figure.' },
  gmc: { label: 'GMC type', chip: 'empty_gmc', generic: true, what: 'A goods item has no GMC type chosen (None counts as chosen).' },
  packof: { label: 'From pack', chip: 'empty_packof', generic: true, what: 'An item is not tied to a pack it is derived from.' },
  pack: { label: 'Pack', chip: 'empty_pack', generic: true, what: 'A goods item has no pack size and unit.' },
}
// The settings kept in shop_settings 'column_fixes': existing fix tasks the owner switched off, and generic ones switched on.
export type ColumnFixCfg = { off: string[]; on: string[] }
