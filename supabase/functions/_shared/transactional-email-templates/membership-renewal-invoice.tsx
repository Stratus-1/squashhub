import * as React from 'npm:react@18.3.1'
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

interface Props {
  memberName?: string
  clubName?: string
  invoiceNumber?: string
  feeLabel?: string
  amount?: number | string
  dueDate?: string
  bankName?: string
  bankAccountName?: string
  bankAccountNumber?: string
  bankBranchCode?: string
  bankReference?: string
  paymentUrl?: string
  payNowUrl?: string
  earlyBonusPercent?: string
  earlyBonusPayBy?: string
  earlyBonusAmount?: number | string
  recurringLabel?: string
  recurringUrl?: string
}

const fmtAmount = (a: number | string | undefined) => {
  const n = typeof a === 'number' ? a : parseFloat(a || '0')
  return `R ${(isFinite(n) ? n : 0).toFixed(2)}`
}

const Email = ({
  memberName = 'Member',
  clubName = 'Your Club',
  invoiceNumber = '',
  feeLabel = 'Annual Membership Renewal',
  amount = 0,
  dueDate = '',
  bankName,
  bankAccountName,
  bankAccountNumber,
  bankBranchCode,
  bankReference,
  paymentUrl,
  payNowUrl,
  earlyBonusPercent,
  earlyBonusPayBy,
  earlyBonusAmount,
  recurringLabel,
  recurringUrl,
}: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`${clubName} — ${feeLabel} (${invoiceNumber})`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>{clubName}</Heading>
        <Text style={text}>Hi {memberName},</Text>
        <Text style={text}>
          The fee below has been added to your member account at {clubName}.
          This email is your invoice. You can pay now online, or by EFT using
          the bank details below.
        </Text>

        <Section style={card}>
          <Row label="Invoice #" value={invoiceNumber} />
          <Row label="Item" value={feeLabel} />
          <Row label="Amount" value={fmtAmount(amount)} />
          <Row label="Due Date" value={dueDate} />
        </Section>

        {earlyBonusPercent && earlyBonusPayBy && (
          <Section style={bonusCard}>
            <Text style={{ ...text, margin: 0, fontWeight: 700, color: '#1E3A5F' }}>
              Early payment bonus: {earlyBonusPercent}% back on your account
            </Text>
            <Text style={{ ...text, margin: '6px 0 0' }}>
              Pay this fee in full by <strong>{earlyBonusPayBy}</strong> and {clubName} adds {earlyBonusPercent}%
              {earlyBonusAmount ? <> (<strong>{fmtAmount(earlyBonusAmount)}</strong>)</> : null} to your member account as credit.
              You can use it for court lights or anything else on your account.
            </Text>
          </Section>
        )}

        {recurringLabel && (
          <>
            <Heading as="h2" style={h2}>Prefer to pay monthly by card?</Heading>
            <Text style={text}>
              You can pay this fee in monthly instalments by card instead of all at once. To activate your monthly payment:
            </Text>
            <Text style={text}>
              1. Log on to SquashHub.<br />
              2. Go to <strong>My Account</strong>.<br />
              3. Choose <strong>Set up monthly card payment</strong> and follow the steps.
            </Text>
            {recurringUrl && (
              <Text style={text}>
                <a href={recurringUrl} style={{ color: '#1E3A5F' }}>Open My Account to set up your monthly payment</a>
              </Text>
            )}
            {earlyBonusPercent && earlyBonusPayBy && (
              <Text style={muted}>
                The early payment bonus applies only when the full fee is paid by {earlyBonusPayBy}; monthly payments do not earn it.
              </Text>
            )}
          </>
        )}

        {(payNowUrl || paymentUrl) && (
          <>
            <Heading as="h2" style={h2}>Pay online now</Heading>
            {payNowUrl && (
              <>
                <Text style={text}>Pay this invoice directly online — no sign-in needed:</Text>
                <Text style={text}>
                  <a href={payNowUrl} style={{ backgroundColor: '#1E3A5F', color: '#ffffff', padding: '10px 18px', borderRadius: '6px', textDecoration: 'none', fontWeight: 600, display: 'inline-block' }}>Pay now online</a>
                </Text>
              </>
            )}
            {paymentUrl && (
              <>
                <Text style={text}>
                  Or sign in, go to <strong>My Account</strong> and choose the payment or top-up option:
                </Text>
                <Text style={text}>
                  <a href={paymentUrl} style={{ backgroundColor: '#ffffff', color: '#1E3A5F', border: '2px solid #1E3A5F', padding: '8px 16px', borderRadius: '6px', textDecoration: 'none', fontWeight: 600, display: 'inline-block' }}>Sign in to My Account</a>
                </Text>
              </>
            )}
          </>
        )}

        {bankAccountNumber && (
          <>
            <Heading as="h2" style={h2}>Or pay by EFT</Heading>
            <Section style={card}>
              {bankName && <Row label="Bank" value={bankName} />}
              {bankAccountName && <Row label="Account Name" value={bankAccountName} />}
              <Row label="Account #" value={bankAccountNumber} />
              {bankBranchCode && <Row label="Branch Code" value={bankBranchCode} />}
              {bankReference && <Row label="Reference" value={bankReference} />}
            </Section>
          </>
        )}

        <Hr style={hr} />
        <Text style={muted}>
          Thank you for your continued membership at {clubName}.
        </Text>
      </Container>
    </Body>
  </Html>
)

const Row = ({ label, value }: { label: string; value: string }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
    <Text style={{ ...muted, margin: 0 }}>{label}</Text>
    <Text style={{ ...text, margin: 0, fontWeight: 600 }}>{value}</Text>
  </div>
)

export const template = {
  component: Email,
  subject: (d: Record<string, any>) =>
    `${d.clubName || 'Club'} — ${d.feeLabel || 'Membership Renewal Invoice'} (${d.invoiceNumber || ''})`.trim(),
  displayName: 'Membership Renewal Invoice',
  previewData: {
    memberName: 'Jane Smith',
    clubName: 'Nelspruit Squash Club',
    invoiceNumber: 'NSC-2027-00042',
    feeLabel: 'Renewal Fees 2027 — Pensioners',
    amount: 850,
    dueDate: '1 March 2027',
    bankName: 'FNB',
    bankAccountName: 'Nelspruit Squash Club',
    bankAccountNumber: '1234567890',
    bankBranchCode: '250655',
    bankReference: 'NSC-00042',
  },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif', WebkitTextSizeAdjust: '100%', textSizeAdjust: '100%' }
const container = { padding: '24px', maxWidth: '560px' }
const h1 = { color: '#1E3A5F', fontSize: '22px', margin: '0 0 16px' }
const h2 = { color: '#1E3A5F', fontSize: '16px', margin: '24px 0 8px' }
const text = { color: '#111', fontSize: '14px', lineHeight: '20px', margin: '8px 0' }
const muted = { color: '#666', fontSize: '13px', margin: '8px 0' }
const card = {
  backgroundColor: '#f6f8fb',
  border: '1px solid #e3e8f0',
  borderRadius: '8px',
  padding: '12px 16px',
}
const bonusCard = {
  backgroundColor: '#fff8e6',
  border: '1px solid #f0c75e',
  borderRadius: '8px',
  padding: '12px 16px',
  margin: '16px 0 0',
}
const hr = { borderColor: '#e3e8f0', margin: '24px 0' }
