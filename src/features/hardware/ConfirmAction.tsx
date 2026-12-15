import { Button } from '../../shared/components/ui/button';
import { Dialog } from '../../shared/components/ui/dialog';
import type { ActionPrompt, useConfirmAction } from './confirm';

export function ConfirmAction({
  action,
  current,
}: {
  action: ReturnType<typeof useConfirmAction>;
  current?: ActionPrompt;
}) {
  const prompt = action.prompt;
  if (!prompt) return null;
  return (
    <Dialog
      open
      controllerContext={prompt.key}
      onOpenChange={(open) => {
        if (!open) action.close();
      }}
      title={prompt.title}
      description={prompt.description}
    >
      {(!current || current.disabled) && (
        <p className="hw-notice" role="alert">
          {current?.disabled ??
            'Данные изменились. Закройте окно и проверьте актуальный список.'}
        </p>
      )}
      {action.error && (
        <p className="hw-notice" role="alert">
          {action.error}
        </p>
      )}
      <div className="hw-actions">
        <Button
          variant="secondary"
          onClick={action.close}
          disabled={action.pending}
        >
          Отмена
        </Button>
        <Button
          disabled={action.pending || !current || !!current.disabled}
          onClick={() => action.submit(current)}
        >
          {action.pending ? 'Ожидаем сервер…' : prompt.confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
