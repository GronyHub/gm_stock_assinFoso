'use client'
import ShopChecksPage from '@/components/ShopChecksPage'

// Shop checks, shown on the Properties page (step 1 of moving them there, 2 Jan 2027). The same six pages, ticks and photos as the
// old Shop checks page, so nothing is recorded twice. The old page stays in the menu until Properties has been phone-tested.
export default function PropertyShopChecksSheet({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Shop checks" className="mx-auto flex max-h-[92vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-gray-200 px-3 py-2">
          <p className="min-w-0 flex-1 text-[15px] font-bold">Shop checks</p>
          <button type="button" onClick={onClose} className="shrink-0 rounded-full border border-gray-300 px-3 py-0.5 text-[12px] font-bold text-gray-700">Close</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ShopChecksPage />
        </div>
      </div>
    </div>
  )
}
