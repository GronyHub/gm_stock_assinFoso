'use client'
import { useState, useEffect } from 'react'

// Manage's left-pane row data + its dynamic (user-added) categories state,
// split out from GronyManageTab.tsx so item/page.tsx can build the merged
// Grony Cash pane and own this state without pulling in (and bundling)
// GronyManageContent's actual content components (ContentPage, TasksView,
// etc.) just to render the list of buttons.
export type ManageView =
  | 'opener' | 'closer'
  | 'advert' | 'audio' | 'audio_status' | 'jingle' | 'equipment' | 'photoshop' | 'whatsapp' | 'facebook' | 'tiktok' | 'youtube' | 'cuttings' | 'video' | 'item_photos' | 'advert_log'
  | 'arrangement' | 'cleanliness' | 'future' | 'customer_display' | 'staff_rules' | 'question_groups' | 'drafts' | 'law_search' | 'prompt_joe'
  | 'repair_works' | 'quality_assurance'
  | 'properties'
  | 'unfortunate_events' | 'security_chk' | 'app_info'
  | 'grony_checks' | 'activity_times' | 'customer_service'
  | 'grony_1' | 'grony_2' | 'grony_3' | 'grony_4' | 'grony_5'
  | 'grony_6' | 'grony_7' | 'grony_8' | 'grony_9' | 'grony_10'

// Simple dated log/checklist categories -- no existing data behind them, so
// each gets a ManageLogPanel (notes + optional photo, viewable as history).
// Staff Display used to be one of these too, but moved to the Team section
// (see STAFF_TEAM_ITEMS in staffViewData.ts) since it's about staff, not
// shop operations -- it's still rendered with a plain ManageLogPanel there,
// just wired up explicitly instead of through this list's catch-all.
export const LOG_CATEGORIES: { key: ManageView; label: string; icon: string }[] = [
  { key: 'arrangement',      label: 'Arrangement',       icon: '🪑' },
  { key: 'cleanliness',      label: 'Cleanliness',       icon: '🧹' },
  { key: 'future',           label: 'Future',            icon: '🔭' },
  { key: 'customer_display', label: 'Customer Display',  icon: '🖼️' },
  { key: 'repair_works',     label: 'Repair Works',      icon: '🔧' },
  { key: 'quality_assurance', label: 'Quality Assurance', icon: '✅' },
]

// Group -> sub-header label for whichever of MANAGE_LIST_ITEMS' rows below
// carry that `group` tag -- see buildPaneRuns in paneOrder.ts for how a
// group's rows get pulled into one labeled run without needing to actually
// sit next to each other in the underlying (reorderable) list.
export const MANAGE_GROUP_LABELS: Record<string, string> = {
  advert: 'Advert',
  Manage: 'Manage',
}

// Icons for manage group headers
export const MANAGE_GROUP_ICONS: Record<string, string> = {
  advert: '📢',
  Manage: '⚙️',
}

// Shop checks: the shop is one unit now (no numbered Grony stations, since the shop is moving), so these are the shop-wide check logs.
// Old numbered-station logs (grony_1..grony_10) are kept in the database as history but are no longer listed.
export const GRONY_CHECKS_ITEMS: { key: ManageView; label: string; icon: string }[] = [
  { key: 'arrangement',      label: 'Arrangement',       icon: '🪑' },
  { key: 'cleanliness',      label: 'Cleanliness',       icon: '🧹' },
  { key: 'customer_display', label: 'Customer Display',  icon: '🖼️' },
  { key: 'repair_works',     label: 'Repair Works',      icon: '🔧' },
  { key: 'security_chk', label: 'Security chk', icon: '🔒' },
]

// Nested sub-items shown only when viewing 'advert' -- these include
// all the audio and photo/video advert pages
export const ADVERT_ITEMS: { key: ManageView; label: string; icon: string }[] = [
  { key: 'audio',           label: 'Audio Adverts',     icon: '🎙️' },
  { key: 'audio_status',    label: 'Advert Status',     icon: '📋' },
  { key: 'equipment',       label: 'Equipment Check',   icon: '🔊' },
  { key: 'photoshop',       label: 'Photoshop',         icon: '🖌️' },
  { key: 'facebook',        label: 'Facebook',          icon: '📘' },
  { key: 'tiktok',          label: 'TikTok',            icon: '🎵' },
  { key: 'whatsapp',        label: 'WhatsApp',          icon: '💬' },
  { key: 'youtube',         label: 'YouTube',           icon: '▶️' },
  { key: 'cuttings',        label: 'Cuttings',          icon: '✂️' },
  { key: 'video',           label: 'Video',             icon: '🎬' },
  { key: 'item_photos',     label: 'Item Photos',       icon: '📷' },
]

// Which LOG_CATEGORIES are NOT nested under grony_checks (the rest are
// included as separate sidebar items)
export const GRONY_CHECKS_KEYS = new Set<ManageView>([
  'arrangement', 'cleanliness', 'customer_display', 'repair_works',
  'grony_1', 'grony_2', 'grony_3', 'grony_4', 'grony_5',
  'grony_6', 'grony_7', 'grony_8', 'grony_9', 'grony_10', 'security_chk',
])

