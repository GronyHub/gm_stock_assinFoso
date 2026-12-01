'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { usePresenceReporter } from '@/lib/usePresenceReporter'
import ExpenseForm from '../ExpenseForm'

// The New expense page: the one form (../ExpenseForm), then a short "saved" message.
export default function NewExpensePage({ onSuccess }: { onSuccess?: () => void } = {}) {
  usePresenceReporter('entering an expense')
  const [done, setDone] = useState(false)
  const router = useRouter()
  if (done) return (
    <div className="py-20 text-center">
      <p className="mb-4 text-5xl">✅</p>
      <p className="text-lg font-semibold text-gray-900">Expense saved</p>
    </div>
  )
  return (
    <div className="max-w-lg py-4">
      <ExpenseForm onCancel={onSuccess} onSaved={() => { setDone(true); setTimeout(() => (onSuccess ? onSuccess() : router.push('/dashboard')), 1200) }} />
    </div>
  )
}
