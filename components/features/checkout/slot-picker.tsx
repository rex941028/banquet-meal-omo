import { Label, Select } from '@/components/ui/field';

export interface SlotOption {
  id: string;
  label: string;
  /** Full or no longer bookable: shown as 已額滿 and cannot be chosen (31.7 AC-2). */
  full: boolean;
  left: number;
}

/** Spec 31.7: pickup slot choice. The first slot with room is preselected. */
export function SlotPicker({ slots, name = 'slotId', defaultValue }: { slots: SlotOption[]; name?: string; defaultValue?: string }) {
  const firstOpen = slots.find((s) => !s.full)?.id;
  if (!firstOpen) {
    return (
      <p role="alert" className="text-sm text-primary-hover">
        未來 14 天的取貨時段都已額滿，請稍後再試或聯絡門市。
      </p>
    );
  }
  return (
    <div>
      <Label htmlFor={`${name}-select`}>取貨時段</Label>
      <Select id={`${name}-select`} name={name} defaultValue={defaultValue ?? firstOpen} required>
        {slots.map((s) => (
          <option key={s.id} value={s.id} disabled={s.full}>
            {s.full ? `${s.label}（已額滿）` : `${s.label}・剩 ${s.left} 位`}
          </option>
        ))}
      </Select>
    </div>
  );
}
