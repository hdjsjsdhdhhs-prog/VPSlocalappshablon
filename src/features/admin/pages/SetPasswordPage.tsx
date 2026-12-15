import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { PageSpinner } from '@/components/state-views';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';
import { useSession } from '../auth';
import { AuthFrame } from '../components/AuthFrame';
import { PasswordField } from '../components/PasswordField';

/** Matches [auth] minimum_password_length (supabase/config.toml); the server enforces it as well. */
export const MIN_PASSWORD_LENGTH = 10;

/** Error from the invitation link (e.g. "#error=access_denied&error_code=otp_expired"), read once on load. */
function linkError(): string | null {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  return params.get('error_code') ?? params.get('error');
}

/**
 * Landing page of the owner invitation (/admin/set-password). Supabase Auth signs the invited user in from the
 * link; here they choose their own password and continue to their shops. The page grants nothing by itself.
 */
export function SetPasswordPage() {
  const { session, loading } = useSession();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [initialError] = useState(linkError);

  if (loading) return <PageSpinner />;

  if (!session) {
    return (
      <AuthFrame
        title="Ссылка недействительна"
        description={
          <>
            {initialError === 'otp_expired' ? 'Срок действия приглашения истёк.' : 'Приглашение уже использовано или ссылка повреждена.'}{' '}
            Попросите администратора платформы отправить новое приглашение.
          </>
        }
        testId="set-password-invalid"
      >
        <Button asChild variant="outline" className="h-11 w-full">
          <Link to="/admin">Войти по паролю</Link>
        </Button>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      title="Установите пароль"
      description={<>Учётная запись {session.user.email}. Пароль понадобится для входа в админку магазина.</>}
      testId="set-password"
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (password.length < MIN_PASSWORD_LENGTH) return setError(`Пароль — не короче ${MIN_PASSWORD_LENGTH} символов.`);
          if (password !== repeat) return setError('Пароли не совпадают.');
          setSaving(true);
          const { error: e2 } = await supabase.auth.updateUser({ password });
          setSaving(false);
          if (e2) return setError(/weak|short|length/i.test(e2.message) ? 'Пароль слишком простой. Выберите другой.' : 'Не удалось сохранить пароль. Повторите попытку.');
          // Drop the tokens from the address bar and history.
          window.history.replaceState(null, '', '/admin/set-password');
          toast.success('Пароль сохранён');
          navigate('/admin/shops', { replace: true });
        }}
      >
        <PasswordField
          id="new-password"
          label="Новый пароль"
          visible={shown}
          onVisibleChange={setShown}
          controls={['new-password', 'repeat-password']}
          input={{ autoComplete: 'new-password', value: password, onChange: (e) => setPassword(e.target.value) }}
        />
        <PasswordField
          id="repeat-password"
          label="Повторите пароль"
          showToggle={false}
          visible={shown}
          input={{ autoComplete: 'new-password', value: repeat, onChange: (e) => setRepeat(e.target.value) }}
        />
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" className="h-11 w-full" disabled={saving} data-testid="set-password-submit">
          {saving ? 'Сохраняем…' : 'Сохранить и войти'}
        </Button>
      </form>
    </AuthFrame>
  );
}
