'use client'
import { SessionProvider } from 'next-auth/react'
import StaffListLoader from './StaffListLoader'
export default function Providers({ children }: { children: React.ReactNode }) {
  return <SessionProvider><StaffListLoader />{children}</SessionProvider>
}
