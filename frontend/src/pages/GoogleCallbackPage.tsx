import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/features/auth/auth-context'
import { AuthPageLayout } from '@/components/auth-page-layout'
export function GoogleCallbackPage() {
  const [params] = useSearchParams()
  const { status } = useAuth()
  const result = params.get('result')
  if (status === 'checking') return <p role="status" className="p-12">Completing sign-in…</p>
  if (status === 'authenticated' && (result === 'signed_in' || result === 'connected')) return <Navigate replace to={result === 'connected' ? '/settings?tab=accounts' : '/dashboard'} />
  return <AuthPageLayout><main className="mx-auto max-w-md space-y-5 py-20"><h1 className="text-2xl font-bold">Google sign-in</h1><p role="alert">{result === 'existing_account' ? 'Sign in to your existing EduVault account, then connect Google from Account Settings. No account was linked automatically.' : 'Google sign-in could not be completed. Please try again.'}</p><Link className="text-primary" to="/login">Return to sign in</Link></main></AuthPageLayout>
}