// Which advert items are nested under 'advert' view instead of shown separately
export const ADVERT_KEYS = new Set<ManageView>([
  'audio', 'audio_status', 'equipment', 'photoshop', 'facebook', 'tiktok', 'whatsapp', 'youtube', 'cuttings', 'video', 'item_photos',
])

// Group assignments for remaining LOG_CATEGORIES items (the ones not nested
// under grony_checks). Currently empty since 'future' and 'quality_assurance'
// have no group assignments.
const LOG_CATEGORY_GROUPS: Partial<Record<ManageView, string>> = {}

// The Manage section's fixed contents, top to bottom -- one flat list (still
// one reorderable sequence for ReorderListsPanel). Items nested under
// grony_checks or advert are not here; they're rendered dynamically when that
// view is active (see GRONY_CHECKS_ITEMS and ADVERT_ITEMS). Home/Daily aren't
// here either -- they're the merged pane's shared footer now (see
// PaneHomeDaily in page.tsx).
export const MANAGE_LIST_ITEMS: { key: ManageView; label: string; icon?: string; group?: string }[] = [
  { key: 'staff_rules', label: 'Staff rules', icon: '👥', group: 'Manage' },
  { key: 'question_groups', label: 'Question groups', icon: '🧩', group: 'Manage' },
  { key: 'drafts', label: 'Drafts to approve', icon: '📜', group: 'Manage' },
  { key: 'law_search', label: 'Search tasks and rules', icon: '🔎', group: 'Manage' },
  { key: 'prompt_joe', label: 'Prompt Joe', icon: '🔔', group: 'Manage' },
  { key: 'opener', label: 'Opener', icon: '🌅', group: 'Manage' },
  { key: 'closer', label: 'Closer', icon: '🌙', group: 'Manage' },
  { key: 'grony_checks', label: 'Shop checks', icon: '⚖️', group: 'Manage' },
  { key: 'advert', label: 'Advert', icon: '📢', group: 'Manage' },
  ...LOG_CATEGORIES.filter(c => !GRONY_CHECKS_KEYS.has(c.key) && c.key !== 'future').map(c => ({ key: c.key, label: c.label, icon: c.icon, group: LOG_CATEGORY_GROUPS[c.key] ?? 'Manage' })),
  // 'properties' used to be a row here too -- moved to the Cash pane, right
  // under Expenses (see item/page.tsx), split into its own "Properties at
  // Shop"/"Properties not at Shop" rows. Still a real ManageView (see the
  // type above) and still routed through GronyManageContent -> PropertiesPage
  // exactly as before -- only its pane placement changed, not its content.
  { key: 'unfortunate_events', label: 'Unfortunate Events', icon: '🚨', group: 'Manage' },
  { key: 'app_info', label: 'App info', icon: 'ℹ️', group: 'Manage' },
  { key: 'customer_service', label: 'Customer service', icon: '🤝', group: 'Manage' },
  { key: 'activity_times', label: 'Activity times', icon: '⏱️', group: 'Manage' },
]

export type DynamicCategory = { id: number; label: string }

// The categories that used to live in their own free-form "Added by you"
// pane section (add/remove a category, pick one, see its tabs -- see git
// history) are now just more fixed rows, split between MANAGE_LIST_ITEMS
// above and STAFF_TEAM_ITEMS (Team Payments, see staffViewData.ts) --
// there's no "Added by you" section left at all. A new one means asking to
// have it added as a fixed row, not typing a name into a form.
//
// Each one's actual content -- its manage_category_tabs (logs/notes/tasks,
// still freely add/removable within the category, see DynamicCategoryPage)
// -- is still keyed by the category's real numeric id underneath, not by
// its fixed pane key, so FIXED_CATEGORY_LABELS below maps each fixed key to
// the real manage_categories.label useFixedCategoryIds fetches and resolves
// an id for at runtime. Team Payments' label is still literally "Staff
// Payments" in the database -- only the pane button/page title were
// renamed, not the underlying row, so no data migration was needed for it
// to move into Team.
export const FIXED_CATEGORY_LABELS: Record<string, string> = {
  unfortunate_events: 'Unfortunate Events',
  security_chk: 'Security chk',
  app_info: 'App info',
  team_payments: 'Staff Payments',
}

// Resolves each of FIXED_CATEGORY_LABELS' real manage_categories.id once on
// mount -- shared between GronyManageContent and StaffContent, whichever of
// them needs to render one of these four via DynamicCategoryPage.
export function useFixedCategoryIds(): Record<string, number> {
  const [byLabel, setByLabel] = useState<Record<string, number>>({})
  useEffect(() => {
    fetch('/api/manage-categories').then(r => r.ok ? r.json() : []).then(d => {
      const rows: DynamicCategory[] = Array.isArray(d) ? d : []
      setByLabel(Object.fromEntries(rows.map(r => [r.label, r.id])))
    }).catch(() => {})
  }, [])
  return byLabel
}
