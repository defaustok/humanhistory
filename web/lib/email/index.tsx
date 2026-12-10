import "server-only";

import { render } from "@react-email/render";
import { Resend } from "resend";

import { BRAND } from "@/lib/brand";
import type { Locale } from "@/lib/i18n";
import { isProductionRuntime } from "@/lib/runtime-env";

import { signInCodeCopy, signInCodeText } from "./copy";
import { recordDevCode } from "./dev-mailbox";
import { SignInCodeEmail } from "./sign-in-code-email";

export const CODE_TTL_MINUTES = 10;

type SignInCode = { to: string; code: string; locale: Locale };

let resend: Resend | null = null;

function fromHeader(): string {
  const address = process.env.EMAIL_FROM_ADDRESS;
  if (!address) throw new Error("EMAIL_FROM_ADDRESS is required to send email");
  const name = (process.env.EMAIL_FROM_NAME || BRAND).replace(/[<>"]/g, "");
  return `${name} <${address}>`;
}

async function sendWithResend({ to, code, locale }: SignInCode): Promise<void> {
  resend ??= new Resend(process.env.RESEND_API_KEY);
  const copy = signInCodeCopy(locale, code, CODE_TTL_MINUTES);
  const html = await render(<SignInCodeEmail code={code} locale={locale} copy={copy} />);
  const { error } = await resend.emails.send({
    from: fromHeader(),
    to: [to],
    subject: copy.subject,
    html,
    text: signInCodeText(copy, code),
    tags: [{ name: "kind", value: "sign_in_code" }],
  });
  // Resend's message may quote the address: log its name and status only.
  if (error) throw new Error(`Resend refused the email: ${error.name ?? "unknown"} (${error.statusCode ?? "?"})`);
}

/**
 * Sends the sign-in code. Without RESEND_API_KEY outside production, the code goes to the
 * server console and the dev mailbox instead. Production without a key is a misconfiguration.
 */
export async function sendSignInCode(input: SignInCode): Promise<void> {
  if (process.env.RESEND_API_KEY) return sendWithResend(input);
  if (isProductionRuntime()) throw new Error("RESEND_API_KEY is not set; sign-in codes can't be delivered");
  recordDevCode(input.to, input.code);
  console.info(`[email:dev] sign-in code for ${input.to}: ${input.code}`);
}

/** Fire and forget: the auth endpoint answers at once, and a failed send is logged, never thrown. */
export function sendInBackground(promise: Promise<void>, context: string): void {
  void promise.catch((error: unknown) => {
    console.error(`[email] ${context} failed:`, error instanceof Error ? error.message : error);
  });
}
