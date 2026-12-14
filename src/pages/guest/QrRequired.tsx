import { ScanLine } from 'lucide-react';
import { useQr } from '../../features/qr-session/context';
import { ErrorState, Loading } from '../../shared/components/feedback/Feedback';

export function QrRequired() {
  const { checking, error, retry } = useQr();
  if (checking) return <Loading label="Проверяем ваш столик…" />;
  return (
    <section className="qr-welcome">
      <div className="qr-symbol">
        <ScanLine size={32} aria-hidden />
      </div>
      <h1>Откройте меню по QR-коду</h1>
      {!!error && <ErrorState compact error={error} retry={retry} />}
      <ol>
        <li>Наведите камеру телефона на QR-код на вашем столике.</li>
        <li>Откройте ссылку и проверьте номер столика в меню.</li>
      </ol>
      <p className="muted">
        Если код не считывается, обратитесь к сотруднику ресторана.
      </p>
    </section>
  );
}
