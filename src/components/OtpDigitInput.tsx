import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';

interface OtpDigitInputProps {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  length?: number;
  ariaLabelPrefix?: string;
}

export function OtpDigitInput({
  value,
  onChange,
  disabled = false,
  length = 6,
  ariaLabelPrefix = 'OTP digit',
}: OtpDigitInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, idx) => value[idx] || '');

  const setAt = (idx: number, char: string) => {
    const clean = char.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[idx] = '';
      onChange(next.join(''));
      return;
    }
    const next = [...digits];
    let cursor = idx;
    for (const ch of clean) {
      if (cursor >= length) break;
      next[cursor] = ch;
      cursor++;
    }
    onChange(next.join(''));
    const focusIdx = Math.min(cursor, length - 1);
    refs.current[focusIdx]?.focus();
  };

  const handleKeyDown = (idx: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      e.preventDefault();
      const next = [...digits];
      next[idx - 1] = '';
      onChange(next.join(''));
      refs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      refs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < length - 1) {
      e.preventDefault();
      refs.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (idx: number, e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '');
    if (!pasted) return;
    e.preventDefault();
    if (pasted.length >= length) {
      onChange(pasted.slice(0, length));
      refs.current[length - 1]?.focus();
    } else {
      setAt(idx, pasted);
    }
  };

  return (
    <div className="flex items-center justify-between gap-2" role="group" aria-label="6-digit OTP input">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            refs.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={length}
          disabled={disabled}
          value={digit}
          aria-label={`${ariaLabelPrefix} ${idx + 1}`}
          onChange={(e) => setAt(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={(e) => handlePaste(idx, e)}
          onFocus={(e) => e.currentTarget.select()}
          className="w-11 h-12 sm:w-12 sm:h-13 rounded-xl border-2 border-[#DFE3D5] bg-white text-center text-lg sm:text-xl font-bold font-mono text-[#162E21] tabular-nums focus:border-[#1B6B3A] focus:outline-none disabled:opacity-50 transition"
        />
      ))}
    </div>
  );
}
