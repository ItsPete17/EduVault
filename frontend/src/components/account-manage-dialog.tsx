import { useRef, useState } from 'react'
import { AdminSecuritySummary } from '@/components/account/admin-security-summary'
import { Button } from '@/components/ui/button'
import { ModalDialog } from '@/components/ui/modal-dialog'
import { updateAdminUser, type AdminAccount } from '@/services/admin-users'

export function AccountManageDialog({ account, onClose, onSaved }: {
  account: AdminAccount; onClose: () => void; onSaved: () => void
}) {
  const [role, setRole] = useState(account.role)
  const [active, setActive] = useState(account.isActive)
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const readOnly = account.role === 'admin'
  const protectedOwner = account.role === 'lecturer' && account.ownedResourceCount > 0
  const changed = role !== account.role || active !== account.isActive
  const save = async () => {
    if (submitting.current || readOnly || !changed) return
    submitting.current = true
    setBusy(true)
    setError(null)
    try {
      await updateAdminUser(account.id, {
        role: role !== account.role ? role as 'student' | 'lecturer' : undefined,
        isActive: active !== account.isActive ? active : undefined,
      })
      onSaved()
    } catch (caught) { setError((caught as Error).message) }
    finally { setBusy(false); submitting.current = false }
  }
  const fieldClass = 'mt-2 h-11 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-ring'
  return (
    <ModalDialog open title={`Manage ${account.fullName}`} description="Confirm only the account changes you intend to apply." onClose={() => { if (!submitting.current) onClose() }}
      footer={<><Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>{!readOnly && <Button disabled={busy || !changed} onClick={save}>{busy ? 'Saving...' : 'Confirm changes'}</Button>}</>}>
      <div className="space-y-5">
        <div className="rounded-xl bg-muted/50 p-4 text-sm"><p className="break-all font-semibold">{account.email}</p><p className="mt-2 text-muted-foreground">Created {new Date(account.createdAt).toLocaleDateString()}</p><p className="mt-1 text-muted-foreground">Owned resources: {account.ownedResourceCount} (includes archived)</p></div>
        {readOnly ? <p className="text-sm text-muted-foreground">Administrator accounts are read-only. Administrator creation remains CLI-controlled.</p> : <>
          <label className="block text-sm font-semibold">Account role<select aria-label="Account role" value={role} onChange={(event) => setRole(event.target.value as typeof role)} disabled={busy || protectedOwner} className={fieldClass}><option value="student">Student</option><option value="lecturer">Lecturer</option></select></label>
          {protectedOwner && <p className="text-sm text-warning">This lecturer owns resources. Demotion is blocked until ownership is resolved, including archived resources.</p>}
          <label className="block text-sm font-semibold">Account status<select aria-label="Account status" value={String(active)} onChange={(event) => setActive(event.target.value === 'true')} disabled={busy} className={fieldClass}><option value="true">Active</option><option value="false">Inactive</option></select></label>
          <p className="text-xs leading-5 text-muted-foreground">Deactivation blocks login and existing sessions on their next API request. Resources and history remain intact; approved resources remain public.</p>
        </>}
        {error && <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
        <AdminSecuritySummary userId={account.id} readOnly={readOnly} />
      </div>
    </ModalDialog>
  )
}
