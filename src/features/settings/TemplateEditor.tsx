import { useEffect, useState } from 'react';

import { useStore } from '../../store/useStore';
import { deleteTemplate, saveTemplate } from '../../store/ops';
import { newId } from '../../lib/repo/types';
import { TAG_LABEL, TAG_ORDER, type Tag, type Template } from '../../types';
import {
  Button,
  Field,
  MoneyInput,
  Segmented,
  Select,
  Sheet,
  TextInput,
  Toggle,
} from '../../components/ui';

/**
 * Recurring goals — rent, internet, phone. Written once, then injected into
 * each new month from the Plan screen so nothing has to be retyped.
 */
export default function TemplateEditor({
  open,
  template,
  onClose,
}: {
  open: boolean;
  template?: Template;
  onClose: () => void;
}) {
  const db = useStore((s) => s.db);
  const run = useStore((s) => s.run);
  const { currency, categories } = db.settings;

  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [tag, setTag] = useState<Tag>('mandatory');
  const [category, setCategory] = useState(categories[0] ?? 'Other');
  const [day, setDay] = useState('1');
  const [active, setActive] = useState(true);

  useEffect(() => {
    if (!open) return;
    setTitle(template?.title ?? '');
    setAmount(String(template?.amount || ''));
    setTag(template?.tag ?? 'mandatory');
    setCategory(template?.category ?? categories[0] ?? 'Other');
    setDay(String(template?.dayOfMonth ?? 1));
    setActive(template?.active ?? true);
  }, [open, template, categories]);

  const value = Number(amount || 0);
  const valid = title.trim().length > 0 && value > 0;

  function save() {
    if (!valid) return;
    void run(
      saveTemplate({
        id: template?.id ?? newId(),
        title: title.trim(),
        description: template?.description ?? '',
        amount: value,
        tag,
        category,
        dayOfMonth: Math.min(31, Math.max(1, Number(day) || 1)),
        rollover: template?.rollover ?? false,
        active,
        createdAt: template?.createdAt ?? Date.now(),
      }),
      'Recurring goal saved',
    );
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={template ? 'Edit recurring goal' : 'New recurring goal'}
      footer={
        <div className="flex gap-2 pb-1">
          {template && (
            <Button
              variant="danger"
              onClick={() => {
                void run(deleteTemplate(template.id), 'Removed');
                onClose();
              }}
            >
              Delete
            </Button>
          )}
          <Button full variant="primary" onClick={save} disabled={!valid}>
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Title">
          <TextInput
            value={title}
            placeholder="House rent"
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>

        <Field label="Amount">
          <MoneyInput
            value={amount}
            currency={currency}
            placeholder="0"
            onValueChange={setAmount}
          />
        </Field>

        <Field label="Priority">
          <Segmented
            value={tag}
            onChange={setTag}
            options={TAG_ORDER.map((t) => ({ value: t, label: TAG_LABEL[t] }))}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              {categories.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Due day" hint="Clamped to the real month length.">
            <TextInput
              type="number"
              min={1}
              max={31}
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
          </Field>
        </div>

        <div className="rounded-xl border border-line bg-raised/50 px-3 py-2.5">
          <Toggle
            checked={active}
            onChange={setActive}
            label="Active"
            hint="Inactive templates stop being offered for new months."
          />
        </div>
      </div>
    </Sheet>
  );
}
