import { useState } from 'react';

/** Splits on commas and new lines. */
export const splitWords = (text: string) => text.split(/[,،\n]/).map(s => s.trim()).filter(Boolean);
/** Splits addresses: a comma inside an address ("…/a,b.jpg") does not end it. */
export const splitUrls = (text: string) => text.split(/[\n،]|,(?=\s*(?:https?:\/\/|\/|$))/).map(s => s.trim()).filter(Boolean);

interface Props {
  value: string[];
  onChange: (value: string[]) => void;
  split?: (text: string) => string[];
  rows?: number;
  className?: string;
  placeholder?: string;
  id?: string;
}

/** A list typed as text. Keeps what was typed (a trailing comma or space) while the parent holds the parsed list. */
export function ListInput({ value, onChange, split = splitWords, rows, ...rest }: Props) {
  const list = Array.isArray(value) ? value : [];
  const [text, setText] = useState(() => list.join(rows ? '\n' : '، '));
  const same = split(text).join('\n') === list.join('\n');
  const props = {
    ...rest,
    value: same ? text : list.join(rows ? '\n' : '، '),
    onChange: (e: { target: { value: string } }) => { setText(e.target.value); onChange(split(e.target.value)); },
  };
  return rows ? <textarea rows={rows} {...props} /> : <input type="text" {...props} />;
}
