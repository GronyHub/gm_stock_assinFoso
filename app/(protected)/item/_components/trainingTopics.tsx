'use client'

import { useMemo, useState, useEffect, type ReactNode, Fragment } from 'react'

/* -- tiny visual aids -- recreate the real colors/icons/labels used on the
   actual page, without depending on live data (this modal has none) -- */
function MiniBanner({ text, bg }: { text: string; bg: string }) {
  return (
    <span className={`inline-block px-2 py-0.5 rounded text-[12px] font-extrabold text-white tracking-wide ${bg}`}>
      {text}
    </span>
  )
}
function MiniPill({ text, tone = 'gray' }: { text: string; tone?: 'blue' | 'gray' | 'indigo' }) {
  const cls = tone === 'blue' ? 'bg-blue-600 text-white' : tone === 'indigo' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'
  return <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold ${cls}`}>{text}</span>
}
function MiniIconBtn({ children, tone = 'gray' }: { children: ReactNode; tone?: 'gray' | 'blue' | 'purple' | 'red' }) {
  const cls = tone === 'blue' ? 'bg-blue-600 text-white' : tone === 'purple' ? 'bg-purple-600 text-white' : tone === 'red' ? 'bg-red-600 text-white' : 'bg-gray-100 text-gray-600'
  return <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${cls}`}>{children}</span>
}
function Callout({ kind = 'tip', children }: { kind?: 'tip' | 'warn'; children: ReactNode }) {
  const cls = kind === 'warn' ? 'bg-red-50 border-red-200 text-red-800' : 'bg-blue-50 border-blue-200 text-blue-800'
  return <p className={`text-xs rounded-lg border px-3 py-2 ${cls}`}>{children}</p>
}
function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-1.5 list-decimal list-inside marker:font-bold marker:text-gray-400">
      {items.map((it, i) => <li key={i} className="text-sm text-gray-700">{it}</li>)}
    </ol>
  )
}

export type Topic = {
  id: string
  title: string
  group: string
  keywords: string
  body: ReactNode
  type?: 'help' | 'law' | 'task'
  lawId?: number
  display_in_carousel?: boolean
  carousel_message?: string | null
  carousel_order?: number | null
  carousel_type?: 'help' | 'law' | 'announcement'
}

type Law = {
  scope_key?: string
  id: number
  text: string
  created_at: string
  display_in_carousel?: boolean
  carousel_message?: string | null
  carousel_order?: number | null
  carousel_type?: 'help' | 'law' | 'announcement'
}

type Task = {
  id: number
  title: string
  notes?: string
  done: boolean
  created_by: string
  created_at: string
  assigned_to?: string
  submenu?: string
}

