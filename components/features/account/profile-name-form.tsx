'use client';
import { useActionState } from 'react';
import { updateMemberNameAction, type AccountFormState } from '@/app/actions/account';
import { Input, Label } from '@/components/ui/field';
import { SubmitButton } from '@/components/common/submit-button';

export function ProfileNameForm({ currentName }: { currentName: string }) {
  const [state, action] = useActionState<AccountFormState, FormData>(updateMemberNameAction, null);
  return (
    <details className="mt-2 border-t border-border pt-2">
      <summary className="cursor-pointer text-sm font-bold text-foreground">編輯顯示名稱</summary>
      <form action={action} className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <Label htmlFor="member-display-name">顯示名稱（結帳時自動帶入收件人）</Label>
          <Input
            id="member-display-name"
            name="displayName"
            defaultValue={currentName}
            maxLength={20}
            placeholder="例如 陳小美"
            required
          />
        </div>
        <SubmitButton size="md" variant="secondary" pendingText="儲存中…" className="shrink-0">
          儲存名稱
        </SubmitButton>
      </form>
      {state ? (
        <p role={state.ok ? 'status' : 'alert'} className={`mt-1.5 text-sm ${state.ok ? 'text-success' : 'text-primary-hover'}`}>
          {state.message}
        </p>
      ) : null}
    </details>
  );
}
