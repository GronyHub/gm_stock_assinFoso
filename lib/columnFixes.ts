// The original columns of the Live list and the To fix task behind each (15 Dec 2026). A column with a fix task already (No group, No SP) keeps its own task and
// law; a column without one gets a general "empty" case, off until the owner turns it on in the column's settings (hold its header, or tap the gear).
//   chip: the key of the fix task in Live's To do list; law: the flag key of the law that holds its points; generic: made by the app, nothing on file yet.
export type ColumnFix = { label: string; chip: string; law?: string; generic?: boolean; what: string; confirm?: string; noFix?: boolean }   // confirm: the key of its periodic "is it right?" check; noFix: a column that is never empty, so only the confirm case applies
export const COLUMN_FIXES: Record<string, ColumnFix> = {
  egrp: { label: 'Group', chip: 'nogrp', law: 'no_group', what: 'An item has no group.', confirm: 'grpok' },
  esp: { label: 'SP (selling price)', chip: 'nosp', law: 'no_sp', what: 'An item has no selling price.', confirm: 'spok' },
  photo: { label: 'Photo', chip: 'nophoto', law: 'nophoto', what: 'An item has no photo.' },
  ptype: { label: 'Type', chip: '', noFix: true, confirm: 'tpok', what: 'Every item has a type (Good or Service), so there is nothing empty to fix.' },
  unit: { label: 'Unit', chip: 'empty_unit', generic: true, what: 'A goods item has no unit name.' },
  upp: { label: 'Per pack', chip: 'empty_upp', generic: true, what: 'A goods item has no units-per-pack figure.' },
  tunit: { label: 'Time/unit', chip: 'empty_tunit', generic: true, what: 'An item has no time-per-unit figure.' },
  gmc: { label: 'GMC type', chip: 'empty_gmc', generic: true, what: 'A goods item has no GMC type chosen (None counts as chosen).' },
  packof: { label: 'From pack', chip: 'empty_packof', generic: true, what: 'An item is not tied to a pack it is derived from.' },
  pack: { label: 'Pack', chip: 'empty_pack', generic: true, what: 'A goods item has no pack size and unit.' },
}
// The settings kept in shop_settings 'column_fixes': existing fix tasks the owner switched off, and generic ones switched on.
export type ConfirmCfg = { on: boolean; days: number; perDay: number }   // days: a confirmation expires after this many (0 = never); perDay: at most this many items to check a day (0 = no limit)
export type ColumnFixCfg = { off: string[]; on: string[]; confirm?: Record<string, ConfirmCfg> }
export const DEFAULT_CONFIRM: Record<string, ConfirmCfg> = { egrp: { on: true, days: 0, perDay: 0 }, esp: { on: true, days: 0, perDay: 0 }, ptype: { on: false, days: 180, perDay: 20 } }
// The Live column each fix task is centred on, by the fix's chip key (shown in the Column column of the Tasks page and in the To do table's left cell).
export const CHIP_COLUMN_LABEL: Record<string, string> = {
  nosp: 'SP', spok: 'SP', nogrp: 'Group', grpok: 'Group', tpok: 'Type', svc: 'Type', due: 'Count', neg: 'Count', over90: 'Count', never: 'Count',
  cost: 'ACP', nocp: 'ACP', acpeq: 'ACP', vcp: 'ACP', loss: 'Net', gain: 'Net', empty: 'Ledger', notes: 'Ledger', dup: 'Item', review: 'Item', alias: 'Alias', nophoto: 'Photo',
  short: 'Left', dead: 'Sold', gmcstock: 'GMC', pack: 'GMC', unlinked: 'Sale', unkqty: 'Sale', below: 'Sale',
}
// The fix tasks and checks that belong to a column: their settings live on the column, not on the task's own card.
export const COLUMN_OF_CHIP: Record<string, string> = { due: 'eint', grpok: 'egrp', spok: 'esp', tpok: 'ptype', ...Object.fromEntries(Object.entries(COLUMN_FIXES).filter(([, f]) => f.chip).map(([k, f]) => [f.chip, k])) }

// The flag law (its key) behind each column's fix task: that law is edited from the column's settings, nowhere else.
export const COLUMN_OF_LAW: Record<string, string> = { ...Object.fromEntries(Object.entries(COLUMN_FIXES).filter(([, f]) => f.law).map(([k, f]) => [f.law as string, k])), group_ok: 'egrp', sp_ok: 'esp', type_ok: 'ptype' }   // the check laws (LS-50 to LS-52) belong to their column too
