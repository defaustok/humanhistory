import { Body, Container, Head, Heading, Hr, Html, Preview, Section, Text } from "@react-email/components";

import { BRAND } from "@/lib/brand";
import type { Locale } from "@/lib/i18n";

import type { SignInCodeCopy } from "./copy";

const FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO = "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

export type SignInCodeEmailProps = { code: string; locale: Locale; copy: SignInCodeCopy };

/** "Your sign-in code": the only email Glyphier sends. Same palette as the app (docs/DESIGN.md). */
export function SignInCodeEmail({ code, locale, copy }: SignInCodeEmailProps) {
  return (
    <Html lang={locale}>
      <Head />
      <Preview>{copy.preview}</Preview>
      <Body style={{ margin: 0, padding: "32px 12px", backgroundColor: "#F8F8F7", fontFamily: FONT, color: "#171614" }}>
        <Container style={{ maxWidth: "440px", margin: "0 auto" }}>
          <Text style={{ margin: "0 0 16px", fontSize: "13px", fontWeight: 600, letterSpacing: "-0.01em", color: "#171614" }}>
            {BRAND}
          </Text>
          <Section
            style={{
              backgroundColor: "#FFFFFF",
              borderRadius: "12px",
              border: "1px solid #E7E7E5",
              padding: "28px 24px",
            }}
          >
            <Heading as="h1" style={{ margin: "0 0 8px", fontSize: "20px", lineHeight: "28px", fontWeight: 500, letterSpacing: "-0.02em" }}>
              {copy.title}
            </Heading>
            <Text style={{ margin: "0 0 20px", fontSize: "15px", lineHeight: "24px", color: "#666664" }}>{copy.intro}</Text>
            <Text
              style={{
                margin: "0 0 20px",
                padding: "14px 0",
                textAlign: "center",
                fontFamily: MONO,
                fontSize: "30px",
                lineHeight: "36px",
                letterSpacing: "0.32em",
                fontWeight: 500,
                color: "#171614",
                backgroundColor: "#EFEFEE",
                borderRadius: "9px",
              }}
            >
              {code}
            </Text>
            <Text style={{ margin: 0, fontSize: "13px", lineHeight: "20px", color: "#666664" }}>{copy.expiry}</Text>
            <Hr style={{ borderColor: "#E7E7E5", margin: "24px 0 16px" }} />
            <Text style={{ margin: 0, fontSize: "12px", lineHeight: "18px", color: "#6A6967" }}>{copy.ignore}</Text>
          </Section>
          <Text style={{ margin: "16px 0 0", fontSize: "12px", lineHeight: "18px", color: "#6A6967" }}>{copy.footer}</Text>
        </Container>
      </Body>
    </Html>
  );
}
