import * as React from 'npm:react@18.3.1'
import { Body, Button, Container, Head, Heading, Html, Preview, Text } from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

const SQUASHHUB_LOGO_URL =
  'https://bzbuppwzljadulwntjys.supabase.co/storage/v1/object/public/club-logos/_platform/squashhub-logo.png'

interface Props {
  clubName?: string
  title?: string
  messageBody?: string
  url?: string
  ctaLabel?: string
  /** Optional zero-based paragraph after which the main button appears. */
  ctaAfterParagraph?: number
  secondaryUrl?: string
  secondaryLabel?: string
  recipientName?: string
  clubLogoUrl?: string
  signatureHtml?: string
  disclaimer?: string
}

const ClubNotification = ({
  clubName,
  title = 'Notification',
  messageBody = '',
  url,
  ctaLabel = 'Open in SquashHub',
  ctaAfterParagraph,
  secondaryUrl,
  secondaryLabel = 'View tournament',
  recipientName,
  clubLogoUrl,
  signatureHtml,
  disclaimer,
}: Props) => {
  const paragraphs = String(messageBody || '')
    .replace(/\r\n|\r/g, '\n')
    .split('\n\n')
    .map((p) =>
      p
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .join('\n')
    )
    .filter(Boolean)
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{title}</Preview>
      <Body style={main}>
        <Container style={container}>
          <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={logoRow}>
            <tr>
              <td align="left" valign="middle">
                {clubLogoUrl ? (
                  <img src={clubLogoUrl} alt={clubName || 'Club logo'} height="36" style={clubLogoImg} />
                ) : null}
              </td>
              <td align="right" valign="middle">
                <img src={SQUASHHUB_LOGO_URL} alt="SquashHub" height="28" style={platformLogoImg} />
              </td>
            </tr>
          </table>
          {clubName ? <Text style={caption}>{clubName}</Text> : null}
          <Heading style={heading}>{title}</Heading>
          {recipientName ? <Text style={bodyText}>Dear {recipientName},</Text> : null}
          {paragraphs.map((paragraph, i) => (
            <React.Fragment key={i}>
              <Text style={bodyText}>
                {paragraph.split('\n').map((line, j) => (
                  <React.Fragment key={j}>
                    {j > 0 ? <br /> : null}
                    {line}
                  </React.Fragment>
                ))}
              </Text>
              {url && ctaAfterParagraph === i ? <Button href={url} style={button}>{ctaLabel}</Button> : null}
            </React.Fragment>
          ))}
          {url && (ctaAfterParagraph === undefined || ctaAfterParagraph < 0 || ctaAfterParagraph >= paragraphs.length) ? <Button href={url} style={button}>{ctaLabel}</Button> : null}
          {secondaryUrl ? (
            <Button href={secondaryUrl} style={secondaryButton}>{secondaryLabel}</Button>
          ) : null}
          {signatureHtml ? (
            <div
              style={{ marginTop: 24, borderTop: '1px solid #e2e8f0', paddingTop: 14 }}
              dangerouslySetInnerHTML={{ __html: String(signatureHtml) }}
            />
          ) : null}
          {disclaimer && !String(signatureHtml ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').includes(String(disclaimer).trim().slice(0, 40)) ? <Text style={disclaimerText}>{disclaimer}</Text> : null}
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: ClubNotification,
  subject: (data) => String(data?.title || 'Notification'),
  displayName: 'Club notification',
  previewData: {
    clubName: 'Nelspruit Squash Club',
    title: 'Tournament invitation: Club Champs 2026',
    messageBody: 'You have been invited to enter the Club Championships.',
    url: 'https://squashhub.co.za/tournaments',
    ctaLabel: 'Accept / Register',
    recipientName: 'Example Player',
  },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif', padding: '24px 0', WebkitTextSizeAdjust: '100%', textSizeAdjust: '100%' }
const logoRow = { margin: '0 0 16px' }
const clubLogoImg = { display: 'inline-block', maxHeight: '36px', maxWidth: '140px', borderRadius: '6px' }
const platformLogoImg = { display: 'inline-block', maxHeight: '28px', maxWidth: '120px' }
const container = { maxWidth: '580px', margin: '0 auto', padding: '28px', border: '1px solid #d9dee5', borderRadius: '6px' }
const caption = { color: '#64748b', fontSize: '12px', fontWeight: '700' as const, textTransform: 'uppercase' as const, letterSpacing: '0.04em', margin: '0 0 8px' }
const heading = { color: '#1e3a5f', fontSize: '24px', margin: '4px 0 18px' }
const bodyText = { color: '#1d2733', fontSize: '15px', lineHeight: '24px', margin: '0 0 14px' }
const button = { backgroundColor: '#1e3a5f', color: '#ffffff', padding: '12px 18px', borderRadius: '4px', textDecoration: 'none' }
const secondaryButton = { backgroundColor: '#ffffff', color: '#1e3a5f', border: '2px solid #1e3a5f', padding: '10px 16px', borderRadius: '4px', textDecoration: 'none', fontWeight: 700, marginTop: '10px' }
const disclaimerText = { color: '#94a3b8', fontSize: '11px', lineHeight: '1.4', margin: '14px 0 0' }