export const TOPICS: Topic[] = [
  {
    id: 'app-layout',
    title: 'How is the app laid out?',
    group: 'Getting Started',
    keywords: 'layout navigation bottom bar waiting done new sale manage more strip phone',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">On a phone, five buttons run along the bottom. The buttons you can use depend on your role; staff only see their own.</p>
        <ul className="space-y-1.5 text-sm text-gray-700 list-disc list-inside">
          <li><strong>Me</strong> -- what to do now, tile by tile, with your own card and today&apos;s numbers. Tick a task when it is done.</li>
          <li><strong>Done</strong> -- the record of what was done today, with filters for type, person, day and activity.</li>
          <li><strong>New sale (+)</strong> -- record a sale. The strip along the top has Sales Log, Customers, Item 360, Bills, Expenses, P&amp;L, Losses and Analytics.</li>
          <li><strong>Manage</strong> (owner, Joe and managers) -- the team, laws, times, rota, penalty points, the Manage sections, adverts and shop checks, each as its own tab.</li>
          <li><strong>More</strong> -- Settings and Sign out.</li>
        </ul>
      </div>
    ),
  },
  {
    id: 'onboard-staff',
    title: 'How do I onboard a new or returning staff member?',
    group: 'Team onboarding',
    keywords: 'onboard onboarding new staff starter induction first shift rehire returning joined hire contract course clock in checklist',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Everyone follows the same path. Joe or the owner does the steps; the new person does their own acceptance and quizzes. Work through the steps in order before the first shift.</p>
        <ol className="space-y-2 text-sm text-gray-700 list-decimal list-inside">
          <li><strong>Add the person</strong> to the staff list and their Positions. A new person must be in the list before they appear on Me, shares and targets.</li>
          <li><strong>Start the Starter checklist.</strong> Open the person from Team, then their Profile (the HR record). Tap <em>Start the Starter checklist</em>. This creates the induction list (shop tour and safety, clocking in, dress code, company laws, selling, cash, customer care, machines, prices, penalty points, contract, ID and guarantor) and enrols the person.</li>
          <li><strong>Choose the first-shift items.</strong> In the same Profile, open <em>Choose the first-shift items</em>. Items ticked there must be done before the person can clock in. The defaults are shop tour and safety, clocking in, dress code, company laws, signed contract, and copy of ID and guarantor.</li>
          <li><strong>Contract and ID.</strong> Team, then Contract, to read the conditions of service and send the contract. Record the ID and guarantor copy and any expiry dates under <em>ID and contract dates</em>.</li>
          <li><strong>Walk through the course.</strong> Training, then Session. For each topic, teach it and tick <em>Taught</em>, then have the person do it and tick <em>Practised</em>.</li>
          <li><strong>Read the rules and pass the quizzes.</strong> Rules lists the company laws; each category has a quiz. Results are kept for each person.</li>
          <li><strong>Set skill levels.</strong> In Training records, set each skill from not yet, to learning, to can do it, to can teach it.</li>
          <li><strong>Tick the induction items</strong> as each is done. The Starter line shows what is still missing.</li>
        </ol>
        <Callout kind="warn">Clock-in is held until every first-shift item is ticked. The owner and managers are never held. Only people enrolled in the Starter checklist are held, so existing staff are not affected.</Callout>
        <p className="text-sm text-gray-700"><strong>Returning staff:</strong> the same steps. If their old induction list is still there, check it first. Any item still unticked will hold their clock-in, so tick what they have already done, or take an item off the first-shift list if it no longer applies.</p>
        <Callout>Not built yet: a written responsibilities and dos and don&apos;ts page for each role, and one list showing every person&apos;s starter progress. Until then, Joe checks each person&apos;s HR record.</Callout>
      </div>
    ),
  },
  {
    id: 'biz-pane',
    title: "What's inside Biz?",
    group: 'Getting Started',
    keywords: 'biz cash manage team pane sidebar items purchase orders vendors cab customers opener closer grony checks advert staff members payslips profile settings',
    body: (
      <div className="space-y-2">
        <p className="text-sm text-gray-700">What each button is for:</p>
        <div className="border border-gray-200 rounded-lg p-2"><p className="text-xs font-bold text-gray-800">Live</p><p className="text-[12px] text-gray-500 mt-0.5">Tap a sale as it happens, find an item, fix its details.</p></div>
        <div className="border border-gray-200 rounded-lg p-2"><p className="text-xs font-bold text-gray-800">Sales Log</p><p className="text-[12px] text-gray-500 mt-0.5">Every sale by day, receipts, undo a wrong tap.</p></div>
        <div className="border border-gray-200 rounded-lg p-2"><p className="text-xs font-bold text-gray-800">Counts</p><p className="text-[12px] text-gray-500 mt-0.5">Count what is on the shelf; records and history.</p></div>
        <div className="border border-gray-200 rounded-lg p-2"><p className="text-xs font-bold text-gray-800">Item 360</p><p className="text-[12px] text-gray-500 mt-0.5">Everything about one item in one place.</p></div>
        <div className="border border-gray-200 rounded-lg p-2"><p className="text-xs font-bold text-gray-800">Losses and Analytics</p><p className="text-[12px] text-gray-500 mt-0.5">Where stock is lost, and what sells least.</p></div>
        <div className="border border-gray-200 rounded-lg p-2"><p className="text-xs font-bold text-gray-800">Customers</p><p className="text-[12px] text-gray-500 mt-0.5">Register and find customers and their receipts.</p></div>
      </div>
    ),
  },
  {
    id: 'home-feed',
    title: "Where's the news feed?",
    group: 'Getting Started',
    keywords: 'home feed announcements photos voice notes news',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Tap <strong>Shop</strong> in the sidebar; it opens on <strong>Done</strong>, the record of what was done today: a read-only feed of announcements and the activity log.</p>
      </div>
    ),
  },
  {
    id: 'clocking-in-out',
    title: 'How do I clock in/out, and who are the Opener and Closer?',
    group: 'Getting Started',
    keywords: 'clock in out opener closer gps location closing report time break',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Clock in once a day, at the shop, with GPS on. The time is the app's own clock. Writing a time 30 or more minutes earlier than now is a violation (every 5th costs 1 point). No GPS: your time waits for the manager's CCTV check. You can record sales and tick tasks only while clocked in.</p>
        <ul className="space-y-1.5 text-sm text-gray-700 list-disc list-inside">
          <li><strong>Opener</strong> -- whoever clocks in earliest that day.</li>
          <li><strong>Closer</strong> -- whoever is last to clock out. When anyone clocks out while others are still clocked in, they must answer &lsquo;Is any of the following staff still at the shop?&rsquo;. The Closer answers the closing questions from Me. At 7pm anyone still clocked in is asked &lsquo;Are you still at the shop?&rsquo;.</li>
          <li><strong>Take a Break</strong> -- once clocked in, tap it to show a red dot on the staff bar. It does not clock you out or change your worked time.</li>
        </ul>
      </div>
    ),
  },
  {
    id: 'daily-checklist-how',
    title: 'Me: what to do and when',
    group: 'Getting Started',
    keywords: 'daily checklist tiles now late tick photo question persons minutes clock in',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Tap <strong>Me</strong> at the bottom of the screen. Each small tile is one job. The <strong>Now</strong> box shows what is due this minute; late tasks turn red on screen.</p>
        <ul className="space-y-1.5 text-sm text-gray-700 list-disc list-inside">
          <li>You can only tick tiles once you are <strong>clocked in</strong>. The day starts at the first clock-in.</li>
          <li>Tap a tile to see what it means and how to do it before you confirm.</li>
          <li>Some tiles ask for a photo, a yes/no question, or ticking each person at work. Do exactly what it asks.</li>
          <li>The minutes on a tile count as worked time. Missing a job can cost penalty points.</li>
        </ul>
        <Callout>Every tile comes from a task or rule in Tasks and rules. Read the task or rule to see why it exists.</Callout>
      </div>
    ),
  },
  {
    id: 'company-laws-how',
    title: 'Tasks and rules, videos, the daily question and penalty points',
    group: 'Getting Started',
    keywords: 'company tasks and rules categories video question quiz penalty points sanction suspension pilot',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Open <strong>Tasks and rules</strong> in the Shop and tap a category. Each tile has a video; watch it to the end within 7 days (unwatched videos are shown after login). Every day you get one question from the laws; a wrong answer shows the law and its video. The laws are in force for everyone; nobody signs them.</p>
        <p className="text-sm text-gray-700">Breaking a law costs penalty points. 20 points is a 3-day suspension, 30 is a week, and 50 is dismissal. Points start counting on the date shown on the Penalty Points page (until then they are a pilot and reset), and each clean week takes 5 points off. The owner approves every sanction.</p>
      </div>
    ),
  },
  {
    id: 'customers-how',
    title: 'Customers: find, register and rate',
    group: 'Getting Started',
    keywords: 'customers register whatsapp receipts rating',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Open <strong>Customers</strong> in the sidebar to find someone by name or number, see their receipts, or register a new customer. Follow the Customers &amp; WhatsApp laws when you save a number or send a message.</p>
        <p className="text-sm text-gray-700">After a sale, the customer can rate your service from a link. Your rating shows on your Profile.</p>
      </div>
    ),
  },
  {
    id: 'item-360-how',
    title: 'Item 360 and Losses',
    group: 'Getting Started',
    keywords: 'item 360 losses loss by date loss by items analytics least sales',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700"><strong>Item 360</strong> shows one item's sales, stock, counts and price history on one screen. <strong>Losses</strong> opens Loss by Date and Loss by Item; <strong>Analytics</strong> shows the services and goods that sell least and the goods unbought longest.</p>
      </div>
    ),
  },
  {
    id: 'staff-roles',
    title: 'What are the staff roles?',
    group: 'Getting Started',
    keywords: 'roles staff manager owner permissions access',
    body: (
      <div className="space-y-3">
        <ul className="space-y-1.5 text-sm text-gray-700 list-disc list-inside">
          <li><strong>Staff</strong> -- the shop team. You use Me, Live, the Sales Log, Customers, Counts, Item 360, Losses, Analytics, the Shop (Done, Laws, Times), How To, your own Payslips and your own Profile.</li>
          <li><strong>Owner</strong> (Grony) -- sees everything, including bills, expenses, purchase orders, vendors, P&amp;L, CAB, penalties and approvals. <strong>Joe</strong> (manager) has the same pages and decides sanctions for the other staff; Grony decides for Joe. Nobody decides their own.</li>
        </ul>
        <Callout>Anything you cannot see is not part of your job in the app. If you think you need it, ask Joe.</Callout>
      </div>
    ),
  },
  {
    id: 'overview',
    title: 'What is Live, and where is everything?',
    group: 'Getting Started',
    keywords: 'overview tabs switch live log sales bills count mode',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Live is where every walk-in sale is recorded, one item at a time, as it happens -- instead of writing a receipt out at the end of the day. It opens from the <strong>Live</strong> button in the sidebar.</p>
        <p className="text-sm text-gray-700">Related things have their own sidebar buttons. They all work on the same data:</p>
        <div className="grid grid-cols-2 gap-2">
          {[
            { p: 'Live', d: 'The tap-to-sell grid -- the main screen you spend most of your time on.' },
            { p: 'Sales Log', d: 'Every sale you have tapped, by day, with receipts. Fix a mistake here.' },
            { p: 'Counts', d: 'What is due to be counted, count records and history.' },
            { p: 'Item 360', d: 'Everything about one item in one place.' },
            { p: 'Customers', d: 'Register and find customers and their receipts.' },
            { p: 'Losses / Analytics', d: 'Where stock is lost and what sells least.' },
          ].map(r => (
            <div key={r.p} className="border border-gray-200 rounded-lg p-2">
              <MiniPill text={r.p} tone={r.p === 'Live' ? 'blue' : 'gray'} />
              <p className="text-[12px] text-gray-500 mt-1">{r.d}</p>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: 'tapping-a-sale',
    title: 'How to record a walk-in sale',
    group: 'Live',
    keywords: 'tap sale record wic quantity price sell customer qty checkmark inline card',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Every item card has its own <strong>Qty</strong> and <strong>Price</strong> boxes right on it -- no need to open anything first.</p>
        <Steps items={[
          <>Find the item in the grid (use the search box or the type/group filters if the list is long).</>,
          <>Tap the <strong>Qty</strong> box on its card and type how many were sold. The <strong>Price</strong> box is already filled in with the normal selling price -- only change it if this sale is at a different price.</>,
          <>A red <strong>✓</strong> appears next to the boxes once you've typed a quantity -- tap it to record the sale.</>,
        ]} />
        <p className="text-sm text-gray-700">Every walk-in sale you tap this way lands on <strong>one combined receipt for the day</strong> -- you don't need to open a separate receipt per customer.</p>
        <Callout>Tapping the item <strong>name</strong> instead of the boxes opens its full details (price history, stock, edit) -- that's the only thing that still opens a separate screen.</Callout>
      </div>
    ),
  },
  {
    id: 'wic-vs-gmc',
    title: 'What does the WIC / GMC switch mean?',
    group: 'Live',
    keywords: 'wic gmc internal use grony multimedia toggle switch customer',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Next to the search box is a toggle button showing <MiniPill text="WIC" tone="blue" /> or <MiniPill text="GMC" tone="indigo" />:</p>
        <ul className="space-y-2 text-sm text-gray-700 list-disc list-inside">
          <li><strong>WIC</strong> (Walk-In Customer) -- the normal mode. Every tap here is a real sale, counted in revenue.</li>
          <li><strong>GMC</strong> (Grony Multimedia as Customer) -- for stock the shop takes for its <strong>own internal use</strong>, not a real sale. It is excluded from revenue and profit, and it is how the system explains stock that left the shelf without a walk-in sale (e.g. taking a pack of paper to print in-house). Tapping this shows a loud red warning banner across the top the whole time GMC is selected, precisely so it is hard to leave on by accident.</li>
        </ul>
        <Callout kind="warn">Only use GMC for genuine internal use. A GMC tap that should have been a real sale under-reports revenue; a real sale tapped as GMC does the same in reverse.</Callout>
        <p className="text-sm text-gray-700">While GMC is selected, the grid shows only goods with stock on hand. Services and 'GMC only, no service' items cannot be taken from here.</p>
      </div>
    ),
  },
  {
    id: 'custom-quantity',
    title: 'Selling a quantity that is not a preset button',
    group: 'Live',
    keywords: 'custom quantity amount preset number type',
    body: (
      <p className="text-sm text-gray-700">The Qty box on each card is a plain number field -- type any amount, it does not have to match a suggested quantity. There is no separate "custom" mode or preset buttons; you always type the exact quantity being sold.</p>
    ),
  },
  {
    id: 'undo-a-tap',
    title: 'How to undo a tap (fix a mistake)',
    group: 'Live',
    keywords: 'undo mistake wrong tap delete remove cancel',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Tapped the wrong item, or the wrong quantity? Open <strong>Sales Log</strong> from the sidebar, find the tap in today's list, and undo it there.</p>
        <Callout>Undoing does not delete history -- the tap stays visible in the Sales Log, just crossed out and excluded from the day total, so there is always a record of what was corrected and when.</Callout>
      </div>
    ),
  },
  {
    id: 'pack-items-gmc-only',
    title: 'Pack items and GMC-only conversions',
    group: 'Item settings',
    keywords: 'pack item gmc only conversion single units photo paper ream',
    body: (
      <div className="space-y-4">
        <p className="text-sm text-gray-700"><strong>Pack items</strong> are items sold as a container of smaller units (e.g. a ream of photo paper, a case of pens). When you set up a pack item, you configure how many singles it contains, and what the single-unit item is called.</p>

        <div className="space-y-2">
          <p className="text-sm text-gray-700"><strong>How pack conversions work:</strong></p>
          <Steps items={[
            <>You buy a pack (e.g. 1 ream of photo paper). The pack stock goes +1.</>,
            <>You GMC the pack -- the system knows a pack always converts to its singles, so it automatically credits the singles item instead (e.g. +500 sheets of photo paper). The pack stock goes back down by 1 (so the purchase is undone), and the singles inventory grows.</>,
            <>You can now sell the singles individually without ever buying a pack per sale -- the inventory is already there, and GMC-ing the pack was how it got there.</>,
          ]} />
        </div>

        <Callout>
          <strong>Example:</strong> Photo paper ream (pack) <strong>converts to</strong> 500 sheets (singles). Buy a ream → GMC the ream → 500 sheets are credited automatically. Sell sheets one at a time; never need to buy another ream until inventory runs out.
        </Callout>

        <div className="space-y-2">
          <p className="text-sm text-gray-700"><strong>GMC-only items:</strong></p>
          <p className="text-sm text-gray-700">Some items are marked as "GMC only, no service" -- these can <strong>never</strong> be bought directly, and can only exist in stock as credits from pack conversions. Examples: individual sheets that come from a ream, individual pieces from a bulk pack.</p>
          <p className="text-sm text-gray-700">If you try to GMC one of these items directly (or buy one in a bill), the system blocks it and tells you to GMC the pack instead.</p>
        </div>

        <div className="space-y-2">
          <p className="text-sm text-gray-700"><strong>Why this matters:</strong></p>
          <ul className="space-y-1 text-sm text-gray-700 list-disc list-inside">
            <li>It prevents inventory chaos -- GMC-only items <strong>must</strong> flow through their pack conversion, keeping stock numbers consistent and traceable.</li>
            <li>Pack conversions are the single source of truth for how many singles came in.</li>
            <li>If stock of a singles item does not add up, look at the pack GMC history to find where they came from (or did not).</li>
          </ul>
        </div>
      </div>
    ),
  },
  {
    id: 'item-filter',
    title: 'Using the item filter (Loss / Gain / Low SOH / count cadence)',
    group: 'Live',
    keywords: 'filter dropdown loss gain soh stock daily every days dormant not counted find',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">The <strong>Filter</strong> dropdown narrows the grid down to items that need attention, without leaving Live:</p>
        <ul className="space-y-1 text-sm text-gray-700 list-disc list-inside">
          <li><strong>Loss / Gain</strong> -- items whose last count came up short or over.</li>
          <li><strong>Low SOH</strong> -- items sitting at zero or negative stock.</li>
          <li><strong>Daily, Every 3d/7d/15d/30d/45d, Dormant, Not counted</strong> -- one option per count cadence actually in use, so you can jump straight to "everything due every 15 days" and so on.</li>
        </ul>
        <p className="text-sm text-gray-700">Pick <strong>Filter: All items</strong> to clear it.</p>
      </div>
    ),
  },
  {
    id: 'type-group-filter',
    title: 'The type and group filters',
    group: 'Live',
    keywords: 'type goods services group filter narrow',
    body: (
      <p className="text-sm text-gray-700"><strong>All types / Goods / Services</strong> narrows the grid to physical stock items or service items only. <strong>All groups</strong> narrows it to one category (e.g. "Stationery", "Printing") -- useful once the catalogue gets long.</p>
    ),
  },
  {
    id: 'search-pick-item',
    title: 'Searching for and picking a specific item',
    group: 'Live',
    keywords: 'search find pick item box magnifying',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Type into the search box to jump straight to an item by name. Selecting a result from the dropdown pins the grid to show <strong>only</strong> that item -- handy on a small screen, or when you already know exactly what you are looking for.</p>
        <p className="text-sm text-gray-700">Clear the picked item with the <MiniIconBtn tone="blue">✕</MiniIconBtn> button next to the search box to go back to the full grid.</p>
      </div>
    ),
  },
  {
    id: 'edit-item',
    title: 'How to edit an item details',
    group: 'Item settings',
    keywords: 'edit item name price cost group unit conversion save change',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Tap an item to open its sheet, then <strong>Edit</strong>. From there you can change:</p>
        <ul className="space-y-1 text-sm text-gray-700 list-disc list-inside">
          <li><strong>Item name</strong> and <strong>Group</strong> (pick an existing group or type a new one).</li>
          <li><strong>Selling price</strong> and <strong>Cost price</strong>.</li>
          <li><strong>Units per pack</strong> and <strong>Unit name</strong> -- for items sold as packs of smaller units (e.g. a pack of photo paper).</li>
          <li>What this item <strong>converts to</strong> -- for a pack item, GMC-ing it credits its singles item; for a service, selling it deducts from the goods item it consumes.</li>
          <li><strong>Count settings</strong> (see "Changing how often an item is counted" and "Excluding an item from counts" below).</li>
        </ul>
        <p className="text-sm text-gray-700">Save applies immediately -- you do not need to leave the sheet.</p>
        <Callout>Only Grony and Joe can delete an item, and only when it has no sales, bills or count history. Otherwise merge it into another item.</Callout>
      </div>
    ),
  },
  {
    id: 'count-cadence',
    title: 'Changing how often an item is counted',
    group: 'Item settings',
    keywords: 'count every days cadence daily automatic 3 7 15 30 45 interval frequency',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">In the item Edit sheet, under Stock counts, the <strong>Count every</strong> dropdown sets how often this specific item should be counted:</p>
        <ul className="space-y-1 text-sm text-gray-700 list-disc list-inside">
          <li><strong>Automatic</strong> (default) -- the system decides based on the item own history (sold via GMC → every 7 days; otherwise every 15 or 30 days depending on how steady its counts have been).</li>
          <li><strong>Daily, Every 3/7/15/30/45 Days</strong> -- a fixed cadence you choose.</li>
          <li><strong>Other...</strong> -- type any other number of days.</li>
        </ul>
        <p className="text-sm text-gray-700">The "Currently: ..." line above the dropdown shows what the item is actually resolving to right now, so you can tell whether it is already doing what you want before changing anything.</p>
      </div>
    ),
  },
  {
    id: 'exclude-from-counts',
    title: 'Excluding an item from counts entirely',
    group: 'Item settings',
    keywords: 'exclude count stop discontinued reason zero stock never',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">For stock that is genuinely gone for good (discontinued, off the market), tick <strong>Exclude from counts entirely</strong> in the item Edit sheet. You will need to give a reason (pick one, or choose "Other..." to type your own).</p>
        <Callout kind="warn">This only takes effect once the item stock is at exactly 0 -- if it still shows stock, bring it to zero first (a count, or a sale/bill that clears it out), then exclude it. This stops an item that still has real stock on the shelf from silently disappearing from every count queue.</Callout>
      </div>
    ),
  },
  {
    id: 'log-tab',
    title: 'The Sales Log',
    group: 'Sales Log and Receipts',
    keywords: 'log history taps today past days list sales sale',
    body: (
      <p className="text-sm text-gray-700">Open <strong>Sales Log</strong> from the sidebar to see every sale you have tapped, grouped by date, most recent day first. Use it to double-check today's sales against your cash total, review a past day, find a receipt, or undo a tap that was not caught right away.</p>
    ),
  },
  {
    id: 'sales-tab',
    title: 'Receipts and customers',
    group: 'Sales Log and Receipts',
    keywords: 'sales receipts list classic customer named',
    body: <p className="text-sm text-gray-700">Receipts are found in the <strong>Sales Log</strong> (each day's receipts) and inside each customer's details in <strong>Customers</strong>. Several items for one customer go through one basket and one receipt; a receipt is never typed by hand.</p>,
  },
  {
    id: 'bills-tab',
    title: 'The Bills tab',
    group: 'Sales Log and Receipts',
    keywords: 'bills purchase restock new bill vendor',
    body: <p className="text-sm text-gray-700">Lists recorded bills (restocks/purchases) and includes a New Bill form. A bill is what brings stock back onto the shelf and is one of the records the count-reconciliation math checks against.</p>,
  },
  {
    id: 'count-tab-overview',
    title: 'Counts: interval buckets',
    group: 'Counts',
    keywords: 'count tab daily every dormant not counted bucket list',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">The row of pill buttons at the top of the Counts page (Daily, Every 3d/7d/15d/30d/45d, Dormant, Not counted) each show the plain list of items on that cadence -- no due/overdue urgency here, just "which items are on which schedule."</p>
        <p className="text-sm text-gray-700"><strong>Dormant</strong> means an item last two counts both came back at zero with no bill since -- it is dropped out of the regular count rotation until a new bill brings stock back in, so it does not keep nagging for a count of nothing.</p>
      </div>
    ),
  },
  {
    id: 'count-records',
    title: 'Count Records: the full count history',
    group: 'Counts',
    keywords: 'count records history table time expected loss gain edit delete columns',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">This is the first view of the Counts page -- every count ever entered, newest day first, with: Item, Group, Qty counted, <strong>Exp</strong> (what the records expected), <strong>Loss/Gain</strong> (the difference -- red for a loss, amber for a gain), Time, who counted it (By), Source, and Notes.</p>
        <p className="text-sm text-gray-700">Use <strong>Edit</strong> on a row to correct a mistyped quantity or note. <strong>Del</strong> (where visible -- owner-level only) removes a count record entirely.</p>
        <Callout>Time counts: on the day of a count, a bill received or a sale made after the count time belongs to the next count, not this one (since 14 Dec 2026). A loss or gain you do not understand? See "Loss or gain on a count: what to check and how to clear it".</Callout>
        <Callout>This table doubles as the old "Loss by Date" feed -- use the All/Losses/Gains filter and the search box above it to narrow down to just the discrepancies, and the period-summary strip (All-Time/Yesterday/Week/Month/Year) for a quick loss total at a glance.</Callout>
      </div>
    ),
  },
  {
    id: 'loss-gain-fix',
    title: 'Loss or gain on a count: what to check and how to clear it',
    group: 'Counts',
    keywords: 'loss gain count expected wrong false mismatch bill received after count sale wrong item recount edit reason damaged miscount fix cancel net zero',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700"><strong>How the figure is worked out.</strong> Expected = the last count, plus bills received and packs opened (GMC), minus sales and service use, up to the time of this count. On the day of a count, only what was entered <strong>before</strong> the count time is included: a bill received, or a sale tapped, after you counted belongs to the <strong>next</strong> count. The time that counts is the time it was entered in the app (for an order, the time it was marked received).</p>
        <p className="text-sm font-bold text-gray-900">When a count shows a loss or gain, check in this order:</p>
        <Steps items={[
          <span key="1"><strong>Did something arrive or sell near the count time?</strong> Open the item in Item 360 and compare the time of the count with the time of the bill or sale. If the bill was entered after the count, the stock is right and the loss is not real: nothing to fix.</span>,
          <span key="2"><strong>Was a bill entered late, or not at all?</strong> Goods that arrived but were never entered make a loss; enter the bill with its true date. Enter bills when the goods arrive, so the time is right.</span>,
          <span key="3"><strong>Was a sale tapped on the wrong item?</strong> For example the 250g toner refill instead of the 500g. Look at that item and its look-alike for sales in the days before the count. Use Undo on the wrong tap, then tap the right item.</span>,
          <span key="4"><strong>Recount.</strong> If you are not sure, count again. A miscount is the most common cause of a gain of 1 or a loss of 1.</span>,
          <span key="5"><strong>Still a real difference?</strong> Give the true reason when asked (damaged, taken for the shop, expired). That is the record of what happened, and it needs no other fix.</span>,
        ]} />
        <p className="text-sm text-gray-700"><strong>A gain of 1 in one count and a loss of 1 in the next.</strong> They usually cancel: one unit was wrongly missing from the records, then it went (damaged, used, or sold). Check the sales between the two counts for a wrong tap. If you cannot find a cause, the net is zero, so you can leave both as they are.</p>
        <p className="text-sm text-gray-700"><strong>Editing a count.</strong> Use Edit on the count only to correct a typing mistake or a real miscount, and give the reason. Do not change a count only to make a loss or gain disappear: the record of what happened is lost with it. Deleting a count is for owner-level people only.</p>
        <Callout>Example: Bino counted 2 packs of A3 260g Double at 2:55pm. The 24 packs were marked received at 2:57pm, two minutes later. Stock on hand is 26 and there is no loss. Before 14 Dec 2026 the app judged by date only and showed a loss of 24.</Callout>
        <Callout kind="warn">Opening a new pack (GMC pack reset) sets the count itself, so on the day of a reset the day alone is used, not the time.</Callout>
      </div>
    ),
  },
  {
    id: 'count-history',
    title: 'Count History',
    group: 'Counts',
    keywords: 'count history audit log who edited deleted',
    body: <p className="text-sm text-gray-700">The audit log of count-related actions -- who counted, edited, or deleted what, and when. Use this to trace back a change that does not match what you expected in Count Records.</p>,
  },
  {
    id: 'analytics',
    title: 'Analytics',
    group: 'Everywhere',
    keywords: 'analytics chart graph trend button icon',
    body: <p className="text-sm text-gray-700">Swaps the current list for charts/trends built from the same data -- charts the lists on Live, the Sales Log and Counts. The sidebar also has an <strong>Analytics</strong> button with ready-made views such as the least sold goods and services. Tap it again to go back to the normal list.</p>,
  },
  {
    id: 'laws-flags',
    title: 'The fix tasks and rules icon',
    group: 'Everywhere',
    keywords: 'tasks and rules fix tasks rules violations panel scale icon',
    body: <p className="text-sm text-gray-700">Flags are on the Flags page in the sidebar (managers). The manager makes sure at least 5 are fixed a day, starting with Negative Stock.</p>,
  },
  {
    id: 'large-screen',
    title: 'Large screen mode',
    group: 'Everywhere',
    keywords: 'large screen expand full exit close button',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">The <MiniIconBtn>⤢</MiniIconBtn> button expands Live to fill the whole screen, hiding the surrounding page -- useful on a small window. A small floating <MiniIconBtn tone="red">✕</MiniIconBtn> button appears in the top-right corner while expanded; tap it to exit back to the normal layout.</p>
      </div>
    ),
  },
  {
    id: 'data-delay',
    title: 'Why do some numbers take a while to update?',
    group: 'Good to Know',
    keywords: 'slow delay refresh update stale cache wait hours cost data not updating frozen stuck',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">To keep the app affordable to run, some screens now show data that can be <strong>up to 2 hours old</strong> instead of updating the instant something changes. This was done deliberately -- it does not mean something is broken.</p>

        <div className="space-y-2">
          <p className="text-sm text-gray-800 font-semibold">Always instant, no matter what:</p>
          <ul className="space-y-1 text-sm text-gray-700 list-disc list-inside">
            <li>Tapping a sale</li>
            <li>Recording a stock count</li>
            <li>Editing an item</li>
            <li>The "COUNT NOW" list you actually work through -- it shrinks in real time as you count, even though the badge below might not</li>
          </ul>
        </div>

        <div className="space-y-2">
          <p className="text-sm text-gray-800 font-semibold">Can lag up to 2 hours:</p>
          <ul className="space-y-1 text-sm text-gray-700 list-disc list-inside">
            <li>Loss summaries</li>
            <li>Count Records list</li>
            <li>Overdue / 7-day / daily count badges (the small numbers, not the actual work list)</li>
            <li>Personal ledger</li>
            <li>Items list, groups filter</li>
            <li>Bills, Sales, Purchase Orders, Expenses lists</li>
          </ul>
        </div>

        <Callout>If a number looks off, it is most likely just waiting for its next refresh -- nothing was lost, and what you entered is already safely saved. Refreshing the page will not speed it up (the delay is on the server, not your device). If it still looks wrong after a couple of hours, tell a manager.</Callout>
      </div>
    ),
  },
  {
    id: 'glossary',
    title: 'Glossary: SOH, SP, CP, WIC, GMC, Expected, and more',
    group: 'Glossary',
    keywords: 'glossary meaning terms soh sp cp wic gmc expected soh definitions abbreviations',
    body: (
      <div className="space-y-1.5">
        {[
          ['SOH', 'Stock On Hand -- how much of this item the records say should be on the shelf right now.'],
          ['SP', 'Selling Price -- what a customer pays for one unit.'],
          ['CP', 'Cost Price -- what the shop paid for one unit; used to calculate margin.'],
          ['WIC', 'Walk-In Customer -- a normal, real sale.'],
          ['GMC', 'Grony Multimedia as Customer -- stock taken for the shop own internal use, not a real sale.'],
          ['Expected', 'What the records say should be on the shelf on a given day: the last count, plus bills/GMC-ins, minus sales/service use, all added up since that count. On the day of a count only what happened before the count time is included.'],
          ['Loss / Gain', 'The difference between Expected and what was actually counted -- a loss when less was found than expected, a gain when more was.'],
          ['Dormant', 'An item whose last two counts were both zero with no bill since -- paused from the count rotation until restocked.'],
          ['Count cadence', 'How often an item is due for a count -- Daily, Every N days, or Automatic (system-decided).'],
        ].map(([t, d]) => (
          <div key={t} className="flex gap-2 text-sm">
            <span className="font-bold text-gray-900 w-16 shrink-0">{t}</span>
            <span className="text-gray-600">{d}</span>
          </div>
        ))}
      </div>
    ),
  },
  {
    id: 'local-dev-setup',
    title: 'Running Claude Code locally on your computer',
    group: 'Development Setup',
    keywords: 'local computer setup development claude code run npm dev',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Running the app on your local computer (instead of using the cloud/remote environment) gives you full database access and avoids network policy restrictions.</p>
        <Steps items={[
          <>Clone or pull the latest code from the repository.</>,
          <>Make sure you have Node.js and npm installed on your computer.</>,
          <>Open a terminal in the project directory and run <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">npm install</code> to install dependencies.</>,
          <>Start the development server with <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">npm run dev</code>.</>,
          <>Open <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">http://localhost:3000</code> in your browser.</>,
        ]} />
        <Callout>Your local setup should have direct access to the Neon database and all features should work instantly.</Callout>
      </div>
    ),
  },
  {
    id: 'remote-vs-local',
    title: 'Cloud (remote) vs local development environments',
    group: 'Development Setup',
    keywords: 'remote cloud local environment network access database restriction',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">This app can run in two ways:</p>
        <div className="space-y-2">
          <div>
            <p className="text-sm font-semibold text-gray-900">Cloud/Remote (claude.ai/code)</p>
            <p className="text-xs text-gray-600">Runs in a managed container on Anthropic infrastructure. Useful for quick edits but subject to network policies that may restrict database access. If you see "Host not in allowlist" errors, your cloud environment network policy is blocking access to the database.</p>
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-900">Local (your computer)</p>
            <p className="text-xs text-gray-600">Runs directly on your machine with direct access to all resources. No network restrictions, full database connectivity. Best for testing features that depend on data being available.</p>
          </div>
        </div>
        <p className="text-sm text-gray-700">If database features are not working in the cloud, try running locally on your computer instead.</p>
      </div>
    ),
  },
  {
    id: 'database-connection',
    title: 'Database access and connection issues',
    group: 'Development Setup',
    keywords: 'database neon connection network policy error allowlist access denied',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">The app stores all data in a Neon PostgreSQL database. If features are not loading data, it is usually a database connection issue.</p>
        <div className="space-y-2">
          <p className="text-sm font-semibold text-gray-900">Common error: "Host not in allowlist"</p>
          <p className="text-xs text-gray-600">This means your environment network policy is blocking access to the Neon database server. Solutions:</p>
          <ul className="space-y-1 text-sm text-gray-700 list-disc list-inside">
            <li>Run the app <strong>locally on your computer</strong> -- it will have direct database access.</li>
            <li>If using the cloud environment, check your environment settings and whitelist the Neon host <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">api.c-3.us-east-1.aws.neon.tech</code>.</li>
          </ul>
        </div>
        <Callout kind="warn">When the database connection fails, many features will show empty results or will not load at all. Check the browser console (F12) and the dev server logs for error messages.</Callout>
      </div>
    ),
  },
  {
    id: 'filters-not-working',
    title: 'Bills filter options showing same results',
    group: 'Troubleshooting',
    keywords: 'bills filter all gmc vendor same results fix',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">If the Bills tab filter radio buttons (All / GMC Only / Vendor Only) all show the same results, it is likely one of these issues:</p>
        <ol className="space-y-2 text-sm text-gray-700 list-decimal list-inside">
          <li><strong>Database connection is broken.</strong> Check if all bills disappeared or data is not loading -- see the "Database access and connection issues" section above.</li>
          <li><strong>In-memory cache is stale.</strong> Restart the dev server (<code className="bg-gray-100 px-1 py-0.5 rounded text-xs">npm run dev</code>) and hard-refresh your browser (Ctrl+Shift+R on Windows/Linux, Cmd+Shift+R on Mac).</li>
          <li><strong>Bills actually do not exist.</strong> Verify in your Neon database console that bills are present.</li>
        </ol>
        <p className="text-sm text-gray-700 mt-2">The filter logic was recently fixed -- make sure you have the latest code pulled from the repository.</p>
      </div>
    ),
  },
  {
    id: 'password-reset-email',
    title: 'How "Forgot password" emails get sent (Resend)',
    group: 'Hosting & Infrastructure',
    keywords: 'password reset email resend smtp gmail forgot link not arriving spam',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Tapping <strong>"Send reset link"</strong> on the Forgot Password screen doesn't talk to Gmail directly -- it calls <strong>Resend</strong>, an email-sending service, over a plain HTTPS API request.</p>
        <p className="text-sm text-gray-700">This changed after the app moved off Vercel: DigitalOcean (like most cloud hosts) silently blocks outbound raw SMTP connections as an anti-spam measure, which made the old Gmail-SMTP transport hang and then fail on every single reset request. HTTPS on port 443 is never blocked that way, so Resend's API is the reliable path now.</p>
        <div className="space-y-1.5 text-sm text-gray-700">
          <p><strong>The flow, end to end:</strong></p>
          <Steps items={[
            <>Staff member enters their email on <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">/forgot-password</code>.</>,
            <><code className="bg-gray-100 px-1 py-0.5 rounded text-xs">/api/auth/forgot-password</code> creates a reset token (valid <strong>1 hour</strong>) and calls Resend's API with the reset link baked into an HTML email.</>,
            <>Resend delivers the email; the app always shows "Check your email" regardless of whether that address is actually registered, so the form can't be used to probe which emails have accounts.</>,
            <>The emailed link opens the reset-password page, which accepts the token until it expires.</>,
          ]} />
        </div>
        <Callout kind="warn">If reset emails aren't arriving, check spam first. Past that, this is a backend/API-key issue (the Resend API key or sending domain), not something fixable from the app UI -- fix task it to whoever manages the Droplet's environment variables.</Callout>
      </div>
    ),
  },
  {
    id: 'hosting-deploy',
    title: 'Where the app runs, and how a code change goes live',
    group: 'Hosting & Infrastructure',
    keywords: 'hosting deploy digitalocean droplet caddy pm2 github actions vercel vps deploy pipeline',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">The app moved off Vercel to a self-hosted <strong>DigitalOcean Droplet</strong> (a small always-on server, based in New York) to cut recurring hosting cost. It's live at <strong>app.gronymultimedia.com</strong>.</p>
        <div className="space-y-1.5 text-sm text-gray-700">
          <p><strong>How the pieces fit together:</strong></p>
          <ul className="space-y-1 list-disc list-inside">
            <li><strong>Caddy</strong> sits in front, handling HTTPS automatically and forwarding requests to the app.</li>
            <li><strong>pm2</strong> keeps the Next.js app itself running as a persistent process on port 3000, and restarts it automatically if it crashes.</li>
            <li><strong>GitHub Actions</strong> (<code className="bg-gray-100 px-1 py-0.5 rounded text-xs">.github/workflows/deploy.yml</code>) is the deploy pipeline -- every push to <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">main</code> automatically SSHes into the Droplet and runs <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">git pull</code>, <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">npm install</code>, <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">npm run build</code>, then <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">pm2 restart grony-app</code>.</li>
          </ul>
        </div>
        <p className="text-sm text-gray-700">In practice this means: merge/push to <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">main</code>, and the live app updates on its own within a few minutes -- there is no manual deploy step anymore.</p>
        <Callout>The old Vercel project still exists but is downgraded to its free Hobby tier and no longer receives deployments -- it's a frozen, unused leftover, not a second live copy of the app.</Callout>
      </div>
    ),
  },
  {
    id: 'public-website',
    title: 'The public marketing website (separate from this app)',
    group: 'Hosting & Infrastructure',
    keywords: 'public website marketing site homepage logo brand colors static',
    body: (
      <p className="text-sm text-gray-700">Grony Multimedia also has a plain static marketing website (brand colors, logo, company info) served from the same Droplet via Caddy, separate from this stock/sales app. It lives in the repository under <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">public-site/</code>, and the same deploy pipeline copies its files into place on every push to <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">main</code>. It has no login and no shared data with the app -- it's purely informational.</p>
    ),
  },
  {
    id: 'neon-compute-hours',
    title: 'Why background updates got slower (and why that is intentional)',
    group: 'Hosting & Infrastructure',
    keywords: 'neon compute hours free tier suspend polling slow presence staff online bar cost budget',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">The database is on Neon's <strong>paid plan</strong> (about $7 a month), with polling and caching tuned to keep compute hours down. Neon only stops billing compute time once the database has sat fully idle (no queries at all) for about <strong>5 minutes straight</strong>.</p>
        <p className="text-sm text-gray-700">Several background features used to poll far faster than that -- most notably the "who's online" presence heartbeat (every 15 seconds, from every open tab) and the staff bar's worked-today poll -- which meant the database effectively never got a clean 5-minute gap to suspend during business hours, even when nobody was actively using the app.</p>
        <div className="space-y-1.5 text-sm text-gray-700">
          <p><strong>What changed:</strong></p>
          <ul className="space-y-1 list-disc list-inside">
            <li><strong>Online presence</strong> ("who's online" status) no longer touches the database at all -- it's tracked in the running app's own memory instead, since the app now runs as one persistent server process rather than disposable serverless functions.</li>
            <li>Background polls run between 1 and <strong>10 minutes</strong>, and the staff bar and the other always-on screens are tuned so the database can sleep between visits.</li>
          </ul>
        </div>
        <Callout>This is the same reason some lists/summaries can lag up to 2 hours -- see "Why do some numbers take a while to update?" above. Sale taps, counts, and edits are still always instant; it's only background badges/summaries/"who's online" style data that intentionally trades a little freshness for keeping the database bill under control.</Callout>
      </div>
    ),
  },
  {
    id: 'ai-design-overview',
    title: 'Using Claude AI to design posters, flyers & brochures',
    group: 'Design with Claude AI',
    keywords: 'claude ai design poster flyer brochure canva adobe figma app which claude use assistant chatgpt overview',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Claude (the same AI that built this app) can also design real, finished artwork for the shop -- posters, flyers, brochures, banners, business cards, social media graphics -- by talking to it in plain English. It does the actual layout, text, and colour work itself, and can hand the result to <strong>Canva</strong> or <strong>Adobe</strong> for you to fine-tune or print.</p>
        <div className="space-y-1.5">
          <p className="text-sm text-gray-800 font-semibold">Which Claude app to use:</p>
          <p className="text-sm text-gray-700">Use <strong>claude.ai</strong> in a normal web browser (phone or computer) -- it is the simplest place to do design work, shows pictures/previews directly in the chat, and is where the Canva/Adobe/Figma connections below get switched on. The Claude mobile app works the same way. (This stock/sales app you're reading this in is separate from claude.ai -- this Help Guide just lives inside it.)</p>
        </div>
        <Callout>You do not need to learn any technical terms to do this. There is no special "mode" to turn on for design work -- just describe what you want in your own words, the same way you'd explain it to a designer, and Claude figures out the rest.</Callout>
      </div>
    ),
  },
  {
    id: 'ai-design-connect',
    title: 'Connecting Canva, Adobe, and Figma to Claude',
    group: 'Design with Claude AI',
    keywords: 'connect connector canva adobe figma settings login account setup enable integration',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">A "connector" is just a switched-on link between Claude and another account you already have (or can make for free) -- once it's on, you can ask Claude to use that app directly inside your conversation.</p>
        <Steps items={[
          <>On <strong>claude.ai</strong>, open <strong>Settings</strong> (your profile/account menu) and find <strong>Connectors</strong>.</>,
          <>Find <strong>Canva</strong>, <strong>Adobe</strong> (sometimes listed as "Adobe for Creativity" or Firefly/Express), and <strong>Figma</strong> in the list, and tap <strong>Connect</strong> on each one you want.</>,
          <>You'll be sent to that service's own login page -- sign in with an existing account, or create a free one if you don't have one yet, then approve the connection.</>,
          <>Back in Claude, that connector now shows as connected. You don't need to open Canva/Adobe/Figma yourself afterwards -- just describe what you want in the Claude chat and it'll use the connected app for you.</>,
        ]} />
        <Callout kind="warn">Only connect an account you're allowed to use for shop work. If a design needs to end up in a specific shared Canva/Adobe team account (rather than a personal one), make sure that's the account you sign into when connecting.</Callout>
      </div>
    ),
  },
  {
    id: 'ai-design-canva',
    title: 'Step-by-step: making a poster or flyer with Canva',
    group: 'Design with Claude AI',
    keywords: 'canva poster flyer step by step tutorial how to create design social media graphic',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Canva (via Claude) is the best starting point for most everyday jobs: posters, flyers, social media posts, banners, invitations, simple business cards.</p>
        <Steps items={[
          <>Start a new chat with Claude and describe the job in one message: what it's for, the exact text that must appear (business name, offer, price, date), the size (e.g. "A4 poster", "square Instagram post", "L. Format 3ft banner"), and mention you'd like it made in <strong>Canva</strong>.</>,
          <>Example: <em>"Make an A4 flyer in Canva for a back-to-school printing discount -- 20% off photocopies this week, Grony Multimedia, navy and gold colours, our logo at the top."</em></>,
          <>Claude will either ask a couple of quick questions first, or go straight to showing you a draft.</>,
          <>Review the draft and ask for changes in plain language -- <em>"make the headline bigger"</em>, <em>"use our logo instead of that icon"</em>, <em>"try a red background instead"</em>. Keep going until it looks right; there's no limit on how many rounds of changes you can ask for.</>,
          <>Once you're happy, ask Claude to give you the finished file -- e.g. <em>"export this as a PDF I can print"</em> or <em>"open it in Canva so I can tweak it myself"</em>. If it's already a Canva design, you can also open canva.com and find it in your account to make further edits by hand.</>,
        ]} />
        <Callout>Canva is template-friendly -- if you already like a particular style, you can ask Claude to "start from a Canva template" instead of a blank design, which is often faster for standard formats like flyers and social posts.</Callout>
      </div>
    ),
  },
  {
    id: 'ai-design-adobe',
    title: 'Step-by-step: brochures, photo edits & bulk documents with Adobe',
    group: 'Design with Claude AI',
    keywords: 'adobe firefly express indesign photoshop illustrator step by step tutorial brochure photo edit background remove bulk merge certificates id cards',
    body: (
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Adobe (via Claude) covers more advanced or print-specific jobs that Canva isn't built for:</p>
        <ul className="space-y-1 text-sm text-gray-700 list-disc list-inside">
          <li><strong>Multi-page brochures and layouts</strong> that need precise print sizing.</li>
          <li><strong>Photo editing</strong> -- removing/changing a background, fixing brightness/colour, sharpening a blurry photo.</li>
          <li><strong>Generating new images from a description</strong> (e.g. "a photo-realistic image of a printer with paper flying out, for a banner background") instead of using a stock photo.</li>
          <li><strong>Bulk personalised documents</strong> -- e.g. printing 50 certificates or ID cards that each need a different name/photo from a list, without designing each one by hand.</li>
        </ul>
        <Steps items={[
          <>Start a chat with Claude and describe the job, e.g. <em>"Remove the background from this photo and put it on a white background"</em> (attach the photo), or <em>"Design a tri-fold brochure for our printing services, three panels, using Adobe."</em></>,
          <>For bulk documents: describe the template (what the certificate/ID card looks like) and provide the list of names/details (e.g. as a simple spreadsheet) -- Claude can generate one finished file per person automatically.</>,
          <>Review and ask for changes the same way as with Canva -- plain-language feedback, as many rounds as needed.</>,
          <>Ask for the final file in whatever format you need to print or share (PDF, PNG, etc.).</>,
        ]} />
        <Callout kind="warn">Some Adobe features work best with a Creative Cloud (paid) account rather than a free one -- if something says it's unavailable, that's usually why. A free Adobe account still covers a lot of the basics (Express-style designs, most image edits).</Callout>
      </div>
    ),
  },
  {
    id: 'ai-design-figma',
    title: 'When to use Figma instead',
    group: 'Design with Claude AI',
    keywords: 'figma when use digital screen app website ui mockup diagram figjam',
    body: (
      <p className="text-sm text-gray-700">Figma (via Claude) is built for <strong>on-screen</strong> design -- website pages, app screens, digital mockups, or diagrams -- rather than print. For the shop's usual work (posters, flyers, brochures, business cards) reach for Canva or Adobe instead; only bring in Figma if you're specifically designing something for a website, app, or a digital-only mockup that needs to look like a real screen. Connecting and using it follows the exact same pattern as Canva/Adobe above -- describe what you want, review, and ask for changes.</p>
    ),
  },
  {
    id: 'ai-design-tips',
    title: 'Getting good results: tips for working with Claude on design',
    group: 'Design with Claude AI',
    keywords: 'tips prompts brand colors logo advice best practices dimensions size download export',
    body: (
      <div className="space-y-3">
        <ul className="space-y-1.5 text-sm text-gray-700 list-disc list-inside">
          <li><strong>Be specific about the exact text</strong> that must appear -- business name, offer, price, dates, contact info -- word for word if it matters. Claude won't guess correctly if you leave it vague.</li>
          <li><strong>Mention the size/format</strong> up front (A4, A3, a specific banner size, a social media post, etc.) so you're not resizing later.</li>
          <li><strong>Use Grony Multimedia's brand colours</strong> when you want it on-brand -- navy blue (<code className="bg-gray-100 px-1 py-0.5 rounded text-xs">#14145a</code>) and gold/yellow (<code className="bg-gray-100 px-1 py-0.5 rounded text-xs">#f5d80b</code>), the same ones on the company website and logo. Just say "use our brand navy and gold" -- Claude/Canva/Adobe will pick the right shades.</li>
          <li><strong>Attach the logo</strong> (or a product photo) directly in the chat if you want it included -- Claude can place, resize, and clean up an attached image.</li>
          <li><strong>Ask for one change at a time</strong> if you want tight control ("make the title bigger" then "now change the background"), or describe several changes together if you're comfortable with a bigger jump -- both work.</li>
          <li><strong>Always ask for the format you actually need</strong> at the end -- "give me a print-ready PDF", "give me a PNG for WhatsApp", "open it in Canva for me to edit" -- Claude won't know which one you want unless you say so.</li>
        </ul>
        <Callout>None of this requires learning any Claude-specific jargon or commands. If a request doesn't come out right, just say what's wrong in your own words and ask again -- that always works.</Callout>
      </div>
    ),
  },
]
