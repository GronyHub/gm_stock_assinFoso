import { auth } from '@/lib/auth'
import sql from '@/lib/db'
import { redirect } from 'next/navigation'
import Nav from '@/components/Nav'
import PushSubscriber from '@/components/PushSubscriber'
import CaretakerGuard from '@/components/CaretakerGuard'
import ManagerLockGuard from '@/components/ManagerLockGuard'
import PresenceCheck from '@/components/PresenceCheck'
import LawQuestion from '@/components/LawQuestion'
import DuePrompt from '@/components/DuePrompt'
import VideoGate from '@/components/VideoGate'
import ImpersonationBar from '@/components/ImpersonationBar'
import MainContainer from '@/components/MainContainer'
import PhotoReminder from '@/components/PhotoReminder'
import WaitingBar from '@/components/WaitingBar'
import LawReminder from '@/components/LawReminder'
import AppBlock from '@/components/AppBlock'
import TaskQuizGate from '@/components/TaskQuizGate'
import ClockOutPrompt from '@/components/ClockOutPrompt'
import FinanceCheck from '@/components/FinanceCheck'
import FrameFlag, { NoFrame } from '@/components/FrameFlag'
import AutoMic from '@/components/AutoMic'

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  let session
  try {
    session = await auth()
  } catch {
    redirect('/login')
  }
  if (!session) redirect('/login')

  // The JWT session strategy has no server-side session store to revoke, so
  // a deactivated account's existing session would otherwise keep working
  // until the token naturally expires -- authorize() in lib/auth.ts only
  // stops a NEW login. Re-checking active status here, on every protected
  // page load, closes that gap: the very next navigation after an owner
  // deactivates someone bounces them to /login, same as a fresh rejected
  // login. Fails open (stays logged in) on a DB error rather than locking
  // everyone out over a transient hiccup.
  const userId = (session.user as { id?: string })?.id
  let deactivated = false
  if (userId) {
    try {
      const [row] = await sql`SELECT active FROM app_users WHERE id = ${Number(userId)}`
      deactivated = row?.active === false
    } catch { /* fail open */ }
  }
  if (deactivated) redirect('/login')

  const viewingAs = !!(session.user as { impersonating?: boolean })?.impersonating
  return (
    <div className="min-h-screen flex flex-col">
      <div className="print:hidden no-frame">
        <ImpersonationBar />
        <Nav />
      </div>
      <MainContainer>{children}</MainContainer>
      <FrameFlag />
      <AutoMic />
      <NoFrame>
        <WaitingBar />
        {/* Viewing as another person: none of the pop-ups they must answer (rules to read, questions, presence checks, locks) and no push sign-up for their phone. */}
        {!viewingAs && <>
        <PushSubscriber />
        <CaretakerGuard />
        <ManagerLockGuard />
        <PresenceCheck />
        <LawQuestion />
        <DuePrompt />
        <VideoGate />
        <PhotoReminder />
        <LawReminder />
        <AppBlock />
        <TaskQuizGate />
        <FinanceCheck />
        <ClockOutPrompt />
        </>}
      </NoFrame>
    </div>
  )
}
