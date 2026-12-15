import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { PageSpinner } from '@/components/state-views';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { signIn, useSession } from '../auth';
import { AuthFrame } from '../components/AuthFrame';
import { PasswordField } from '../components/PasswordField';

const schema = z.object({
  email: z.email('Введите email'),
  password: z.string().min(1, 'Введите пароль'),
});

export function LoginPage() {
  const { session, loading } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });
  const { errors, isSubmitting } = form.formState;

  if (loading) return <PageSpinner />;
  if (session) return <Navigate to={(location.state as { from?: string } | null)?.from ?? '/admin/shops'} replace />;

  return (
    <AuthFrame title="Вход для владельцев" description="Учётные записи выдаёт администратор платформы. Регистрации нет.">
      <form
        noValidate
        className="space-y-4"
        onSubmit={form.handleSubmit(async (v) => {
          setError(null);
          try {
            await signIn(v.email, v.password);
            navigate('/admin/shops', { replace: true });
          } catch {
            setError('Неверный email или пароль.');
          }
        })}
      >
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="h-11 text-base md:text-base"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...form.register('email')}
          />
          {errors.email && (
            <p id="email-error" className="text-sm text-destructive-text">
              {errors.email.message}
            </p>
          )}
        </div>
        <PasswordField id="password" label="Пароль" error={errors.password?.message} input={{ autoComplete: 'current-password', ...form.register('password') }} />
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" className="h-11 w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Входим…' : 'Войти'}
        </Button>
      </form>
    </AuthFrame>
  );
}
