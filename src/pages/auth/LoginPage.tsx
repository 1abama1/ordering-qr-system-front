import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from '../../shared/config/validation';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../../shared/api/client';
import { useAuth } from '../../features/auth/store';
import { Button } from '../../shared/components/ui/button';
import { Field } from '../../shared/components/ui/form';
import { ErrorState } from '../../shared/components/feedback/Feedback';
import { env } from '../../shared/config/env';
const schema = z.object({
  username: z.string().trim().min(1, 'Введите логин').max(100),
  password: z.string().min(1, 'Введите пароль').max(72),
});
export default function LoginPage() {
  const navigate = useNavigate(),
    location = useLocation(),
    auth = useAuth();
  const [error, setError] = useState<unknown>(null),
    [show, setShow] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    resetField,
  } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  async function login(body: z.infer<typeof schema>) {
    setError(null);
    try {
      const session = await api.login(body);
      auth.setSession(session);
      const staff = await api.me();
      auth.setSession({ ...session, staff });
      resetField('password');
      const state = z.object({ from: z.string() }).safeParse(location.state);
      const from = state.success ? state.data.from : '';
      const allowed =
        /^\/(kitchen(?:\/(?:stop-list|conveyor))?|admin(?:\/(?:menu|categories|tables|staff|hardware))?)$/.test(
          from,
        ) &&
        (staff.role === 'ADMIN' || from.startsWith('/kitchen'));
      navigate(
        allowed ? from : staff.role === 'ADMIN' ? '/admin' : '/kitchen',
        { replace: true },
      );
    } catch (e) {
      auth.logout();
      setError(e);
    }
  }
  return (
    <div className="login-page">
      <header className="login-header">
        <Link className="brand" to="/">
          <span className="brand-mark">
            <UtensilsCrossed size={20} aria-hidden />
          </span>
          <span>{env.restaurant}</span>
        </Link>
        <Link className="back-link" to="/">
          <ArrowLeft size={16} aria-hidden /> Гостевое меню
        </Link>
      </header>
      <main className="login-form-side">
        <form className="login-form" onSubmit={handleSubmit(login)}>
          <div className="login-title">
            <h1>Вход для сотрудников</h1>
            <p className="muted">
              Введите логин и пароль, выданные администратором.
            </p>
          </div>
          {!!error && <ErrorState compact error={error} />}
          <Field label="Логин" error={errors.username?.message}>
            <input
              autoComplete="username"
              autoCapitalize="none"
              {...register('username')}
            />
          </Field>
          <div className="form-field">
            <label htmlFor="staff-password">Пароль</label>
            <div className="password-input">
              <input
                id="staff-password"
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                aria-invalid={!!errors.password}
                aria-describedby={
                  errors.password ? 'staff-password-error' : undefined
                }
                {...register('password')}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={show ? 'Скрыть пароль' : 'Показать пароль'}
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </Button>
            </div>
            {errors.password && (
              <span id="staff-password-error" className="field-error">
                {errors.password.message}
              </span>
            )}
          </div>
          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting ? 'Проверяем доступ…' : 'Войти в систему'}
            <ArrowRight size={18} />
          </Button>
          <p className="small muted">
            Забыли пароль? Обратитесь к администратору.
          </p>
        </form>
      </main>
    </div>
  );
}
