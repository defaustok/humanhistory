"use client";

import { useRef } from "react";

import { useI18n } from "@/components/I18nProvider";

export const OTP_LENGTH = 6;

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** Called once all six digits are in. */
  onComplete?: (value: string) => void;
  invalid?: boolean;
  disabled?: boolean;
  labelledBy: string;
  describedBy?: string;
};

/**
 * Six one-digit cells. Typing advances, Backspace steps back, arrows move, and a pasted or
 * autofilled code (autocomplete="one-time-code") fills every cell at once.
 */
export function OtpInput({ value, onChange, onComplete, invalid, disabled, labelledBy, describedBy }: Props) {
  const { t } = useI18n();
  const cells = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => value[i] ?? "");

  const focus = (index: number) => {
    const cell = cells.current[Math.max(0, Math.min(OTP_LENGTH - 1, index))];
    cell?.focus();
    cell?.select();
  };

  const commit = (next: string, focusIndex: number) => {
    const clean = next.replace(/\D/g, "").slice(0, OTP_LENGTH);
    onChange(clean);
    focus(focusIndex);
    if (clean.length === OTP_LENGTH) onComplete?.(clean);
  };

  const fill = (index: number, raw: string) => {
    const incoming = raw.replace(/\D/g, "");
    if (!incoming) return;
    // A whole code (paste, SMS/email autofill) replaces everything.
    if (incoming.length >= OTP_LENGTH) {
      commit(incoming, OTP_LENGTH - 1);
      return;
    }
    const chars = digits.slice();
    for (let i = 0; i < incoming.length && index + i < OTP_LENGTH; i++) chars[index + i] = incoming[i]!;
    const joined = chars.join("");
    // Keep the digits contiguous: a gap before `index` is closed.
    commit(joined.replace(/\s/g, ""), Math.min(index + incoming.length, OTP_LENGTH - 1));
  };

  return (
    <div className="otp" role="group" aria-labelledby={labelledBy} aria-describedby={describedBy} data-invalid={invalid ? "true" : undefined}>
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            cells.current[index] = el;
          }}
          className="otp-cell"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={index === 0 ? OTP_LENGTH : 1}
          value={digit}
          disabled={disabled}
          aria-label={t("signin.digit", { n: index + 1 })}
          aria-invalid={invalid || undefined}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const raw = e.currentTarget.value;
            if (!raw) {
              const chars = digits.slice();
              chars[index] = "";
              onChange(chars.join("").slice(0, index) + chars.join("").slice(index));
              return;
            }
            // The cell holds one digit; keep the newest keystroke.
            fill(index, raw.length > 1 && raw.length < OTP_LENGTH ? raw.replace(digit, "") || raw : raw);
          }}
          onPaste={(e) => {
            e.preventDefault();
            fill(index, e.clipboardData.getData("text"));
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !digit && index > 0) {
              e.preventDefault();
              const chars = digits.slice();
              chars[index - 1] = "";
              onChange(chars.join(""));
              focus(index - 1);
            } else if (e.key === "ArrowLeft") {
              e.preventDefault();
              focus(index - 1);
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              focus(index + 1);
            }
          }}
        />
      ))}
    </div>
  );
}
